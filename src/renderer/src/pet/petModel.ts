import type { GlobalSearchItem, HotItem, KnowledgeBaseId, SearchItem } from '@shared/types'
import { KNOWLEDGE_BASES } from '@shared/types'

/**
 * 桌宠的气泡有几个形态：
 * idle 无气泡 / teaser 主动冒一条 / asking 正在讲 /
 * saved 收下了 / list 发现或搜索结果 / search 输入框 / card 单条详情 / msg 一句话 /
 * todo 待办到点提醒 / chat 桌宠内聊天
 */
export type Stage =
  | 'idle'
  | 'teaser'
  | 'asking'
  | 'saved'
  | 'list'
  | 'search'
  | 'card'
  | 'msg'
  | 'todo'
  | 'chat'

/** 热榜和搜索结果字段不一样，这里统一成气泡里够用的四个字段 */
export interface Pick {
  title: string
  url: string
  summary: string
  author: string
  sourceKind?: 'zhihu' | 'web'
  siteName?: string
  publishedAt?: string
  authority?: number
  /** 热榜条目的本地内容分类，用于推荐理由与「不喜欢」的来源冷却 */
  topic?: string
}

export type From = 'discover' | 'search' | 'teaser'

/** 四种窗口尺寸：idle 只包住形象，compact 放一句话，bubble 放列表/详情，chat 放聊天面板 */
export function modeOf(s: Stage): 'idle' | 'compact' | 'bubble' | 'chat' {
  if (s === 'idle') return 'idle'
  if (s === 'chat') return 'chat'
  if (s === 'teaser' || s === 'msg' || s === 'saved' || s === 'todo') return 'compact'
  return 'bubble'
}

export const baseName = (id: string) =>
  KNOWLEDGE_BASES.find((b) => b.id === (id as KnowledgeBaseId))?.name ?? '收件箱'

function clean(text: string): string {
  return text
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*+]\s+/gm, '· ')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** 气泡里只留开头几句，够看又不会撑爆窗口 */
export function shorten(text: string, n = 150): string {
  const t = clean(text)
  return t.length > n ? `${t.slice(0, n)}…` : t
}

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export const fromHot = (it: HotItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.Summary ?? '',
  author: '知乎',
  sourceKind: 'zhihu',
  topic: it.topic
})

export const fromSearch = (it: SearchItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.ContentText || it.Headline || '',
  author: it.AuthorName || '知乎',
  sourceKind: 'zhihu'
})

export const fromGlobal = (it: GlobalSearchItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.Summary,
  author: it.SiteName || '网页',
  sourceKind: 'web',
  siteName: it.SiteName,
  publishedAt: it.PublishTime,
  authority: it.Authority
})
