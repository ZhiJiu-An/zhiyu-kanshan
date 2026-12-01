import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * 模型客户端单测：SSE 分帧与错误归一。
 * config / secrets 都被替换掉，避免把 Electron 拉进单测。
 */
const state = vi.hoisted(() => ({
  key: 'sk-test',
  provider: 'deepseek' as string,
  baseUrl: 'https://api.example.com/v1',
  model: 'chat-test'
}))

vi.mock('./config', () => ({
  loadConfig: () => ({
    llm: { provider: state.provider, baseUrl: state.baseUrl, model: state.model },
    customModels: []
  })
}))
vi.mock('./secrets', () => ({ resolveLlmKey: () => state.key }))

import { chatOnce, chatStream, LlmError, sseDeltas } from './llm'

const encoder = new TextEncoder()

function stream(...parts: string[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const p of parts) controller.enqueue(encoder.encode(p))
      controller.close()
    }
  })
}

async function collect(...parts: string[]): Promise<string[]> {
  const out: string[] = []
  for await (const delta of sseDeltas(stream(...parts))) out.push(delta)
  return out
}

const data = (content: string) =>
  `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`

beforeEach(() => {
  state.key = 'sk-test'
  state.provider = 'deepseek'
  state.baseUrl = 'https://api.example.com/v1'
  state.model = 'chat-test'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sseDeltas', () => {
  it('单个分片解析出一段文本', async () => {
    expect(await collect(data('你好'))).toEqual(['你好'])
  })

  it('一次到达多段时按顺序产出', async () => {
    expect(await collect(data('第一'), data('第二'))).toEqual(['第一', '第二'])
  })

  it('忽略心跳、空行、注释与非 data 行', async () => {
    expect(await collect(': ping\n\n', '\n', 'event: message\n', data('收到'), '\n')).toEqual(['收到'])
  })

  it('分帧在任意位置断开时仍能拼回完整 JSON', async () => {
    const raw = `${data('分段到达')}data: [DONE]\n\n`
    expect(await collect(raw.slice(0, 7), raw.slice(7, 23), raw.slice(23))).toEqual(['分段到达'])
  })

  it('遇到 [DONE] 立即结束，不再读后续分片', async () => {
    expect(await collect(data('前面'), 'data: [DONE]\n\n', data('后面'))).toEqual(['前面'])
  })

  it('最后一帧没有换行符也能解析', async () => {
    expect(await collect(data('结尾').trimEnd())).toEqual(['结尾'])
  })
})

describe('错误归一', () => {
  it('没配 Key 时直接报 unconfigured，不发请求', async () => {
    state.key = ''
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    await expect(chatOnce([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      kind: 'unconfigured'
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('401 归为 auth', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 401 })))
    await expect(chatOnce([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({ kind: 'auth' })
  })

  it('网关超时归为 timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 504 })))
    await expect(chatOnce([{ role: 'user', content: 'hi' }])).rejects.toMatchObject({
      kind: 'timeout'
    })
  })

  it('网络错误归为 error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      })
    )
    const err = await chatOnce([{ role: 'user', content: 'hi' }]).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(LlmError)
    expect((err as LlmError).kind).toBe('error')
  })
})

describe('chatStream', () => {
  it('请求带 stream: true，并逐段产出增量', async () => {
    const fetchSpy = vi.fn(
      async (_url?: unknown, _init?: unknown) =>
        new Response(stream(data('逐'), data('段'), 'data: [DONE]\n\n'), { status: 200 })
    )
    vi.stubGlobal('fetch', fetchSpy)

    const out: string[] = []
    for await (const piece of chatStream([{ role: 'user', content: 'hi' }])) out.push(piece)

    expect(out).toEqual(['逐', '段'])
    const init = fetchSpy.mock.calls[0]?.[1] as RequestInit
    const body = JSON.parse(String(init.body)) as { stream?: boolean; model?: string }
    expect(body.stream).toBe(true)
    expect(body.model).toBe('chat-test')
  })

  it('ollama 不带 response_format', async () => {
    state.provider = 'ollama'
    const fetchSpy = vi.fn(
      async (_url?: unknown, _init?: unknown) =>
        new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }))
    )
    vi.stubGlobal('fetch', fetchSpy)

    await chatOnce([{ role: 'user', content: 'hi' }], { json: true })
    const init = fetchSpy.mock.calls[0]?.[1] as RequestInit
    const body = JSON.parse(String(init.body)) as { response_format?: unknown }
    expect(body.response_format).toBeUndefined()
  })
})