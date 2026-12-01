import type { KnowledgeCard, QuotaItem, ReadingItem, TodoItem } from '@shared/types'
import Dexie, { type Table } from 'dexie'

export interface AuditRow {
  id?: number
  at: number
  action: string
  detail: string
  approved: boolean
}

/** 到访记录：按本地自然日唯一 */
export interface VisitRow {
  day: string
  at: number
}

export class ZhiYuDB extends Dexie {
  cards!: Table<KnowledgeCard, string>
  quota!: Table<QuotaItem & { date: string }, string>
  audit!: Table<AuditRow, number>
  kv!: Table<{ key: string; value: unknown; at: number }, string>
  readingItems!: Table<ReadingItem, string>
  visits!: Table<VisitRow, string>
  todos!: Table<TodoItem, string>

  constructor() {
    super('kanshan-zhiyu')
    this.version(1).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key'
    })
    // v2 只新增收藏文章表，v1 表结构保持不变
    this.version(2).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt'
    })
    // v3 只新增到访记录表，v1/v2 表结构保持不变
    this.version(3).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt',
      visits: 'day'
    })
    // v4 只新增今日待办表，v1–v3 表结构保持不变
    this.version(4).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt',
      visits: 'day',
      todos: 'id, day, remindAt'
    })
  }
}

export const db = new ZhiYuDB()

/** 空结果（[] 或 { items: [] }）不读也不写缓存：避免一次接口失败把页面锁空白半小时 */
function isEmptyResult(value: unknown): boolean {
  if (Array.isArray(value)) return value.length === 0
  const items = (value as { items?: unknown } | null)?.items
  return Array.isArray(items) && items.length === 0
}

/** 热榜缓存：当天内不重复消耗额度（额度只有 2 次/天） */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  // 浏览器预览（假后端）时不做缓存，改 mock 数据刷新就能看到
  if ((window as unknown as { __mock?: unknown }).__mock) return fn()
  const hit = await db.kv.get(key)
  if (hit && !isEmptyResult(hit.value) && Date.now() - hit.at < ttlMs) return hit.value as T
  const value = await fn()
  if (!isEmptyResult(value)) await db.kv.put({ key, value, at: Date.now() })
  return value
}
