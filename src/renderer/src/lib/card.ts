/**
 * 把「一条热榜 + 看山的直答」压成一张轻快照知识卡。
 * 这里不调任何接口，纯本地文本处理；归类交给主进程（DeepSeek / 关键词降级）。
 */
import type { KnowledgeCard } from '@shared/types'

/** 卡片在这里先落成「待归类」状态，归类结果回来后再改写 baseId */
export const PENDING_CONFIDENCE = 0

function uid(): string {
  return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/** 去掉 Markdown 记号，留下可读的中文短句 */
function stripMd(s: string): string {
  return s
    .replace(/^#{1,6}\s*/, '')
    .replace(/^\s*[-*+·•]\s+/, '')
    .replace(/^\s*\d+[.、)]\s+/, '')
    .replace(/\*\*/g, '')
    .replace(/[`>|]/g, '')
    .trim()
}

function clip(s: string, n: number): string {
  const t = s.trim().replace(/\s+/g, ' ')
  if (t.length <= n) return t
  const cut = t.slice(0, n)
  const i = Math.max(cut.lastIndexOf('，'), cut.lastIndexOf('、'), cut.lastIndexOf(' '))
  return `${(i > n * 0.6 ? cut.slice(0, i) : cut).replace(/[，、]$/, '')}…`
}

function firstSentence(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim()
  const m = s.match(/^[^。！？!?]{4,90}[。！？!?]/)
  return m ? m[0] : clip(s, 90)
}

function sentences(text: string): string[] {
  return text
    .replace(/\n+/g, '。')
    .split(/(?<=[。！？!?])/)
    .map((s) => stripMd(s))
    .filter((s) => s.length >= 6)
}

/** 直答正文 → 3–5 条要点，每条 ≤40 字 */
export function toPoints(text: string, max = 5): string[] {
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .map((s) => stripMd(s))
    .filter((s) => s.length >= 6 && !/^[-=—\s]+$/.test(s))

  const pool = lines.length >= 3 ? lines : sentences(text)
  const out: string[] = []
  for (const s of pool) {
    const t = clip(s, 40)
    if (t && !out.includes(t)) out.push(t)
    if (out.length >= max) break
  }
  return out
}

export interface CardInput {
  title: string
  url: string
  author: string
  /** 原文摘要（热榜的 Summary）——用来生成「关键摘录」 */
  summary: string
  /** 看山给出的回答正文 */
  answer: string
  /** 来源类型，默认知乎 */
  platform?: 'zhihu' | 'web'
  /** 网页来源的站点名 */
  siteName?: string
  /** 网页来源的发布时间 */
  publishedAt?: string
  /** 网页来源的权威度 */
  authority?: number
}

/** 从 URL 取域名，作为站点名的兜底 */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

export function buildCard(input: CardInput): KnowledgeCard {
  const now = Date.now()
  const body = input.answer.replace(/【演示模式】[^\n]*\n?/, '')
  const conclusion = clip(firstSentence(body), 30)

  // 直答经常自带「结论：」这类小节标题，去掉；和结论重复的那条也去掉
  const points = toPoints(body)
    .filter((p) => !/^(结论|总结|一句话(总结|结论)?)[：:]\s*$/.test(p))
    .map((p) => p.replace(/^(结论|总结)[：:]\s*/, ''))
    .filter((p, i) => !(i === 0 && conclusion.length > 8 && p.startsWith(conclusion.slice(0, 8))))

  // 摘要完整保留，方便在知识卡详情里回看；没有摘要时退回直答首句
  const excerpt = (input.summary || '').trim() || clip(firstSentence(body), 90)
  const fallbackPoint = clip(body, 40)
  const platform = input.platform ?? 'zhihu'
  const siteName = platform === 'web' ? input.siteName?.trim() || hostOf(input.url) : undefined
  const author = platform === 'web' ? siteName || '网页' : input.author || '知乎'

  return {
    id: uid(),
    title: input.title,
    conclusion,
    answer: body.trim(),
    points: points.length ? points : fallbackPoint ? [fallbackPoint] : [],
    excerpt,
    source: {
      author,
      platform,
      url: input.url,
      ...(siteName ? { siteName } : {}),
      ...(input.publishedAt ? { publishedAt: input.publishedAt } : {}),
      ...(input.authority !== undefined ? { authority: input.authority } : {}),
      snapshot: { voteUp: 0, comment: 0, savedAt: now }
    },
    baseId: 'inbox',
    tags: [],
    note: '',
    confidence: PENDING_CONFIDENCE,
    originalAlive: true,
    createdAt: now,
    updatedAt: now
  }
}
