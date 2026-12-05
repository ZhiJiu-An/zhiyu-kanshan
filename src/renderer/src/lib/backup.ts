/**
 * 本地数据备份：把 localStorage 偏好与 IndexedDB 全量知识资产打成一个文件。
 *
 * 背景：v1 的导出只含 localStorage 快照，知识卡、收藏文章、打卡与成长都在
 * Dexie 里，导出后并不在备份内。用户按「请先导出备份」的提示操作再重置，
 * 会以为已经备份而实际上知识卡无法恢复。v2 把四张表一并纳入。
 *
 * kv 表混放了用户资产、设备状态与接口缓存，所以用**显式白名单**而不是黑名单：
 * 将来新增的 kv 键默认不进备份，比默认进更安全。
 */

import type { KnowledgeCard, ReadingItem, TodoItem } from '@shared/types'
import { type ChatMessage, type Conversation, db, type Memory, type VisitRow } from '@/db'

export const BACKUP_FORMAT = 'kanshan-backup'
/** v5：长期记忆纳入备份 */
export const BACKUP_VERSION = 5

export type KvRow = { key: string; value: unknown; at: number }

/**
 * 允许进入备份的 kv 键。
 *
 * - petEnergy          等级与成长进度全由 earned 派生，丢了桌宠退回 Lv.1
 * - petPrefs.disliked  用户真实表达过的偏好，重建不了
 * - petCelebratedLevel 不带走会在导入后把历史等级重新庆祝一遍
 * - knowledgePersona   pending 里存着主人格 3 天防抖进度，丢了人格判定回退
 * - personaVoice       用户手写的说话风格，重建不了
 * - memoryPrefs        用户关掉的记忆类型，跨机应保持同一套偏好
 *
 * 刻意排除：
 * - hot / petSeen              接口缓存与其附属状态，跨机注入即过期数据
 * - petRhythm                  与本机当天使用节奏绑定，跨机无意义
 * - readingItemsMigrated
 *   legacyCardsMigrated        迁移标记。带走会让目标机器误以为已迁移，
 *                              永久跳过它自己的 localStorage 迁移，旧数据静默丢失
 */
export const BACKUP_KV_KEYS = [
  'petEnergy',
  'petPrefs.disliked',
  'petCelebratedLevel',
  'knowledgePersona',
  'personaVoice',
  'memoryPrefs'
] as const

/** 绝不能写入目标库的键，即使备份文件里被人为塞了进来 */
export const BLOCKED_KV_KEYS = ['readingItemsMigrated', 'legacyCardsMigrated'] as const

export interface BackupPayload {
  cards: KnowledgeCard[]
  readingItems: ReadingItem[]
  visits: VisitRow[]
  todos: TodoItem[]
  conversations: Conversation[]
  messages: ChatMessage[]
  memories: Memory[]
  kv: KvRow[]
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: number
  exportedAt: number
  /** 原 localStorage 快照（Workspace 的 Store） */
  prefs: unknown
  db: BackupPayload
}

/** 合并：按主键 upsert，目标库里备份没有的记录保持不动（默认，不会删东西）
 *  替换：先清空再写入，用于换机完整迁移或回滚一次误删 */
export type ImportMode = 'merge' | 'replace'

export interface ImportStats {
  cards: number
  readingItems: number
  visits: number
  todos: number
  conversations: number
  messages: number
  memories: number
  kv: number
}

export interface ParsedBackup {
  version: number
  exportedAt: number
  prefs: unknown
  payload: BackupPayload
  /** v1 旧备份：只有 localStorage 快照，不含知识卡 */
  legacy: boolean
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : []
}

/** 只保留有字符串主键的行，避免坏数据让 bulkPut 整批失败 */
function keyedRows<T>(rows: unknown[], key: string): T[] {
  return rows.filter((r) => isObject(r) && typeof r[key] === 'string' && r[key] !== '') as T[]
}

function sanitizeKv(rows: unknown[]): KvRow[] {
  const allow = new Set<string>(BACKUP_KV_KEYS)
  const blocked = new Set<string>(BLOCKED_KV_KEYS)
  const out: KvRow[] = []
  for (const r of rows) {
    if (!isObject(r)) continue
    const key = r.key
    if (typeof key !== 'string' || !key) continue
    if (blocked.has(key) || !allow.has(key)) continue
    out.push({ key, value: r.value, at: typeof r.at === 'number' ? r.at : Date.now() })
  }
  return out
}

/** 从当前库收集全量数据 */
export async function collectBackup(prefs: unknown): Promise<BackupFile> {
  const [cards, readingItems, visits, todos, conversations, messages, memories, kv] = await Promise.all([
    db.cards.toArray(),
    db.readingItems.toArray(),
    db.visits.toArray(),
    db.todos.toArray(),
    db.conversations.toArray(),
    db.messages.toArray(),
    db.memories.toArray(),
    db.kv.toArray()
  ])
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: Date.now(),
    prefs,
    db: {
      cards,
      readingItems,
      visits,
      todos,
      conversations,
      messages,
      memories,
      kv: sanitizeKv(kv)
    }
  }
}

/**
 * 解析备份文件。没有 format 字段的一律按 v1 处理：
 * 整个对象就是当年的 localStorage 快照，只能恢复偏好。
 */
export function parseBackup(raw: unknown): ParsedBackup {
  if (!isObject(raw)) throw new Error('备份格式不正确')

  if (raw.format !== BACKUP_FORMAT) {
    // v1：裸 Store。用 cards 字段判断是不是真的旧快照，避免把任意 JSON 当备份
    if (!Array.isArray(raw.cards) && !Array.isArray(raw.links)) {
      throw new Error('备份格式不正确')
    }
    return {
      version: 1,
      exportedAt: 0,
      prefs: raw,
      payload: {
        cards: [],
        readingItems: [],
        visits: [],
        todos: [],
        conversations: [],
        messages: [],
        memories: [],
        kv: []
      },
      legacy: true
    }
  }

  const version = typeof raw.version === 'number' ? raw.version : 0
  if (version > BACKUP_VERSION) {
    throw new Error(`备份来自更新的版本（v${version}），当前应用无法读取`)
  }

  const body = isObject(raw.db) ? raw.db : {}
  return {
    version,
    exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : 0,
    prefs: raw.prefs,
    payload: {
      cards: keyedRows<KnowledgeCard>(asArray(body.cards), 'id'),
      readingItems: keyedRows<ReadingItem>(asArray(body.readingItems), 'id'),
      visits: keyedRows<VisitRow>(asArray(body.visits), 'day'),
      // v2 备份没有 todos，解析为空数组而不是报错
      todos: keyedRows<TodoItem>(asArray(body.todos), 'id'),
      // v3 及更早的备份没有会话，同样按空数组处理
      conversations: keyedRows<Conversation>(asArray(body.conversations), 'id'),
      messages: keyedRows<ChatMessage>(asArray(body.messages), 'id'),
      // v4 及更早的备份没有记忆，按空数组处理
      memories: keyedRows<Memory>(asArray(body.memories), 'id'),
      kv: sanitizeKv(asArray(body.kv))
    },
    legacy: false
  }
}

/**
 * 把解析后的数据写回库。整个过程包在一个事务里，
 * 中途失败会整体回滚，不会留下半张库。
 */
export async function applyBackup(p: BackupPayload, mode: ImportMode): Promise<ImportStats> {
  await db.transaction(
    'rw',
    [db.cards, db.readingItems, db.visits, db.todos, db.conversations, db.messages, db.memories, db.kv],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.cards.clear(),
          db.readingItems.clear(),
          db.visits.clear(),
          db.todos.clear(),
          db.conversations.clear(),
          db.messages.clear(),
          db.memories.clear()
        ])
        // kv 只清备份覆盖的那几个键：迁移标记和本机缓存必须留在原地
        await Promise.all(BACKUP_KV_KEYS.map((k) => db.kv.delete(k)))
      }
      if (p.cards.length) await db.cards.bulkPut(p.cards)
      if (p.readingItems.length) await db.readingItems.bulkPut(p.readingItems)
      if (p.visits.length) await db.visits.bulkPut(p.visits)
      if (p.todos.length) await db.todos.bulkPut(p.todos)
      if (p.conversations.length) await db.conversations.bulkPut(p.conversations)
      if (p.messages.length) await db.messages.bulkPut(p.messages)
      if (p.memories.length) await db.memories.bulkPut(p.memories)
      if (p.kv.length) await db.kv.bulkPut(p.kv)
    }
  )
  return {
    cards: p.cards.length,
    readingItems: p.readingItems.length,
    visits: p.visits.length,
    todos: p.todos.length,
    conversations: p.conversations.length,
    messages: p.messages.length,
    memories: p.memories.length,
    kv: p.kv.length
  }
}

/**
 * 清空本地知识资产。
 * kv 同样只清白名单内的键，保留迁移标记，避免重置后又触发一次旧数据迁移。
 */
export async function clearLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.cards, db.readingItems, db.visits, db.todos, db.conversations, db.messages, db.memories, db.kv],
    async () => {
      await Promise.all([
        db.cards.clear(),
        db.readingItems.clear(),
        db.visits.clear(),
        db.todos.clear(),
        db.conversations.clear(),
        db.messages.clear(),
        db.memories.clear()
      ])
      await Promise.all(BACKUP_KV_KEYS.map((k) => db.kv.delete(k)))
    }
  )
}

/** 导出文件名：带日期便于用户区分多份备份 */
export function backupFileName(at = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `kanshan-backup-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}.json`
}

/** 触发浏览器下载 */
export function downloadJson(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // 立即 revoke 会让部分浏览器认为下载被取消；延后一拍再释放
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
