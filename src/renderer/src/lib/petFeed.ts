/**
 * 桌宠的「内容供给」：从本地热榜缓存里挑一条还没聊过的。
 * 优先读「发现」页写下的缓存，缓存没有才真正调接口（热榜 100 次/天，够用但不浪费）。
 * 挑哪条由 petFeedPick 的纯逻辑决定，这里的职责是读偏好、落盘已读。
 * 人格锚点由调用方传入，内容供给本身不直接依赖人格模块。
 */
import { db } from '@/db'
import type { HotItem } from '@shared/types'
import {
  chooseNext,
  markDisliked as markDislikedPrefs,
  normalizePrefs,
  type Chosen,
  type PetPrefs
} from './petFeedPick'

const CACHE_KEY = 'hot'
const SEEN_KEY = 'petSeen'
const PREFS_KEY = 'petPrefs.disliked'
const SEEN_MAX = 30

interface HotPayload {
  items?: HotItem[]
}

export async function readHot(): Promise<HotItem[]> {
  const hit = await db.kv.get(CACHE_KEY)
  const cached = (hit?.value as HotPayload | undefined)?.items ?? []
  if (cached.length) return cached
  try {
    const res = (await window.api.hot(12)) as HotPayload & { demo?: boolean; reason?: string }
    const items = res.items ?? []
    if (items.length) await db.kv.put({ key: CACHE_KEY, value: res, at: Date.now() })
    return items
  } catch {
    return []
  }
}

export async function loadPrefs(): Promise<PetPrefs> {
  const row = await db.kv.get(PREFS_KEY)
  return normalizePrefs(row?.value)
}

/** 记一次「不喜欢」，之后同类来源 7 天降权 */
export async function markDisliked(item: HotItem): Promise<void> {
  const prefs = await loadPrefs()
  await db.kv.put({ key: PREFS_KEY, value: markDislikedPrefs(prefs, item, Date.now()), at: Date.now() })
}

/** 最近知识卡最集中的知识库；收件箱不参与，没有则返回 null */
async function topBaseOfCards(): Promise<string | null> {
  const rows = await db.cards.toArray()
  const tally: Record<string, number> = {}
  for (const c of rows) {
    if (!c.baseId || c.baseId === 'inbox') continue
    tally[c.baseId] = (tally[c.baseId] ?? 0) + 1
  }
  let best: string | null = null
  let max = 0
  for (const [id, n] of Object.entries(tally)) {
    if (n > max) {
      max = n
      best = id
    }
  }
  return best
}

/** 调用方整理好的偏好锚点；没有依据时两项都为 null */
export interface FeedAnchor {
  /** 人格锚点对应的知识库 */
  base: string | null
  /** 人格类型四字母，仅用于理由文案 */
  type: string | null
}

export async function pickNext(
  anchor: FeedAnchor = { base: null, type: null }
): Promise<Chosen | null> {
  const items = await readHot()
  if (!items.length) return null

  const seenRow = await db.kv.get(SEEN_KEY)
  const seen = (seenRow?.value as string[] | undefined) ?? []
  const [prefs, topBase] = await Promise.all([loadPrefs(), topBaseOfCards()])

  const chosen = chooseNext({
    items,
    seen,
    prefs,
    anchorBase: anchor.base,
    anchorType: anchor.type,
    topBase,
    now: Date.now()
  })
  if (!chosen) return null

  const next = [...seen.filter((u) => items.some((it) => it.Url === u)), chosen.item.Url].slice(-SEEN_MAX)
  await db.kv.put({ key: SEEN_KEY, value: next, at: Date.now() })
  return chosen
}

/** 主窗口里已经保存过的条目，桌宠就别再推荐了 */
export async function isSaved(url: string): Promise<boolean> {
  // source.url 没有建索引，卡片量很小，直接全量比
  const all = await db.cards.toArray()
  return all.some((c) => c.source.url === url)
}
