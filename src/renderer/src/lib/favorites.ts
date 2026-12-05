import type { FavoriteItem, KnowledgeBaseId } from '@shared/types'
import { db } from '@/db'
import { classifyCategory, isKnowledgeBaseId } from '@/lib/category'

/** 一条知乎收藏 + 它所属的收藏夹名（卡片徽标与筛选项都用这个名字） */
export type FavoriteRow = FavoriteItem & { Folder: string }

/**
 * 合并多个收藏夹的内容：同一 URL 可能出现在多个收藏夹，只保留首次出现的那个；
 * 合并后按收藏时间倒序，和知乎“最近收藏”的阅读顺序一致。
 */
export function mergeFavoriteFolders(groups: { folder: string; items: FavoriteItem[] }[]): FavoriteRow[] {
  const seen = new Set<string>()
  const rows: FavoriteRow[] = []
  for (const { folder, items } of groups) {
    for (const it of items) {
      if (!it?.Url || seen.has(it.Url)) continue
      seen.add(it.Url)
      rows.push({ ...it, Folder: folder })
    }
  }
  return rows.sort((a, b) => (b.FavTime ?? 0) - (a.FavTime ?? 0))
}

/** 知乎收藏的分类缓存：只存 URL 与分类 id，不保存收藏正文 */
export type FavoriteCategoryMap = Record<string, KnowledgeBaseId>
export const FAVORITES_CATEGORY_KEY = 'zhihuFavCategories'

type FavoriteLike = { Url?: string; Title?: string; Summary?: string }

async function readCache(): Promise<FavoriteCategoryMap> {
  const row = await db.kv.get(FAVORITES_CATEGORY_KEY)
  const value = row?.value
  if (!value || typeof value !== 'object') return {}
  const map: FavoriteCategoryMap = {}
  for (const [url, baseId] of Object.entries(value as Record<string, unknown>)) {
    if (url && typeof baseId === 'string' && isKnowledgeBaseId(baseId)) map[url] = baseId
  }
  return map
}

/**
 * 为知乎收藏补齐分类：命中缓存直接返回，新 URL 低并发归类并逐条写回。
 * 每次结果变化都会回调 onProgress，便于界面分批显示徽标。
 */
export async function classifyFavorites(
  items: FavoriteLike[],
  onProgress?: (map: FavoriteCategoryMap) => void
): Promise<FavoriteCategoryMap> {
  const cache = await readCache()
  onProgress?.({ ...cache })

  const seen = new Set<string>()
  const missing: { url: string; title: string; summary: string }[] = []
  for (const it of items) {
    const url = it.Url
    if (!url || cache[url] || seen.has(url)) continue
    seen.add(url)
    missing.push({
      url,
      title: String(it.Title ?? ''),
      summary: String(it.Summary ?? '')
    })
  }

  let cursor = 0
  let changed = false
  const worker = async () => {
    while (cursor < missing.length) {
      const item = missing[cursor++]
      const baseId = await classifyCategory(item.title, item.summary)
      // 归类失败保持未分类，下次同步再试；不把失败结果永久缓存
      if (!baseId) continue
      cache[item.url] = baseId
      changed = true
      onProgress?.({ ...cache })
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, missing.length) }, () => worker()))
  // 本轮结束统一落库：避免每条新收藏都把整份缓存序列化写一次
  if (changed) {
    await db.kv.put({ key: FAVORITES_CATEGORY_KEY, value: { ...cache }, at: Date.now() })
  }
  return cache
}
