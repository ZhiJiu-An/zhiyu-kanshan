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

/** 一次聊天会话 */
export interface Conversation {
  id: string
  title: string
  /** 创建该会话时使用的模型，便于回溯 */
  model: string
  createdAt: number
  updatedAt: number
  messageCount: number
  /** 本会话引用的知识卡，最多 3 张，顺序即展示顺序；可选字段，无需升级 Dexie */
  cardIds?: string[]
  /** 本会话的全网搜索开关，默认关闭 */
  webSearch?: boolean
}

/** 一条助手消息实际用到的参考来源 */
export interface ChatReference {
  kind: 'card' | 'web'
  /** 知识卡 id；网页来源可空 */
  id?: string
  title: string
  url?: string
  /** 网页来源的站点名 */
  site?: string
}

/** 模型提议记住的一条内容，等待用户确认 */
export interface MemoryOffer {
  kind: 'preference' | 'fact'
  content: string
  /** 用户已确认写入 */
  accepted?: boolean
}

/** 一条消息；助手消息带生成状态，用户消息恒为 done */
export interface ChatMessage {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
  status: 'pending' | 'streaming' | 'done' | 'stopped' | 'failed'
  /** 失败原因归一后的枚举 */
  error?: 'unconfigured' | 'auth' | 'timeout' | 'error'
  /** 本轮实际使用的参考来源，随消息持久化 */
  references?: ChatReference[]
  /** 搜索失败时给用户看的短句 */
  augmentNote?: string
  /** 本轮回答附带的记忆提议 */
  memoryOffer?: MemoryOffer
}

/** 长期记忆类型：偏好、事实、事件、身份、会话摘要 */
export type MemoryKind = 'preference' | 'fact' | 'event' | 'identity' | 'summary'

/** 一条长期记忆；身份类按 source 唯一 */
export interface Memory {
  id: string
  kind: MemoryKind
  content: string
  source: 'petName' | 'userName' | 'card' | 'todo' | 'chat'
  /** 去重用的来源对象 id，如知识卡 id */
  originId?: string
  /** 本地分词结果，用于关键词匹配 */
  keywords: string[]
  createdAt: number
  updatedAt: number
  lastUsedAt: number
}

export class ZhiYuDB extends Dexie {
  cards!: Table<KnowledgeCard, string>
  quota!: Table<QuotaItem & { date: string }, string>
  audit!: Table<AuditRow, number>
  kv!: Table<{ key: string; value: unknown; at: number }, string>
  readingItems!: Table<ReadingItem, string>
  visits!: Table<VisitRow, string>
  todos!: Table<TodoItem, string>
  conversations!: Table<Conversation, string>
  messages!: Table<ChatMessage, string>
  memories!: Table<Memory, string>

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
    // v5 只新增会话与消息表，v1–v4 表结构保持不变
    this.version(5).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt',
      visits: 'day',
      todos: 'id, day, remindAt',
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt'
    })
    // v6 只新增长期记忆表，v1–v5 表结构保持不变
    this.version(6).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt',
      visits: 'day',
      todos: 'id, day, remindAt',
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt',
      memories: 'id, kind, source, originId, createdAt, updatedAt, lastUsedAt, *keywords'
    })
    // v7 给收藏文章补 cardId 索引：删除知识卡时要按它清空关联
    this.version(7).stores({
      cards: 'id, baseId, createdAt, *tags',
      quota: 'APIID, date',
      audit: '++id, at, action',
      kv: 'key',
      readingItems: 'id, url, addedAt, readAt, cardId',
      visits: 'day',
      todos: 'id, day, remindAt',
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt',
      memories: 'id, kind, source, originId, createdAt, updatedAt, lastUsedAt, *keywords'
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

/** 演示/兜底结果不进出缓存：否则一次接口失败会把「本地快照」锁在页面上，配好 Key 也看不到真实数据 */
function isFallbackResult(value: unknown): boolean {
  return (value as { demo?: boolean } | null)?.demo === true
}

/** 热榜缓存：当天内不重复消耗额度（额度只有 2 次/天） */
export async function cached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>,
  opts: { force?: boolean } = {}
): Promise<T> {
  // 浏览器预览（假后端）时不做缓存，改 mock 数据刷新就能看到
  if ((window as unknown as { __mock?: unknown }).__mock) return fn()
  if (!opts.force) {
    const hit = await db.kv.get(key)
    if (
      hit &&
      !isEmptyResult(hit.value) &&
      !isFallbackResult(hit.value) &&
      Date.now() - hit.at < ttlMs
    )
      return hit.value as T
  }
  const value = await fn()
  if (!isEmptyResult(value) && !isFallbackResult(value)) {
    await db.kv.put({ key, value, at: Date.now() })
  }
  return value
}
