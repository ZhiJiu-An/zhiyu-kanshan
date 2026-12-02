/**
 * 点击问候的个性化预取。
 *
 * 点击时先用本地句子即时反馈，这里在后台准备「下一句」：
 * - 只在模型已配置且非演示模式时工作；
 * - 只读说话风格与人格，不碰聊天记录、长期记忆；
 * - 失败、超时（8 秒）静默回落到本地句子，不打扰用户。
 */
import type { ChatTurn } from '@shared/contracts'
import { loadPersona } from '@/lib/persona'
import { voiceSystemPrompt } from '@/lib/personaPrompt'
import { loadPersonaVoice } from '@/lib/personaVoice'
import { type TimeBucket, timeBucketOf } from './petGreeting'

const TIMEOUT_MS = 8_000
/** 两次预取之间至少间隔，防止连点消耗 token */
const MIN_INTERVAL_MS = 60_000
/** 预取结果的保鲜期，过了就当没有 */
const CACHE_TTL_MS = 30 * 60_000
const MIN_LEN = 15
const MAX_LEN = 60
/** 不接天气，出现天气类事实直接丢弃，避免看起来像实时信息 */
const BAD_WORDS = ['天气', '气温', '温度', '下雨', '降雨']

interface ReadyConfig {
  demoMode?: boolean
  hasLlmKey?: boolean
  llm?: { baseUrl?: string; model?: string; provider?: string }
}

const BUCKET_LABEL: Record<TimeBucket, string> = {
  morning: '早上',
  noon: '中午',
  afternoon: '下午',
  evening: '晚上',
  late: '深夜'
}

let cached: { text: string; at: number } | null = null
let pending: Promise<void> | null = null
let lastStart = 0

/** 与聊天页一致的就绪判断，但排除演示模式（演示回复不适合当问候） */
async function llmReady(): Promise<boolean> {
  try {
    const cfg = (await window.api.getConfig()) as ReadyConfig
    if (cfg.demoMode) return false
    const llm = cfg.llm ?? {}
    return Boolean(llm.baseUrl && llm.model && (llm.provider === 'ollama' || cfg.hasLlmKey))
  } catch {
    return false
  }
}

function buildTurns(base: string, avoid: string): ChatTurn[] {
  const task = [
    `现在是${BUCKET_LABEL[timeBucketOf(new Date())]}，请主动对用户说一句话，像看山随口聊起。`,
    `要求：${MIN_LEN}–${MAX_LEN} 个字，一到两句话，口语化，不要提问。`,
    '不要引用或编造名句、数据、天气、新闻；不要提到自己是 AI。',
    avoid ? `不要和这句重复或过于相似：${avoid}` : ''
  ]
    .filter(Boolean)
    .join('\n')
  return [
    { role: 'system', content: base },
    { role: 'system', content: task }
  ]
}

/** 去引号、压成一段，再按长度与禁用词校验 */
function clean(raw: string): string | null {
  const text = raw
    .replace(/^[\s「『"“”']+/, '')
    .replace(/[\s」』"“”']+$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const len = Array.from(text).length
  if (len < MIN_LEN || len > MAX_LEN) return null
  if (BAD_WORDS.some((w) => text.includes(w))) return null
  return text
}

async function generate(avoid: string): Promise<string | null> {
  const [voice, persona] = await Promise.all([
    loadPersonaVoice().catch(() => null),
    loadPersona().catch(() => null)
  ])
  const requestId = `pet-greeting-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  let text = ''
  const off = window.api.onLlmChunk((p) => {
    if (p.requestId === requestId) text += p.chunk
  })
  let timer: ReturnType<typeof setTimeout> | undefined

  try {
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => {
        void window.api.llmCancel(requestId)
        resolve(null)
      }, TIMEOUT_MS)
    })
    const call = window.api
      .llmChat(requestId, buildTurns(voiceSystemPrompt(voice, persona), avoid))
      .then((r) => (r.ok ? text : null))
      .catch(() => null)
    const raw = await Promise.race([call, timeout])
    return raw ? clean(raw) : null
  } finally {
    if (timer !== undefined) clearTimeout(timer)
    off()
  }
}

/** 取走缓存里的个性化问候；取走后缓存清空，下一次点击重新预取 */
export function takeGreeting(): string | null {
  if (!cached) return null
  if (Date.now() - cached.at > CACHE_TTL_MS) {
    cached = null
    return null
  }
  const { text } = cached
  cached = null
  return text
}

/**
 * 预取下一句个性化问候。
 * 已有缓存、正在生成、距上次不足 60 秒或模型不可用时直接返回，不发请求。
 */
export function prefetchGreeting(avoid = ''): Promise<void> {
  if (pending) return pending
  const now = Date.now()
  if (cached && now - cached.at <= CACHE_TTL_MS) return Promise.resolve()
  if (now - lastStart < MIN_INTERVAL_MS) return Promise.resolve()

  pending = (async () => {
    if (!(await llmReady())) return
    lastStart = Date.now()
    const text = await generate(avoid)
    if (text) cached = { text, at: Date.now() }
  })().finally(() => {
    pending = null
  })
  return pending
}
