/**
 * 会话与消息的状态中枢。
 *
 * 数据以 Dexie 为准，这里只维护当前会话的视图状态。
 * 生成过程中助手消息只存在内存里，结束（完成 / 停止 / 失败）时一次性落库，
 * 避免 IndexedDB 高频写；代价是生成中被关闭的助手消息不会留下半截内容。
 */
import type { ChatTurn, LlmChatResult } from '@shared/contracts'
import { create } from 'zustand'
import { type ChatMessage, type Conversation, db } from '@/db'
import { loadPersona } from '@/lib/persona'
import { loadPersonaVoice } from '@/lib/personaVoice'
import { buildContext, type VoiceContext } from '@/lib/petPrompt'

export type SendResult = 'ok' | 'empty' | 'busy' | 'missing'

interface ChatState {
  conversations: Conversation[]
  currentId: string | null
  messages: ChatMessage[]
  loading: boolean
  /** 有人正在生成：输入区据此禁用提交 */
  streaming: boolean

  load: () => Promise<void>
  selectConversation: (id: string) => Promise<void>
  createConversation: () => Promise<string>
  renameConversation: (id: string, title: string) => Promise<boolean>
  deleteConversation: (id: string) => Promise<void>
  sendMessage: (text: string) => Promise<SendResult>
  stopGenerating: () => Promise<void>
  /** 失败消息就地重试：复用同一条占位，不重复写用户消息 */
  retry: (assistantId: string) => Promise<SendResult>
}

const uid = (prefix: string) =>
  `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

/** 当前正在进行的生成；停止与删除会话都靠它找到 requestId */
let active: { requestId: string; conversationId: string; assistantId: string } | null = null

async function loadMessages(conversationId: string): Promise<ChatMessage[]> {
  return db.messages.where('conversationId').equals(conversationId).sortBy('createdAt')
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

/** 每次发送读一次说话风格：设置页改完不用重启，生成中也不会来源漂移 */
async function readVoice(): Promise<VoiceContext> {
  const [setting, persona] = await Promise.all([loadPersonaVoice(), loadPersona()])
  return { setting, persona }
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

  async function generate(assistantId: string, turns: ChatTurn[]): Promise<void> {
    const assistant = get().messages.find((m) => m.id === assistantId)
    if (!assistant) return
    const requestId = uid('r')
    active = { requestId, conversationId: assistant.conversationId, assistantId }
    set({ streaming: true })

    const off = window.api.onLlmChunk((p) => {
      if (p.requestId !== requestId) return
      set((s) => ({
        messages: s.messages.map((m) =>
          m.id === assistantId ? { ...m, content: m.content + p.chunk } : m
        )
      }))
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

    const current = get().messages.find((m) => m.id === assistantId)
    if (!current) {
      set({ streaming: false })
      return
    }

    let next: ChatMessage
    if (result.stopped) next = { ...current, status: 'stopped' }
    else if (result.ok && current.content.trim()) next = { ...current, status: 'done' }
    else if (result.ok) next = { ...current, status: 'failed', error: 'error' }
    else next = { ...current, status: 'failed', error: result.kind ?? 'error' }

    set({ messages: get().messages.map((m) => (m.id === assistantId ? next : m)) })
    await finish(next)
  }

  return {
    conversations: [],
    currentId: null,
    messages: [],
    loading: false,
    streaming: false,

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
              ? await loadMessages(currentId)
              : []
        set({ conversations, currentId, messages })
      } finally {
        set({ loading: false })
      }
    },

    selectConversation: async (id) => {
      if (get().currentId === id) return
      set({ currentId: id, messages: await loadMessages(id) })
    },

    createConversation: async () => {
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

    sendMessage: async (raw) => {
      const text = raw.trim()
      if (!text) return 'empty'
      if (get().streaming) return 'busy'

      let conversationId = get().currentId
      if (!conversationId) conversationId = await get().createConversation()
      const conv = get().conversations.find((c) => c.id === conversationId)
      if (!conv) return 'missing'

      const history = get().messages
      const turns = buildContext(history, text, undefined, await readVoice())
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

      set({
        messages: [...history, user, assistant],
        currentId: conversationId,
        conversations: sortConversations(
          get().conversations.map((c) => (c.id === conversationId ? nextConv : c))
        )
      })

      await generate(assistant.id, turns)
      return 'ok'
    },

    stopGenerating: async () => {
      if (!active) return
      await window.api.llmCancel(active.requestId)
    },

    retry: async (assistantId) => {
      if (get().streaming) return 'busy'
      const failed = get().messages.find((m) => m.id === assistantId && m.status === 'failed')
      if (!failed) return 'missing'
      const rest = get().messages.filter((m) => m.id !== assistantId)
      const placeholder: ChatMessage = { ...failed, content: '', status: 'streaming', error: undefined }
      set({ messages: [...rest, placeholder] })
      await generate(placeholder.id, buildContext(rest, undefined, undefined, await readVoice()))
      return 'ok'
    }
  }
})