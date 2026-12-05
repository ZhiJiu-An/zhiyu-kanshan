import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 会话状态单测：上下文边界、流式追加、停止与删除。
 * Dexie 与 window.api 都用内存替身，不碰浏览器 API。
 */
const fake = vi.hoisted(() => {
  type Row = Record<string, any>
  class FakeTable {
    rows = new Map<string, Row>()

    async put(row: Row) {
      this.rows.set(String(row.id), row)
    }
    async get(id: string) {
      return this.rows.get(id)
    }
    async delete(id: string) {
      this.rows.delete(id)
    }
    async toArray() {
      return [...this.rows.values()]
    }
    async bulkPut(items: Row[]) {
      for (const item of items) this.rows.set(String(item.id), item)
    }
    clear() {
      this.rows.clear()
    }
    where(field: string) {
      return {
        equals: (value: unknown) => {
          const hit = () => [...this.rows.values()].filter((r) => r[field] === value)
          return {
            sortBy: async (key: string) => hit().sort((a, b) => a[key] - b[key]),
            count: async () => hit().length,
            toArray: async () => hit(),
            first: async () => hit()[0],
            delete: async () => {
              for (const r of hit()) this.rows.delete(String(r.id))
            }
          }
        }
      }
    }
  }
  return {
    conversations: new FakeTable(),
    messages: new FakeTable(),
    cards: new FakeTable(),
    memories: new FakeTable(),
    kv: (() => {
      const rows = new Map<string, Row>()
      return {
        async get(key: string) {
          return rows.get(key)
        },
        async put(row: Row) {
          rows.set(String(row.key), row)
        },
        async delete(key: string) {
          rows.delete(key)
        },
        clear() {
          rows.clear()
        }
      }
    })(),
    transaction: async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<void>
      return fn()
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import { MEMORY_PREFS_KEY } from '@/lib/memories'
import { PET_CHAT_TITLE, SEARCH_TIMEOUT_MS, useChat } from './chat'

type LlmImpl = (requestId: string, messages: { role: string; content: string }[]) => Promise<any>
type SearchImpl = (q: string, count: number, scope: string) => Promise<any>

const chunkHandlers = new Set<(p: { requestId: string; chunk: string }) => void>()
let impl: LlmImpl = async () => ({ ok: true })
let searchImpl: SearchImpl = async () => ({ items: [] })
let searchCalls = 0
let lastMessages: { role: string; content: string }[] = []

const api = {
  getConfig: async () => ({ llm: { model: 'chat-test' } }),
  onLlmChunk: (cb: (p: { requestId: string; chunk: string }) => void) => {
    chunkHandlers.add(cb)
    return () => chunkHandlers.delete(cb)
  },
  llmChat: async (requestId: string, messages: { role: string; content: string }[]) => {
    lastMessages = messages
    return impl(requestId, messages)
  },
  llmCancel: async () => true,
  search: async (q: string, count: number, scope: string) => {
    searchCalls += 1
    return searchImpl(q, count, scope)
  }
}

function emitChunk(requestId: string, chunk: string) {
  for (const h of chunkHandlers) h({ requestId, chunk })
}

const seed = (conversationId: string, count: number) => {
  for (let i = 1; i <= count; i++) {
    fake.messages.put({
      id: `${conversationId}-m${i}`,
      conversationId,
      role: i % 2 ? 'user' : 'assistant',
      content: `${conversationId} 第 ${i} 条`,
      createdAt: i,
      status: 'done'
    })
  }
}

beforeEach(() => {
  fake.conversations.clear()
  fake.messages.clear()
  fake.cards.clear()
  fake.memories.clear()
  fake.kv.clear()
  chunkHandlers.clear()
  lastMessages = []
  impl = async () => ({ ok: true })
  searchImpl = async () => ({ items: [] })
  searchCalls = 0
  vi.stubGlobal('window', { api })
  useChat.setState({
    conversations: [],
    currentId: null,
    messages: [],
    loading: false,
    streaming: false,
    searching: false,
    searchNote: null
  })
})

describe('上下文', () => {
  it('只带当前会话最近 12 条，不跨会话', async () => {
    await fake.conversations.put({
      id: 'a',
      title: '会话 A',
      model: 'chat-test',
      createdAt: 1,
      updatedAt: 2,
      messageCount: 15
    })
    await fake.conversations.put({
      id: 'b',
      title: '会话 B',
      model: 'chat-test',
      createdAt: 1,
      updatedAt: 1,
      messageCount: 2
    })
    seed('a', 15)
    seed('b', 2)

    await useChat.getState().load()
    await useChat.getState().selectConversation('a')
    await useChat.getState().sendMessage('新问题')

    expect(lastMessages).toHaveLength(1 + 12 + 1)
    expect(lastMessages[0].role).toBe('system')
    expect(lastMessages.at(-1)).toEqual({ role: 'user', content: '新问题' })
    expect(lastMessages.some((m) => m.content.startsWith('b '))).toBe(false)
    expect(lastMessages[1].content).toBe('a 第 4 条')
  })

  it('空输入不发送', async () => {
    expect(await useChat.getState().sendMessage('   ')).toBe('empty')
    expect(lastMessages).toHaveLength(0)
  })

  it('说话风格变化只影响后续请求', async () => {
    await fake.kv.put({
      key: 'personaVoice',
      value: { source: 'custom', style: '像朋友聊天', avoid: '', updatedAt: 1 },
      at: 1
    })
    await useChat.getState().sendMessage('第一问')
    expect(lastMessages[0].content).toContain('像朋友聊天')

    await fake.kv.put({
      key: 'personaVoice',
      value: { source: 'custom', style: '像同事沟通', avoid: '', updatedAt: 2 },
      at: 2
    })
    await useChat.getState().sendMessage('第二问')
    expect(lastMessages[0].content).toContain('像同事沟通')
    expect(lastMessages[0].content).not.toContain('像朋友聊天')
  })
})

describe('流式与停止', () => {
  it('逐段追加并在结束后落库', async () => {
    impl = async (requestId) => {
      emitChunk(requestId, '你')
      emitChunk(requestId, '好')
      return { ok: true }
    }
    await useChat.getState().sendMessage('打个招呼')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.role).toBe('assistant')
    expect(assistant?.content).toBe('你好')
    expect(assistant?.status).toBe('done')

    const rows = await fake.messages.toArray()
    expect(rows.filter((r) => r.role === 'assistant')).toHaveLength(1)
    expect(useChat.getState().streaming).toBe(false)
  })

  it('停止后保留已生成内容并标记 stopped', async () => {
    const gate: { release?: (v: { ok: boolean; stopped: boolean }) => void } = {}
    let requestId = ''
    impl = async (id) => {
      requestId = id
      emitChunk(id, '写到一半')
      return new Promise((resolve) => {
        gate.release = resolve
      })
    }

    const sending = useChat.getState().sendMessage('长一点')
    await vi.waitFor(() => expect(useChat.getState().streaming).toBe(true))
    await useChat.getState().stopGenerating()
    gate.release?.({ ok: true, stopped: true })
    await sending

    const assistant = useChat.getState().messages.at(-1)
    expect(requestId).not.toBe('')
    expect(assistant?.status).toBe('stopped')
    expect(assistant?.content).toBe('写到一半')
  })

  it('快速双击发送只产生一条用户消息', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('a')

    const [first, second] = await Promise.all([
      useChat.getState().sendMessage('连续发送'),
      useChat.getState().sendMessage('连续发送')
    ])

    expect([first, second].sort()).toEqual(['busy', 'ok'])
    const users = (await fake.messages.toArray()).filter((r) => r.role === 'user')
    expect(users).toHaveLength(1)
  })

  it('生成中切换会话不串消息，切回可见完成回答', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('a')

    let reqId = ''
    const gate: { release?: (v: { ok: boolean }) => void } = {}
    impl = async (requestId) => {
      if (requestId.startsWith('summary-')) return { ok: true }
      reqId = requestId
      emitChunk(requestId, '先写一半')
      return new Promise((resolve) => {
        gate.release = resolve
      })
    }

    const sending = useChat.getState().sendMessage('问题 A')
    await vi.waitFor(() => expect(reqId).not.toBe(''))
    await useChat.getState().selectConversation('b')
    emitChunk(reqId, '，再写一半')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(useChat.getState().messages).toEqual([])

    gate.release?.({ ok: true })
    await sending
    expect(useChat.getState().messages).toEqual([])
    expect(useChat.getState().streaming).toBe(false)

    await useChat.getState().selectConversation('a')
    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.role).toBe('assistant')
    expect(assistant?.content).toBe('先写一半，再写一半')
    expect(assistant?.status).toBe('done')

    const rows = (await fake.messages.toArray()).filter((r) => r.role === 'assistant')
    expect(rows).toHaveLength(1)
    expect(rows[0].conversationId).toBe('a')
  })

  it('失败消息不落库，重试复用同一条占位', async () => {
    impl = async () => ({ ok: false, error: '超时', kind: 'timeout' })
    await useChat.getState().sendMessage('会失败')

    const failed = useChat.getState().messages.at(-1)
    expect(failed?.status).toBe('failed')
    expect(failed?.error).toBe('timeout')
    expect((await fake.messages.toArray()).filter((r) => r.role === 'assistant')).toHaveLength(0)

    impl = async (requestId) => {
      emitChunk(requestId, '这次好了')
      return { ok: true }
    }
    await useChat.getState().retry(failed!.id)
    const retried = useChat.getState().messages.at(-1)
    expect(retried?.id).toBe(failed?.id)
    expect(retried?.status).toBe('done')
    expect(retried?.content).toBe('这次好了')
  })
})

describe('会话管理', () => {
  it('删除会话时连同消息一起删掉', async () => {    await fake.conversations.put({
      id: 'a',
      title: '会话 A',
      model: 'chat-test',
      createdAt: 1,
      updatedAt: 2,
      messageCount: 2
    })
    seed('a', 2)
    await useChat.getState().load()

    await useChat.getState().deleteConversation('a')

    expect(useChat.getState().conversations).toEqual([])
    expect(useChat.getState().currentId).toBeNull()
    expect(useChat.getState().messages).toEqual([])
    expect(await fake.messages.toArray()).toEqual([])
  })

  it('重命名后标题持久化，空标题被拒绝', async () => {
    const id = await useChat.getState().createConversation()
    expect(await useChat.getState().renameConversation(id, '桌面应用调研')).toBe(true)
    expect((await fake.conversations.get(id))?.title).toBe('桌面应用调研')
    expect(await useChat.getState().renameConversation(id, '  ')).toBe(false)
  })
})

const cardRow = (id: string, title: string) => ({
  id,
  title,
  conclusion: '结论',
  points: ['要点一', '要点二'],
  source: { url: 'https://z.cn/c' }
})

const webItem = {
  Title: '新模型发布',
  Url: 'https://example.com/a',
  Summary: '一段摘要',
  SiteName: 'example.com'
}

const seedConversations = async () => {
  await fake.conversations.put({
    id: 'a',
    title: '会话 A',
    model: 'chat-test',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 0
  })
  await fake.conversations.put({
    id: 'b',
    title: '会话 B',
    model: 'chat-test',
    createdAt: 1,
    updatedAt: 1,
    messageCount: 0
  })
  await useChat.getState().load()
}

describe('引用与搜索开关', () => {
  it('选卡不改变会话排序，也不更新 updatedAt', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('b')
    const before = useChat.getState().conversations.map((c) => c.id)

    await useChat.getState().setCardRefs(['k1', 'k2'])

    expect(useChat.getState().conversations.map((c) => c.id)).toEqual(before)
    const row = await fake.conversations.get('b')
    expect(row?.cardIds).toEqual(['k1', 'k2'])
    expect(row?.updatedAt).toBe(1)
  })

  it('最多保留 3 张卡', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('a')
    await useChat.getState().setCardRefs(['k1', 'k2', 'k3', 'k4'])
    expect((await fake.conversations.get('a'))?.cardIds).toEqual(['k1', 'k2', 'k3'])
  })

  it('切换会话后引用与开关互不影响', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('a')
    await useChat.getState().setCardRefs(['k1'])
    await useChat.getState().setWebSearch(true)

    await useChat.getState().selectConversation('b')
    const b = useChat.getState().conversations.find((c) => c.id === 'b')
    expect(b?.cardIds).toBeUndefined()
    expect(b?.webSearch).toBeUndefined()

    await useChat.getState().selectConversation('a')
    const a = useChat.getState().conversations.find((c) => c.id === 'a')
    expect(a?.cardIds).toEqual(['k1'])
    expect(a?.webSearch).toBe(true)
  })
})

describe('全网搜索', () => {
  beforeEach(async () => {
    impl = async (requestId) => {
      emitChunk(requestId, '好的')
      return { ok: true }
    }
    await useChat.getState().createConversation()
    await useChat.getState().setWebSearch(true)
  })

  it('成功时把结果注入上下文并记录参考', async () => {
    searchImpl = async () => ({ items: [webItem] })

    expect(await useChat.getState().sendMessage('最近有什么新模型')).toBe('ok')

    expect(searchCalls).toBe(1)
    expect(lastMessages[1].role).toBe('system')
    expect(lastMessages[1].content).toContain('【全网资料】')
    expect(lastMessages[1].content).toContain('新模型发布')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.status).toBe('done')
    expect(assistant?.references).toEqual([
      { kind: 'web', title: '新模型发布', url: 'https://example.com/a', site: 'example.com' }
    ])
    expect(assistant?.augmentNote).toBeUndefined()

    const rows = (await fake.messages.toArray()).filter((r) => r.role === 'assistant')
    expect(rows[0]?.references?.[0]?.title).toBe('新模型发布')
  })

  it('空结果写上提示但回答照常完成', async () => {
    searchImpl = async () => ({ items: [] })

    expect(await useChat.getState().sendMessage('查不到的问题')).toBe('ok')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.status).toBe('done')
    expect(assistant?.augmentNote).toContain('没搜到全网资料')
    expect(lastMessages.filter((m) => m.role === 'system')).toHaveLength(1)
  })

  it('搜索抛错不阻断发送', async () => {
    searchImpl = async () => {
      throw new Error('boom')
    }

    expect(await useChat.getState().sendMessage('服务不可用')).toBe('ok')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.status).toBe('done')
    expect(assistant?.augmentNote).toContain('搜索服务暂时不可用')
    expect(useChat.getState().searching).toBe(false)
  })

  it('8 秒超时后给出提示并继续回答', async () => {
    vi.useFakeTimers()
    try {
      searchImpl = () => new Promise(() => {})
      const sending = useChat.getState().sendMessage('会超时的问题')
      await vi.advanceTimersByTimeAsync(SEARCH_TIMEOUT_MS)
      expect(await sending).toBe('ok')

      const assistant = useChat.getState().messages.at(-1)
      expect(assistant?.status).toBe('done')
      expect(assistant?.augmentNote).toContain('搜索超时')
      expect(useChat.getState().searching).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('长期记忆', () => {
  const memoryRow = (over: Record<string, unknown>) => ({
    id: 'mem-1',
    kind: 'preference',
    content: '喜欢喝咖啡',
    source: 'chat',
    keywords: ['咖啡'],
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    ...over
  })

  const seedLongConversation = async () => {
    await fake.conversations.put({
      id: 'a',
      title: '会话 A',
      model: 'chat-test',
      createdAt: 1,
      updatedAt: 2,
      messageCount: 30
    })
    seed('a', 30)
    await useChat.getState().load()
  }

  it('有记忆时请求包含记忆段且历史仍为 12 条', async () => {
    await seedLongConversation()
    await fake.memories.put(memoryRow({}))
    await fake.memories.put(memoryRow({ id: 'mem-2', kind: 'identity', content: '看山', source: 'petName', keywords: [] }))

    await useChat.getState().sendMessage('我之前说过咖啡吗')

    expect(lastMessages).toHaveLength(1 + 1 + 12 + 1)
    expect(lastMessages[1].role).toBe('system')
    expect(lastMessages[1].content).toContain('长期记忆')
    expect(lastMessages[1].content).toContain('喜欢喝咖啡')
    expect(lastMessages[2].content).toBe('a 第 19 条')
    expect((await fake.memories.get('mem-1'))?.lastUsedAt).toBeGreaterThan(1)
  })

  it('无匹配记忆时不增加记忆段', async () => {
    await seedLongConversation()
    await fake.memories.put(memoryRow({}))

    await useChat.getState().sendMessage('今天天气怎么样')

    expect(lastMessages.filter((m) => m.role === 'system')).toHaveLength(1)
  })

  it('删除记忆后新会话不再注入该内容', async () => {
    await seedLongConversation()
    await fake.memories.put(memoryRow({}))
    await useChat.getState().sendMessage('我之前说过咖啡吗')
    expect(lastMessages[1].content).toContain('喜欢喝咖啡')

    await fake.memories.delete('mem-1')
    await useChat.getState().createConversation()
    await useChat.getState().sendMessage('我之前说过咖啡吗')

    expect(lastMessages.some((m) => m.role === 'system' && m.content.includes('喜欢喝咖啡'))).toBe(false)
  })

  it('提议被剥离并随消息落库', async () => {
    impl = async (requestId) => {
      emitChunk(requestId, '先给结论。\n[[记忆:偏好]] 先看结论再看推导')
      return { ok: true }
    }
    await useChat.getState().sendMessage('教我怎么说话')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.content).toBe('先给结论。')
    expect(assistant?.memoryOffer).toEqual({ kind: 'preference', content: '先看结论再看推导' })
    const rows = (await fake.messages.toArray()).filter((r) => r.role === 'assistant')
    expect(rows.at(-1)?.memoryOffer?.content).toBe('先看结论再看推导')
  })

  it('格式不合法时按普通文本保留', async () => {
    impl = async (requestId) => {
      emitChunk(requestId, '正文\n[[记忆]] 随便写的')
      return { ok: true }
    }
    await useChat.getState().sendMessage('聊聊')

    const assistant = useChat.getState().messages.at(-1)
    expect(assistant?.content).toBe('正文\n[[记忆]] 随便写的')
    expect(assistant?.memoryOffer).toBeUndefined()
  })
})

describe('参考落库与重试', () => {
  it('重试复用已记录参考且不重新搜索', async () => {
    await useChat.getState().createConversation()
    await useChat.getState().setWebSearch(true)
    searchImpl = async () => ({ items: [webItem] })
    impl = async () => ({ ok: false, error: '超时', kind: 'timeout' })

    await useChat.getState().sendMessage('第一条')
    const failed = useChat.getState().messages.at(-1)
    expect(failed?.status).toBe('failed')
    expect(failed?.references).toHaveLength(1)
    expect(searchCalls).toBe(1)

    impl = async (requestId) => {
      emitChunk(requestId, '这次好了')
      return { ok: true }
    }
    expect(await useChat.getState().retry(failed?.id ?? '')).toBe('ok')

    expect(searchCalls).toBe(1)
    const done = useChat.getState().messages.at(-1)
    expect(done?.status).toBe('done')
    expect(done?.references?.[0]?.title).toBe('新模型发布')
    expect(lastMessages[1].content).toContain('新模型发布')
  })
})
describe('会话摘要', () => {
  let summaryCalls = 0

  beforeEach(() => {
    summaryCalls = 0
  })

  const seedConversation = async (id: string, count = 2, updatedAt = count) => {
    await fake.conversations.put({
      id,
      title: id,
      model: 'chat-test',
      createdAt: 1,
      updatedAt,
      messageCount: count
    })
    seed(id, count)
  }

  const summaryImpl = (text = '用户和看山聊了增长实验复盘。') => {
    impl = async (requestId) => {
      if (requestId.startsWith('summary-')) {
        summaryCalls += 1
        emitChunk(requestId, text)
      }
      return { ok: true }
    }
  }

  it('切换会话时为上一个会话写入摘要', async () => {
    summaryImpl()
    await seedConversation('a')
    await seedConversation('b', 0, 1)

    await useChat.getState().load()
    await useChat.getState().selectConversation('b')

    await vi.waitFor(() => expect(summaryCalls).toBe(1))
    const rows = await fake.memories.where('originId').equals('a').toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      kind: 'summary',
      source: 'chat',
      content: '用户和看山聊了增长实验复盘。'
    })
  })

  it('没有新消息时不重复生成', async () => {
    summaryImpl()
    await seedConversation('a')
    await seedConversation('b', 0, 1)

    await useChat.getState().load()
    await useChat.getState().selectConversation('b')
    await vi.waitFor(() => expect(summaryCalls).toBe(1))

    await useChat.getState().selectConversation('a')
    await useChat.getState().selectConversation('b')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(summaryCalls).toBe(1)
  })

  it('生成中离开会话不生成摘要', async () => {
    await seedConversation('a')
    await seedConversation('b', 0, 1)
    await useChat.getState().load()

    const gate: { release?: (v: { ok: boolean }) => void } = {}
    impl = async (requestId) => {
      if (requestId.startsWith('summary-')) {
        summaryCalls += 1
        return { ok: true }
      }
      return new Promise((resolve) => {
        gate.release = resolve
      })
    }

    const sending = useChat.getState().sendMessage('继续聊')
    await vi.waitFor(() => expect(useChat.getState().streaming).toBe(true))
    await useChat.getState().selectConversation('b')
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(summaryCalls).toBe(0)
    gate.release?.({ ok: true })
    await sending
  })

  it('关闭摘要后不再生成', async () => {
    summaryImpl()
    await fake.kv.put({ key: MEMORY_PREFS_KEY, value: ['summary'], at: 1 })
    await seedConversation('a')
    await seedConversation('b', 0, 1)

    await useChat.getState().load()
    await useChat.getState().selectConversation('b')
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(summaryCalls).toBe(0)
    expect(await fake.memories.toArray()).toHaveLength(0)
  })

  it('空会话不生成', async () => {
    summaryImpl()
    await seedConversation('a', 0, 5)
    await seedConversation('b', 0, 1)

    await useChat.getState().load()
    await useChat.getState().selectConversation('b')
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(summaryCalls).toBe(0)
  })

  it('生成失败时不写入也不报错', async () => {
    impl = async (requestId) => {
      if (requestId.startsWith('summary-')) {
        summaryCalls += 1
        return { ok: false, error: '超时', kind: 'timeout' }
      }
      return { ok: true }
    }
    await seedConversation('a')
    await seedConversation('b', 0, 1)

    await useChat.getState().load()
    await useChat.getState().selectConversation('b')
    await vi.waitFor(() => expect(summaryCalls).toBe(1))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(await fake.memories.toArray()).toHaveLength(0)
  })

  it('摘要不阻塞会话切换', async () => {
    await seedConversation('a')
    await seedConversation('b', 0, 1)
    await useChat.getState().load()

    impl = async (requestId) =>
      requestId.startsWith('summary-') ? new Promise(() => {}) : { ok: true }

    await useChat.getState().selectConversation('b')
    expect(useChat.getState().currentId).toBe('b')
    expect(useChat.getState().messages).toHaveLength(0)
  })

  it('摘要命中关键词时注入系统提示', async () => {
    await fake.memories.put({
      id: 's1',
      kind: 'summary',
      content: '聊过增长实验复盘',
      source: 'chat',
      originId: 'c1',
      keywords: ['增长', '实验', '复盘'],
      createdAt: 1,
      updatedAt: Date.now(),
      lastUsedAt: 1
    })

    await useChat.getState().sendMessage('上次聊的增长实验复盘，结论是什么？')

    const injected = lastMessages.some(
      (m) => m.role === 'system' && m.content.includes('聊过增长实验复盘')
    )
    expect(injected).toBe(true)
  })
})

describe('桌宠固定会话', () => {
  it('首次打开创建固定会话，再次打开复用', async () => {
    const first = await useChat.getState().openPetChat()
    expect((await fake.conversations.get(first))?.title).toBe(PET_CHAT_TITLE)
    expect(useChat.getState().currentId).toBe(first)

    const second = await useChat.getState().openPetChat()
    expect(second).toBe(first)
    const rows = (await fake.conversations.toArray()).filter((c) => c.title === PET_CHAT_TITLE)
    expect(rows).toHaveLength(1)
  })

  it('重新开始清空消息并换一条新会话', async () => {
    const first = await useChat.getState().openPetChat()
    seed(first, 2)

    const second = await useChat.getState().restartPetChat()

    expect(second).not.toBe(first)
    expect(await fake.conversations.get(first)).toBeUndefined()
    expect(useChat.getState().currentId).toBe(second)
    expect(useChat.getState().messages).toEqual([])
    expect(await fake.messages.toArray()).toHaveLength(0)
  })

  it('流式期间刷新不覆盖正在生成的临时消息', async () => {
    await seedConversations()
    await useChat.getState().selectConversation('a')
    const temp = {
      id: 'temp',
      conversationId: 'a',
      role: 'assistant',
      content: '打字中',
      createdAt: 9,
      status: 'streaming'
    }
    useChat.setState({ streaming: true, messages: [temp] as never })

    await useChat.getState().refresh()

    expect(useChat.getState().messages).toEqual([temp])
  })
})
