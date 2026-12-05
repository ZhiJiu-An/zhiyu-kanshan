import { topicOf } from '@shared/topics'
import type { HotItem } from '@shared/types'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { cached } from '@/db'
import { DISCOVER_THEMES, type DiscoverThemeId, themeOf } from '../bridge'
import { prettyError } from './errorText'
import { searchCache } from './searchCache'

/** 发现页统一展示项：知乎热榜 / 知乎搜索 / 全网搜索都收成这一种 */
export interface FeedItem {
  title: string
  url: string
  summary: string
  author: string
  kind: 'zhihu' | 'web'
  thumb: string
  siteName?: string
  publishedAt?: string
  authority?: number
  topic: string
  theme: DiscoverThemeId | null
}

export type FeedMode = 'hot' | 'zhihu'
export type TopicFilter = 'all' | 'other' | DiscoverThemeId

interface SearchResponse {
  items?: RawItem[]
  demo?: boolean
  reason?: string
}

type RawItem = Record<string, unknown>

const SUMMARY_CLIP = 180

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' ? v : undefined
}

function clip(text: string, limit: number): string {
  const s = text.replace(/\s+/g, ' ').trim()
  return s.length <= limit ? s : `${s.slice(0, limit)}…`
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function mapHot(raw: HotItem): FeedItem {
  const title = str(raw.Title).trim()
  const summary = clip(str(raw.Summary), SUMMARY_CLIP)
  const topic = topicOf(title, summary)
  return {
    title,
    url: str(raw.Url),
    summary,
    author: '知乎热榜',
    kind: 'zhihu',
    thumb: str(raw.ThumbnailUrl),
    topic,
    theme: themeOf(topic)
  }
}

export function mapSearch(raw: RawItem): FeedItem {
  const title = str(raw.Title).trim() || str(raw.Headline).trim()
  const summary = clip(str(raw.ContentText) || str(raw.Headline), SUMMARY_CLIP)
  const topic = topicOf(title, summary)
  return {
    title,
    url: str(raw.Url),
    summary,
    author: str(raw.AuthorName) || '知乎',
    kind: 'zhihu',
    thumb: str(raw.AuthorAvatar),
    topic,
    theme: themeOf(topic)
  }
}

export function mapGlobal(raw: RawItem): FeedItem {
  const title = str(raw.Title).trim()
  const summary = clip(str(raw.Summary), SUMMARY_CLIP)
  const topic = topicOf(title, summary)
  const siteName = str(raw.SiteName) || hostOf(str(raw.Url))
  return {
    title,
    url: str(raw.Url),
    summary,
    author: siteName || '网页',
    kind: 'web',
    thumb: '',
    siteName,
    publishedAt: str(raw.PublishTime) || undefined,
    authority: num(raw.Authority),
    topic,
    theme: themeOf(topic)
  }
}

export interface DiscoverFeed {
  mode: FeedMode
  items: FeedItem[]
  /** 按当前主题筛选后的知乎结果 */
  shown: FeedItem[]
  globalItems: FeedItem[]
  topics: (typeof DISCOVER_THEMES)[number][]
  counts: Record<string, number>
  /** 未分类条目数，用于「其他」筛选 */
  otherCount: number
  topic: TopicFilter
  setTopic: (t: TopicFilter) => void
  loading: boolean
  searching: boolean
  searched: string
  /** 热榜首次拉取时间（ms），用于「更新于」；非热榜模式为 null */
  fetchedAt: number | null
  demo: boolean
  reason: string
  fail: string
  clearFail: () => void
  loadHot: (force?: boolean) => Promise<void>
  searchZhihu: (q: string) => Promise<void>
  supplementGlobal: () => Promise<void>
}

/** 发现页数据层：热榜 / 知乎搜索 / 全网补充，三种来源共用一套展示项 */
export function useDiscoverFeed(onQuotaConsumed?: () => void): DiscoverFeed {
  const [mode, setMode] = useState<FeedMode>('hot')
  const [items, setItems] = useState<FeedItem[]>([])
  const [globalItems, setGlobalItems] = useState<FeedItem[]>([])
  const [topic, setTopic] = useState<TopicFilter>('all')
  const [loading, setLoading] = useState(true)
  const [searching, setSearching] = useState(false)
  const [searched, setSearched] = useState('')
  const [fetchedAt, setFetchedAt] = useState<number | null>(null)
  const [demo, setDemo] = useState(false)
  const [reason, setReason] = useState('')
  const [fail, setFail] = useState('')

  const quotaRef = useRef(onQuotaConsumed)
  quotaRef.current = onQuotaConsumed
  /** 热榜与搜索共用的单调序号：只让最新一次请求改写列表 */
  const seqRef = useRef(0)

  const applyMeta = useCallback((res: { demo?: boolean; reason?: string }) => {
    setDemo(!!res.demo)
    setReason(res.reason ?? '')
  }, [])

  const loadHot = useCallback(async (force = false) => {
    const seq = ++seqRef.current
    setLoading(true)
    setSearching(false)
    setFail('')
    setTopic('all')
    try {
      const res = await cached('hot', 30 * 60_000, () => window.api.hot(30), { force })
      if (seq !== seqRef.current) return
      setItems(res.items.map(mapHot))
      setGlobalItems([])
      setMode('hot')
      setSearched('')
      // 旧版本缓存没有 fetchedAt，用当前时间兜底，避免显示成 1970
      setFetchedAt(typeof res.fetchedAt === 'number' ? res.fetchedAt : Date.now())
      applyMeta(res)
    } catch (e) {
      if (seq !== seqRef.current) return
      setItems([])
      setFetchedAt(null)
      setFail(prettyError(e))
    } finally {
      if (seq === seqRef.current) setLoading(false)
      // 热榜调用结束后刷新额度，界面不用重新进页面
      quotaRef.current?.()
    }
  }, [applyMeta])

  useEffect(() => {
    void loadHot()
  }, [loadHot])

  const searchZhihu = useCallback(
    async (q: string) => {
      const query = q.trim()
      if (!query) return
      const seq = ++seqRef.current
      setSearching(true)
      setLoading(false)
      setFail('')
      setTopic('all')
      setSearched(query)
      setMode('zhihu')
      try {
        const res = await searchCache.get<SearchResponse>('zhihu', query, () => window.api.search(query, 10))
        if (seq !== seqRef.current) return
        setItems((res.items ?? []).map(mapSearch))
        setGlobalItems([])
        applyMeta(res)
        quotaRef.current?.()
      } catch (e) {
        if (seq !== seqRef.current) return
        setItems([])
        setFail(prettyError(e))
      } finally {
        if (seq === seqRef.current) setSearching(false)
      }
    },
    [applyMeta]
  )

  const supplementGlobal = useCallback(async () => {
    const query = searched.trim()
    if (!query || mode === 'hot') return
    setFail('')
    try {
      const res = await searchCache.get<SearchResponse>('global', query, () =>
        window.api.search(query, 3, 'global')
      )
      setGlobalItems((res.items ?? []).map(mapGlobal))
      quotaRef.current?.()
    } catch (e) {
      setGlobalItems([])
      setFail(prettyError(e))
    }
  }, [mode, searched])

  const topics = useMemo(() => DISCOVER_THEMES.filter((t) => items.some((i) => i.theme === t.id)), [items])

  const counts = useMemo(() => {
    const map: Record<string, number> = {}
    for (const item of items) {
      if (item.theme) map[item.theme] = (map[item.theme] ?? 0) + 1
    }
    return map
  }, [items])

  const otherCount = useMemo(() => items.filter((i) => !i.theme).length, [items])

  const shown = useMemo(() => {
    if (topic === 'all') return items
    if (topic === 'other') return items.filter((i) => !i.theme)
    return items.filter((i) => i.theme === topic)
  }, [items, topic])

  return {
    mode,
    items,
    shown,
    globalItems,
    topics,
    counts,
    otherCount,
    topic,
    setTopic,
    loading,
    searching,
    searched,
    fetchedAt,
    demo,
    reason,
    fail,
    clearFail: () => setFail(''),
    loadHot,
    searchZhihu,
    supplementGlobal
  }
}
