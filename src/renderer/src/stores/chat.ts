/**
 * 会话与消息的状态中枢。
 *
 * 数据以 Dexie 为准，这里只维护当前会话的视图状态。
 * 生成过程中助手消息只存在内存里，结束（完成 / 停止 / 失败）时一次性落库，
 * 避免 IndexedDB 高频写；代价是生成中被关闭的助手消息不会留下半截内容。
 */
import type { ChatTurn, LlmChatResult } from '@shared/contracts'
import type { GlobalSearchItem, KnowledgeCard } from '@shared/types'
import { create } from 'zustand'
import {
  type ChatMessage,
  type ChatReference,
  type Conversation,
  db,
  type MemoryKind
} from '@/db'
import {
  buildAugmentBlock,
  cardReference,
  MAX_CARDS,
  MAX_WEB,
  toWebSnippet,
  type WebSnippet,
  webReference
} from '@/lib/chatAugment'
import {
  addConfirmedMemory,
  buildMemoryBlock,
  extractMemoryOffer,
  isIdentityOffer,
  MEMORY_OFFER_HINT,
  rankMemories,
  readIdentityContext,
  readMemoryPrefs,
  touchMemories
} from '@/lib/memories'
import { loadPersona } from '@/lib/persona'
import { loadPersonaVoice } from '@/lib/personaVoice'
import { summarizeConversation } from '@/lib/sessionSummary'
import { buildContext, type VoiceContext } from '@/lib/petPrompt'

export type SendResult = 'ok' | 'empty' | 'busy' | 'missing'

/** 全网搜索最多等 8 秒，超时就按「没搜到」处理，不阻断本轮回答 */
export const SEARCH_TIMEOUT_MS = 8000
/** 单轮最多取 5 条全网结果 */
const SEARCH_COUNT = MAX_WEB

interface ChatState {
  conversations: Conversation[]
  currentId: string | null
  messages: ChatMessage[]
  loading: boolean
  /** 有人正在生成：输入区据此禁用提交 */
  streaming: boolean
  /** 正在等全网搜索：输入区据此提示，不影响继续输入 */
  searching: boolean
  /** 上一次搜索的失败短句，成功后为 null */
  searchNote: string | null

  load: () => Promise<void>
  selectConversation: (id: string) => Promise<void>
  createConversation: () => Promise<string>
  renameConversation: (id: string, title: string) => Promise<boolean>
  deleteConversation: (id: string) => Promise<void>
  /** 更新当前会话引用的知识卡，不改变会话排序 */
  setCardRefs: (ids: string[]) => Promise<void>
  /** 更新当前会话的全网搜索开关，不改变会话排序 */
  setWebSearch: (on: boolean) => Promise<void>
  sendMessage: (text: string) => Promise<SendResult>
  stopGenerating: () => Promise<void>
  /** 失败消息就地重试：复用同一条占位，不重复写用户消息 */
  retry: (assistantId: string) => Promise<SendResult>
  /** 重新读一次当前会话消息（记忆管理等外部写入后同步视图） */
  refresh: () => Promise<void>
  /** 打开桌宠面板：确保固定会话存在并切过去 */
  openPetChat: () => Promise<string>
  /** 重新开始桌宠会话：删掉旧会话与消息，再建一条同名的 */
  restartPetChat: () => Promise<string>
  /** 确认一条记忆提议：写入记忆并把消息标记为已记住 */
  acceptMemoryOffer: (messageId: string) => Promise<boolean>
  /** 忽略一条记忆提议，只更新消息标记，不写入记忆 */
  dismissMemoryOffer: (messageId: string) => Promise<void>
}

/** 桌宠固定会话在 kv 里的键与标题 */
export const PET_CHAT_KEY = 'petChatConversationId'
export const PET_CHAT_TITLE = '和看山闲聊'

const uid = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

/** 当前正在进行的生成；停止与删除会话都靠它找到 requestId */
let active: { requestId: string; conversationId: string; assistantId: string } | null = null

/** 发送入口的同步锁：覆盖建会话、读配置、搜网页等 generate 之前的 await 空窗 */
let sending = false

/** 生成中的助手消息：切走会话时继续累积，切回时用库 + 这里补全 */
const live = new Map<string, ChatMessage>()

/** 删除会话时丢掉尚未落库的生成内容，避免结束后又写回已删会话 */
function dropLive(conversationId: string): void {
  for (const [id, message] of live) {
    if (message.conversationId === conversationId) live.delete(id)
  }
}

/** 把生成中的消息合并进读库结果，切回正在生成的会话时能立即看到已生成部分 */
function withLive(conversationId: string, messages: ChatMessage[]): ChatMessage[] {
  const extra = [...live.values()].filter(
    (m) => m.conversationId === conversationId && !messages.some((x) => x.id === m.id)
  )
  if (extra.length === 0) return messages
  return [...messages, ...extra].sort((a, b) => a.createdAt - b.createdAt)
}

async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  return db.messages.where('conversationId').equals(conversationId).sortBy('createdAt')
}

/** 离开会话时补一条摘要；不 await，避免拖慢切换，失败也由摘要器自行吞掉 */
function summarizeOnLeave(leftId: string | null, nextId: string): void {
  if (!leftId || leftId === nextId) return
  if (active?.conversationId === leftId) return
  void summarizeConversation(leftId)
}

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

async function currentModel(): Promise<string> {
  try {
    const cfg = await window.api.getConfig()
    return cfg?.llm?.model ?? ''
  } catch {
    return ''
  }
}

/** 建一条桌宠固定会话并记进 kv；只落库，视图由调用方切换 */
async function createPetConversation(): Promise<Conversation> {
  const now = Date.now()
  const conversation: Conversation = {
    id: uid('c'),
    title: PET_CHAT_TITLE,
    model: await currentModel(),
    createdAt: now,
    updatedAt: now,
    messageCount: 0
  }
  await db.conversations.put(conversation)
  await db.kv.put({ key: PET_CHAT_KEY, value: conversation.id, at: now })
  return conversation
}

/** 每次发送读一次说话风格与身份：设置页改完不用重启，生成中也不会来源漂移 */
async function readVoice(): Promise<VoiceContext> {
  const [setting, persona, identity] = await Promise.all([
    loadPersonaVoice(),
    loadPersona(),
    readIdentityContext()
  ])
  return { setting, persona, identity }
}

/** 本地挑选并生成记忆块；任何读写失败都按「没有记忆」处理，不影响本轮回答 */
async function readMemory(query: string, disabled: MemoryKind[]): Promise<string | null> {
  try {
    const all = await db.memories.toArray()
    if (all.length === 0) return null
    const picked = rankMemories(all, query, disabled)
    if (picked.length === 0) return null
    void touchMemories(picked.map((m) => m.id))
    return buildMemoryBlock(picked)
  } catch {
    return null
  }
}

/** 按会话记录的 id 读卡片；已删掉的卡直接跳过 */
async function readCards(ids?: string[]): Promise<KnowledgeCard[]> {
  if (!ids?.length) return []
  const rows = await Promise.all(ids.slice(0, MAX_CARDS).map((id) => db.cards.get(id)))
  return rows.filter((c): c is KnowledgeCard => Boolean(c))
}

/** 带超时兜底的全网搜索；失败或空结果只回一句短话，不抛给调用方 */
async function searchWeb(text: string): Promise<{ snippets: WebSnippet[]; note?: string }> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const raw = await Promise.race([
      window.api.search(text, SEARCH_COUNT, 'global'),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), SEARCH_TIMEOUT_MS)
      })
    ])
    const items = ((raw as { items?: GlobalSearchItem[] } | null)?.items ?? []) as GlobalSearchItem[]
    if (items.length === 0) {
      const reason = (raw as { reason?: string } | null)?.reason
      return { snippets: [], note: reason ? `这次没搜到全网资料（${reason}）` : '这次没搜到全网资料' }
    }
    return { snippets: items.slice(0, MAX_WEB).map(toWebSnippet) }
  } catch (err) {
    const reason = err instanceof Error && err.message === 'timeout' ? '搜索超时' : '搜索服务暂时不可用'
    return { snippets: [], note: `这次没搜到全网资料（${reason}）` }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export const useChat = create<ChatState>((set, get) => {
  /** 生成结束后统一收尾：落库、刷新会话计数、解除 streaming */
  async function finish(message: ChatMessage): Promise<void> {
    if (message.status === 'done' || message.status === 'stopped') await db.messages.put(message)
    const count = await db.messages
      .where('conversationId')
      .equals(message.conversationId)
      .count()
    const conv = await db.conversations.get(message.conversationId)
    if (conv) {
      const next: Conversation = { ...conv, messageCount: count, updatedAt: Date.now() }
      await db.conversations.put(next)
      set({ conversations: sortConversations(get().conversations.map((c) => (c.id === next.id ? next : c))) })
    }
    set({ streaming: false })
  }

  async function generate(
    assistantId: string,
    turns: ChatTurn[],
    augment?: { references?: ChatReference[]; note?: string },
    offerKinds: Array<'preference' | 'fact'> = [],
    identity?: { petName: string; userName: string } | null
  ): Promise<void> {
    const assistant = get().messages.find((m) => m.id === assistantId)
    if (!assistant) return
    // 整个生成过程固定用发起时的会话 id：期间切走也写回原会话
    const conversationId = assistant.conversationId
    const requestId = uid('r')
    active = { requestId, conversationId, assistantId }
    live.set(assistantId, assistant)
    set({ streaming: true })

    const off = window.api.onLlmChunk((p) => {
      if (p.requestId !== requestId) return
      const prev = live.get(assistantId)
      if (!prev) return
      const updated = { ...prev, content: prev.content + p.chunk }
      live.set(assistantId, updated)
      // 只在用户还停在这个会话时改视图，其他会话的列表不受影响
      if (get().currentId === conversationId) {
        set((s) => ({
          messages: s.messages.map((m) => (m.id === assistantId ? updated : m))
        }))
      }
    })

    let result: LlmChatResult
    try {
      result = await window.api.llmChat(requestId, turns)
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err), kind: 'error' }
    } finally {
      off()
      if (active?.requestId === requestId) active = null
    }

    const current = live.get(assistantId)
    live.delete(assistantId)
    if (!current) {
      set({ streaming: false })
      return
    }

    let next: ChatMessage
    if (result.stopped) next = { ...current, status: 'stopped' }
    else if (result.ok && current.content.trim()) next = { ...current, status: 'done' }
    else if (result.ok) next = { ...current, status: 'failed', error: 'error' }
    else next = { ...current, status: 'failed', error: result.kind ?? 'error' }
    // 参考与搜索提示跟着消息走：成功和中断会落库，失败留在内存供重试复用
    if (augment?.references?.length) next = { ...next, references: augment.references }
    if (augment?.note) next = { ...next, augmentNote: augment.note }
    // 末尾的记忆提议从正文剥离；类型被关闭时只剥离、不生成可确认项
    if (next.content && (next.status === 'done' || next.status === 'stopped')) {
      const parsed = extractMemoryOffer(next.content)
      if (parsed.offer) {
        next = { ...next, content: parsed.text }
        // 身份信息由设置同步维护，模型重复提议「名字/称呼」时不生成可确认项
        if (offerKinds.includes(parsed.offer.kind) && !isIdentityOffer(parsed.offer.content, identity)) {
          next = { ...next, memoryOffer: parsed.offer }
        }
      }
    }

    if (get().currentId === conversationId) {
      set({ messages: get().messages.map((m) => (m.id === assistantId ? next : m)) })
    }
    await finish(next)
  }

  return {
    conversations: [],
    currentId: null,
    messages: [],
    loading: false,
    streaming: false,
    searching: false,
    searchNote: null,

    load: async () => {
      set({ loading: true })
      try {
        const loaded = await db.conversations.toArray()
        // 读库期间用户可能已经新建/改名了会话：以较新的那条为准，别被快照覆盖
        const merged = new Map<string, Conversation>()
        for (const c of [...get().conversations, ...loaded]) {
          const prev = merged.get(c.id)
          if (!prev || prev.updatedAt <= c.updatedAt) merged.set(c.id, c)
        }
        const conversations = sortConversations([...merged.values()])
        const saved = get().currentId
        const currentId = saved && merged.has(saved) ? saved : (conversations[0]?.id ?? null)
        // 当前会话已经在看时保留内存里的消息（可能正在生成），只补一次历史
        const messages =
          currentId && currentId === get().currentId
            ? get().messages
            : currentId
              ? withLive(currentId, await loadMessages(currentId))
              : []
        set({ conversations, currentId, messages })
      } finally {
        set({ loading: false })
      }
    },

    selectConversation: async (id) => {
      const leftId = get().currentId
      if (leftId === id) return
      set({ currentId: id, messages: withLive(id, await loadMessages(id)) })
      summarizeOnLeave(leftId, id)
    },

    createConversation: async () => {
      const leftId = get().currentId
      const now = Date.now()
      const conversation: Conversation = {
        id: uid('c'),
        title: '新对话',
        model: '',
        createdAt: now,
        updatedAt: now,
        messageCount: 0
      }
      // 先同步切换当前会话再落库：紧接着的发送请求不能因为还没写完库而另建一个
      set({
        conversations: [conversation, ...get().conversations],
        currentId: conversation.id,
        messages: []
      })
      summarizeOnLeave(leftId, conversation.id)
      await db.conversations.put(conversation)
      const model = await currentModel()
      if (model) {
        const next: Conversation = { ...conversation, model }
        await db.conversations.put(next)
        set({
          conversations: get().conversations.map((c) => (c.id === next.id ? next : c))
        })
      }
      return conversation.id
    },

    renameConversation: async (id, title) => {
      const text = title.trim()
      if (!text) return false
      const cur = get().conversations.find((c) => c.id === id)
      if (!cur) return false
      const next: Conversation = { ...cur, title: text, updatedAt: Date.now() }
      await db.conversations.put(next)
      set({ conversations: sortConversations(get().conversations.map((c) => (c.id === id ? next : c))) })
      return true
    },

    deleteConversation: async (id) => {
      if (active?.conversationId === id) await get().stopGenerating()
      dropLive(id)
      await db.transaction('rw', db.conversations, db.messages, async () => {
        await db.messages.where('conversationId').equals(id).delete()
        await db.conversations.delete(id)
      })
      const conversations = get().conversations.filter((c) => c.id !== id)
      if (get().currentId !== id) {
        set({ conversations })
        return
      }
      const currentId = conversations[0]?.id ?? null
      set({
        conversations,
        currentId,
        messages: currentId ? await loadMessages(currentId) : []
      })
    },

    setCardRefs: async (ids) => {
      let id = get().currentId
      if (!id) id = await get().createConversation()
      const conv = get().conversations.find((c) => c.id === id)
      if (!conv) return
      const next: Conversation = { ...conv, cardIds: ids.slice(0, MAX_CARDS) }
      await db.conversations.put(next)
      // 只换引用，不动 updatedAt，也不重排会话列表
      set({ conversations: get().conversations.map((c) => (c.id === id ? next : c)) })
    },

    setWebSearch: async (on) => {
      let id = get().currentId
      if (!id) id = await get().createConversation()
      const conv = get().conversations.find((c) => c.id === id)
      if (!conv) return
      const next: Conversation = { ...conv, webSearch: on }
      await db.conversations.put(next)
      set({ conversations: get().conversations.map((c) => (c.id === id ? next : c)) })
    },

    sendMessage: async (raw) => {
      const text = raw.trim()
      if (!text) return 'empty'
      // 同步上锁：建会话 / 读配置 / 搜网页都在 generate 之前，不能只靠 streaming
      if (sending || get().streaming || get().searching) return 'busy'
      sending = true
      try {
        let conversationId = get().currentId
        if (!conversationId) conversationId = await get().createConversation()
        const conv = get().conversations.find((c) => c.id === conversationId)
        if (!conv) return 'missing'

        const history = get().messages
        const now = Date.now()
        const user: ChatMessage = {
          id: uid('m'),
          conversationId,
          role: 'user',
          content: text,
          createdAt: now,
          status: 'done'
        }
        const assistant: ChatMessage = {
          id: uid('m'),
          conversationId,
          role: 'assistant',
          content: '',
          createdAt: now + 1,
          status: 'streaming'
        }

        await db.messages.put(user)
        const nextConv: Conversation = {
          ...conv,
          title: conv.title === '新对话' ? text.slice(0, 20) : conv.title,
          updatedAt: now
        }
        await db.conversations.put(nextConv)

        // 先把提问放上屏，再去读书 / 搜网页，慢也不耽误看到自己的消息
        set({
          messages: [...history, user, assistant],
          currentId: conversationId,
          conversations: sortConversations(
            get().conversations.map((c) => (c.id === conversationId ? nextConv : c))
          )
        })

        const [voice, cards, disabled] = await Promise.all([
          readVoice(),
          readCards(conv.cardIds),
          readMemoryPrefs()
        ])
        let web: WebSnippet[] = []
        let note: string | undefined
        if (conv.webSearch) {
          set({ searching: true, searchNote: null })
          const found = await searchWeb(text)
          web = found.snippets
          note = found.note
          set({ searching: false, searchNote: note ?? null })
        } else {
          set({ searchNote: null })
        }

        const memory = await readMemory(text, disabled)
        const turns = buildContext(history, text, undefined, voice, buildAugmentBlock(cards, web), memory)
        const offerKinds = (['preference', 'fact'] as const).filter((k) => !disabled.includes(k))
        if (offerKinds.length > 0) turns[0].content += `\n${MEMORY_OFFER_HINT}`
        const references = [...cards.map(cardReference), ...web.map(webReference)]
        await generate(assistant.id, turns, { references, note }, [...offerKinds], voice.identity)
        return 'ok'
      } finally {
        sending = false
      }
    },

    stopGenerating: async () => {
      if (!active) return
      await window.api.llmCancel(active.requestId)
    },

    retry: async (assistantId) => {
      if (get().streaming || get().searching) return 'busy'
      const failed = get().messages.find((m) => m.id === assistantId && m.status === 'failed')
      if (!failed) return 'missing'
      const rest = get().messages.filter((m) => m.id !== assistantId)
      const placeholder: ChatMessage = { ...failed, content: '', status: 'streaming', error: undefined }
      set({ messages: [...rest, placeholder] })

      const conv = get().conversations.find((c) => c.id === failed.conversationId)
      const [voice, cards, disabled] = await Promise.all([
        readVoice(),
        readCards(conv?.cardIds),
        readMemoryPrefs()
      ])
      // 复用失败消息上已记录的网页参考，不再发起第二次搜索
      const web: WebSnippet[] = (failed.references ?? [])
        .filter((r) => r.kind === 'web')
        .map((r) => ({ title: r.title, site: r.site ?? '', summary: '', url: r.url ?? '' }))
      const augment = buildAugmentBlock(cards, web)
      const query = rest.filter((m) => m.role === 'user').at(-1)?.content ?? ''
      const memory = await readMemory(query, disabled)
      const turns = buildContext(rest, undefined, undefined, voice, augment, memory)
      const offerKinds = (['preference', 'fact'] as const).filter((k) => !disabled.includes(k))
      if (offerKinds.length > 0) turns[0].content += `\n${MEMORY_OFFER_HINT}`
      await generate(
        placeholder.id,
        turns,
        {
          references: failed.references,
          note: failed.augmentNote
        },
        [...offerKinds],
        voice.identity
      )
      return 'ok'
    },

    refresh: async () => {
      const id = get().currentId
      if (!id || get().streaming) return
      set({ messages: await loadMessages(id) })
    },

    openPetChat: async () => {
      const row = await db.kv.get(PET_CHAT_KEY)
      const saved = typeof row?.value === 'string' ? row.value : ''
      const existing = saved ? await db.conversations.get(saved) : undefined
      const conversation = existing ?? (await createPetConversation())
      // 直接切，不走 selectConversation：打开桌宠不该给别的会话补摘要
      set({
        conversations: sortConversations([
          conversation,
          ...get().conversations.filter((c) => c.id !== conversation.id)
        ]),
        currentId: conversation.id,
        messages: existing ? withLive(conversation.id, await loadMessages(conversation.id)) : []
      })
      return conversation.id
    },

    restartPetChat: async () => {
      const row = await db.kv.get(PET_CHAT_KEY)
      const oldId = typeof row?.value === 'string' ? row.value : ''
      if (oldId) {
        if (active?.conversationId === oldId) await get().stopGenerating()
        dropLive(oldId)
        await db.transaction('rw', db.conversations, db.messages, async () => {
          await db.messages.where('conversationId').equals(oldId).delete()
          await db.conversations.delete(oldId)
        })
      }
      const conversation = await createPetConversation()
      set({
        conversations: sortConversations([
          conversation,
          ...get().conversations.filter((c) => c.id !== oldId && c.id !== conversation.id)
        ]),
        currentId: conversation.id,
        messages: []
      })
      return conversation.id
    },

    acceptMemoryOffer: async (messageId) => {
      const target = get().messages.find((m) => m.id === messageId)
      const offer = target?.memoryOffer
      if (!target || !offer || offer.accepted !== undefined) return false
      const disabled = await readMemoryPrefs()
      if (disabled.includes(offer.kind)) return false
      await addConfirmedMemory(offer.kind, offer.content)
      const next: ChatMessage = { ...target, memoryOffer: { ...offer, accepted: true } }
      await db.messages.put(next)
      set({ messages: get().messages.map((m) => (m.id === messageId ? next : m)) })
      return true
    },

    dismissMemoryOffer: async (messageId) => {
      const target = get().messages.find((m) => m.id === messageId)
      const offer = target?.memoryOffer
      if (!target || !offer || offer.accepted !== undefined) return
      const next: ChatMessage = { ...target, memoryOffer: { ...offer, accepted: false } }
      await db.messages.put(next)
      set({ messages: get().messages.map((m) => (m.id === messageId ? next : m)) })
    }
  }
})