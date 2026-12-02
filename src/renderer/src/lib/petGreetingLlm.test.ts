import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/db', () => ({
  db: {
    kv: {
      get: async (key: string) =>
        key === 'personaVoice'
          ? {
              key,
              value: { source: 'custom', style: '像朋友聊天', avoid: '', updatedAt: 1 },
              at: 1
            }
          : undefined,
      put: async () => {}
    },
    cards: { toArray: async () => [] }
  }
}))

type ChunkHandler = (p: { requestId: string; chunk: string }) => void

const handlers = new Set<ChunkHandler>()
let config: Record<string, unknown>
let chatImpl: (id: string, turns: { role: string; content: string }[]) => Promise<unknown>
let calls: { id: string; turns: { role: string; content: string }[] }[] = []
let cancelled: string[] = []

const GOOD_LINE = '今天也辛苦了，先把眼前这一小步走稳。'

beforeEach(() => {
  handlers.clear()
  calls = []
  cancelled = []
  config = { llm: { baseUrl: 'http://localhost:11434', model: 'm', provider: 'ollama' } }
  chatImpl = async (id) => {
    for (const h of handlers) h({ requestId: id, chunk: GOOD_LINE })
    return { ok: true }
  }
  vi.stubGlobal('window', {
    api: {
      getConfig: async () => config,
      onLlmChunk: (cb: ChunkHandler) => {
        handlers.add(cb)
        return () => handlers.delete(cb)
      },
      llmChat: (id: string, turns: { role: string; content: string }[]) => {
        calls.push({ id, turns })
        return chatImpl(id, turns)
      },
      llmCancel: async (id: string) => {
        cancelled.push(id)
        return true
      }
    }
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** 每个用例重新加载模块，清掉缓存与节流状态 */
async function load() {
  vi.resetModules()
  return import('./petGreetingLlm')
}

describe('个性化问候预取', () => {
  it('预取成功后下一次取用，再取为空', async () => {
    const { prefetchGreeting, takeGreeting } = await load()
    expect(takeGreeting()).toBeNull()

    await prefetchGreeting()

    expect(calls).toHaveLength(1)
    expect(takeGreeting()).toBe(GOOD_LINE)
    expect(takeGreeting()).toBeNull()
  })

  it('演示模式不发请求', async () => {
    config = { demoMode: true, llm: { baseUrl: 'http://x', model: 'm', provider: 'ollama' } }
    const { prefetchGreeting, takeGreeting } = await load()

    await prefetchGreeting()

    expect(calls).toHaveLength(0)
    expect(takeGreeting()).toBeNull()
  })

  it('未配置密钥且非 ollama 时不发请求', async () => {
    config = { llm: { baseUrl: 'http://x', model: 'm', provider: 'openai' } }
    const { prefetchGreeting, takeGreeting } = await load()

    await prefetchGreeting()

    expect(calls).toHaveLength(0)
    expect(takeGreeting()).toBeNull()
  })

  it('提示词只带风格与人格，不带聊天或记忆', async () => {
    const { prefetchGreeting } = await load()
    await prefetchGreeting()

    const [call] = calls
    expect(call.turns).toHaveLength(2)
    expect(call.turns.every((t) => t.role === 'system')).toBe(true)
    expect(call.turns[0].content).toContain('像朋友聊天')
    expect(call.turns[1].content).toContain('15')
    expect(call.turns[1].content).toContain('60')
  })

  it('生成中重复调用只发一个请求', async () => {
    let release: (v: unknown) => void = () => {}
    chatImpl = () => new Promise((resolve) => (release = resolve))
    const { prefetchGreeting } = await load()

    const first = prefetchGreeting()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    void prefetchGreeting()
    expect(calls).toHaveLength(1)

    release({ ok: true })
    await first
  })

  it('超过 8 秒取消并静默回落', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00'))
    chatImpl = () => new Promise(() => {})
    const { prefetchGreeting, takeGreeting } = await load()

    const task = prefetchGreeting()
    await vi.advanceTimersByTimeAsync(8_000)
    await task

    expect(cancelled).toHaveLength(1)
    expect(takeGreeting()).toBeNull()
  })

  it('60 秒内不重复预取', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-02T10:00:00'))
    const { prefetchGreeting, takeGreeting } = await load()

    await prefetchGreeting()
    expect(calls).toHaveLength(1)
    takeGreeting()

    await prefetchGreeting()
    expect(calls).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(61_000)
    await prefetchGreeting()
    expect(calls).toHaveLength(2)
  })
})
