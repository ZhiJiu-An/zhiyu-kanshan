/**
 * 模型客户端：所有对 OpenAI 兼容端点的请求都从这里出。
 *
 * 抽出来的原因：分类与聊天共用同一套 baseUrl 规整、鉴权头、超时与错误归一，
 * 两处各写一份必然漂移。密钥只在主进程解析，渲染层拿到的永远是文本增量。
 */
import type { ChatTurn, LlmErrorKind } from '@shared/contracts'
import { type LlmConfig, loadConfig } from './config'
import { resolveLlmKey } from './secrets'

export class LlmError extends Error {
  readonly kind: LlmErrorKind

  constructor(kind: LlmErrorKind, message: string) {
    super(message)
    this.name = 'LlmError'
    this.kind = kind
  }
}

interface Endpoint {
  llm: LlmConfig
  apiKey: string
  base: string
}

/** 未配置、缺 Key 都在发请求前拦下，避免用户敲完一段话才看到 401 */
function endpoint(): Endpoint {
  const { llm, customModels } = loadConfig()
  const apiKey = resolveLlmKey(llm, customModels)
  const base = (llm.baseUrl ?? '').replace(/\/+$/, '')
  if (!base || !llm.model) throw new LlmError('unconfigured', '还没配置模型端点或模型名')
  if (llm.provider !== 'ollama' && !apiKey) throw new LlmError('unconfigured', '还没配置模型 Key')
  return { llm, apiKey, base }
}

export interface ChatOptions {
  temperature?: number
  /** 非流式时要求 JSON 输出；ollama 不支持 response_format，自动忽略 */
  json?: boolean
  /** 调用方的取消信号（停止生成、窗口关闭） */
  signal?: AbortSignal
}

/** ollama 本地推理慢，沿用 classify 的超时口径 */
const timeoutFor = (provider: string) => (provider === 'ollama' ? 30_000 : 10_000)

/**
 * 统一请求：拼 URL、头、body，把「超时」与「外部取消」合并到一个 signal。
 * 外部取消不包装成 LlmError，交给 IPC 层按 stopped 处理。
 */
async function request(body: Record<string, unknown>, opts: ChatOptions): Promise<Response> {
  const { llm, apiKey, base } = endpoint()
  const ctrl = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, timeoutFor(llm.provider))
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort, { once: true })

  const payload: Record<string, unknown> = { model: llm.model, ...body }
  if (llm.provider === 'ollama') delete payload.response_format

  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {})
      },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    })
    if (!res.ok) {
      if (res.status === 401 || res.status === 403)
        throw new LlmError('auth', `Key 无效或已过期（HTTP ${res.status}）`)
      if (res.status === 408 || res.status === 504)
        throw new LlmError('timeout', `模型响应超时（HTTP ${res.status}）`)
      throw new LlmError('error', `模型接口返回 HTTP ${res.status}`)
    }
    return res
  } catch (err) {
    if (err instanceof LlmError) throw err
    if (opts.signal?.aborted) throw err
    if (timedOut) throw new LlmError('timeout', '模型响应超时')
    throw new LlmError('error', err instanceof Error ? err.message : String(err))
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

/** 非流式：返回整段文本。分类与后续的气泡台词都用它。 */
export async function chatOnce(messages: ChatTurn[], opts: ChatOptions = {}): Promise<string> {
  const res = await request(
    {
      temperature: opts.temperature ?? 0.7,
      ...(opts.json ? { response_format: { type: 'json_object' } } : {}),
      messages
    },
    opts
  )
  let json: { choices?: { message?: { content?: string } }[] }
  try {
    json = (await res.json()) as typeof json
  } catch {
    throw new LlmError('error', '模型返回的不是 JSON')
  }
  const text = json.choices?.[0]?.message?.content
  if (typeof text !== 'string') throw new LlmError('error', '模型返回格式不正确')
  return text
}

/** 流式：逐段产出增量文本。调用方负责拼接与停止。 */
export async function* chatStream(
  messages: ChatTurn[],
  opts: ChatOptions = {}
): AsyncGenerator<string> {
  const res = await request({ temperature: opts.temperature ?? 0.7, stream: true, messages }, opts)
  if (!res.body) throw new LlmError('error', '模型没有返回流式响应')
  yield* sseDeltas(res.body)
}

interface SseChunk {
  choices?: { delta?: { content?: string }; message?: { content?: string } }[]
  error?: { message?: string } | string
}

/** 从一行 data 里取增量；非 JSON 行（网关日志、心跳）一律忽略 */
function readDelta(data: string): string | null {
  let json: SseChunk
  try {
    json = JSON.parse(data) as SseChunk
  } catch {
    return null
  }
  if (json.error) {
    const message =
      typeof json.error === 'string' ? json.error : (json.error.message ?? '模型返回错误')
    throw new LlmError('error', message)
  }
  const choice = json.choices?.[0]
  const text = choice?.delta?.content ?? choice?.message?.content
  return typeof text === 'string' && text ? text : null
}

/**
 * 解析 SSE 流：按行切分、忽略空行与注释、只认 data: 行、遇 [DONE] 结束。
 * 分帧可能在任意位置断开，所以未闭合的尾巴留在 buffer 里等下一块。
 */
export async function* sseDeltas(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finished = false

  const take = function* (line: string): Generator<string> {
    const text = line.trim()
    if (!text || text.startsWith(':') || !text.startsWith('data:')) return
    const data = text.slice(5).trim()
    if (!data) return
    if (data === '[DONE]') {
      finished = true
      return
    }
    const delta = readDelta(data)
    if (delta) yield delta
  }

  try {
    while (!finished) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split(/\r?\n/)
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        yield* take(line)
        if (finished) return
      }
    }
    // 最后一帧可能没有换行符
    if (!finished) yield* take(buffer)
  } finally {
    try {
      await reader.cancel()
    } catch {
      /* 已经读完时 cancel 会抛，忽略 */
    }
  }
}