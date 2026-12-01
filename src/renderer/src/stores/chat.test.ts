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
    cards: { toArray: async () => [] },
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

import { useChat } from './chat'

type LlmImpl = (requestId: string, messages: { role: string; content: string }[]) => Promise<any>

const chunkHandlers = new Set<(p: { requestId: string; chunk: string }) => void>()
let impl: LlmImpl = async () => ({ ok: true })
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
  llmCancel: async () => true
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
  fake.kv.clear()
  chunkHandlers.clear()
  lastMessages = []
  impl = async () => ({ ok: true })
  vi.stubGlobal('window', { api })
  useChat.setState({
    conversations: [],
    currentId: null,
    messages: [],
    loading: false,
    streaming: false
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
  it('删除会话时连同消息一起删掉', async () => {
    await fake.conversations.put({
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