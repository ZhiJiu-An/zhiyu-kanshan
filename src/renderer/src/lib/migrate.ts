/**
 * 旧 localStorage（kanshan-v1）到本地库的一次性数据迁移。
 *
 * - `links`（用户手动添加的真实 URL）→ `readingItems`
 * - `readLinks` → `readingItems.readAt`
 * - 旧 `cards`（真实知识卡）→ `cards`，已放在 IndexedDB 里的同 id 卡片不覆盖
 *
 * 两部分使用独立 kv 标记，只各执行一次；`welcome` 演示卡和「链接收藏 / 资料整理」
 * 这类非知识卡条目不迁移。`saved` / `read` / `progress` 指向预置演示正文，属于 mock，不迁移。
 */

import { KNOWLEDGE_BASES, type KnowledgeBaseId, type KnowledgeCard, type ReadingItem } from '@shared/types'
import { db } from '@/db'

const READ_FLAG = 'readingItemsMigrated'
const CARDS_FLAG = 'legacyCardsMigrated'
const STORE_KEY = 'kanshan-v1'

interface LegacyLink {
  id?: string
  title?: string
  summary?: string
  source?: string
  date?: string
}

interface LegacyCard {
  id?: string
  title?: string
  summary?: string
  note?: string
  tag?: string
  date?: string
  source?: string
}

interface LegacyStore {
  links?: LegacyLink[]
  readLinks?: string[]
  cards?: LegacyCard[]
}

function newId(): string {
  return `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

async function migrateReadingItems(raw: LegacyStore | null): Promise<void> {
  const links = Array.isArray(raw?.links) ? raw.links : []
  // 旧 id → 新条目 id：旧 readLinks 只存 id，沿用旧 id 或映射到已存在条目
  const idMap = new Map<string, string>()
  let base = Date.now()
  for (const l of links) {
    const url = typeof l?.source === 'string' ? l.source.trim() : ''
    if (!url || !/^https?:\/\//i.test(url)) continue
    const legacyId = typeof l?.id === 'string' && l.id ? l.id : ''
    const exists = await db.readingItems.where('url').equals(url).first()
    if (exists) {
      if (legacyId) idMap.set(legacyId, exists.id)
      continue
    }
    const at = typeof l.date === 'string' ? Date.parse(l.date) : NaN
    // 优先沿用旧 id，让 readLinks 能直接命中；id 已被占用时再生成新 id
    const id = legacyId && !(await db.readingItems.get(legacyId)) ? legacyId : newId()
    const item: ReadingItem = {
      id,
      url,
      title: String(l.title || url),
      author: '',
      summary: String(l.summary || ''),
      platform: 'web',
      source: 'manual',
      addedAt: Number.isFinite(at) ? at : base--,
      readAt: null
    }
    await db.readingItems.put(item)
    if (legacyId) idMap.set(legacyId, id)
  }

  // 旧「已读链接」只有 id，按映射（或旧 id）找回迁移后的条目
  const readLinks = Array.isArray(raw?.readLinks) ? raw.readLinks : []
  for (const id of readLinks) {
    const itemId = idMap.get(String(id)) ?? String(id)
    const item = await db.readingItems.get(itemId)
    if (item && !item.readAt) await db.readingItems.update(item.id, { readAt: Date.now() })
  }

  await db.kv.put({ key: READ_FLAG, value: true, at: Date.now() })
}

async function migrateCards(raw: LegacyStore | null): Promise<void> {
  const legacyCards = Array.isArray(raw?.cards) ? raw.cards : []
  for (const c of legacyCards) {
    const id = typeof c?.id === 'string' ? c.id : ''
    if (!id || id === 'welcome') continue
    const tag = typeof c.tag === 'string' ? c.tag : ''
    if (tag === '链接收藏' || tag === '资料整理') continue
    // 已存在同 id 的卡片说明是后续数据，保持不动
    if (await db.cards.get(id)) continue

    const url = typeof c.source === 'string' && /^https?:\/\//i.test(c.source) ? c.source : ''
    const parsed = typeof c.date === 'string' ? Date.parse(c.date) : NaN
    const at = Number.isFinite(parsed) ? parsed : Date.now()
    const base = KNOWLEDGE_BASES.find((b) => b.name === tag)
    const card: KnowledgeCard = {
      id,
      title: String(c.title || '未命名知识卡'),
      conclusion: String(c.summary || ''),
      points: [],
      excerpt: '',
      source: {
        author: '',
        platform: /zhihu\.com/i.test(url) ? 'zhihu' : 'web',
        url,
        snapshot: { voteUp: 0, comment: 0, savedAt: at }
      },
      baseId: (base?.id ?? 'inbox') as KnowledgeBaseId,
      tags: [],
      note: String(c.note || ''),
      starred: false,
      confidence: base ? 1 : 0.5,
      originalAlive: Boolean(url),
      createdAt: at,
      updatedAt: at
    }
    await db.cards.put(card)
  }

  await db.kv.put({ key: CARDS_FLAG, value: true, at: Date.now() })
}

export async function migrateLegacyKnowledge(): Promise<void> {
  // 先同步读取旧快照：主界面挂载后会把 localStorage 重写成 IndexedDB 的状态，
  // 若晚于这次重写再读，旧卡片可能已经被空列表覆盖。
  let raw: LegacyStore | null = null
  try {
    raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null') as LegacyStore | null
  } catch {
    raw = null
  }

  const [readDone, cardsDone] = await Promise.all([db.kv.get(READ_FLAG), db.kv.get(CARDS_FLAG)])
  if (readDone && cardsDone) return

  if (!readDone) await migrateReadingItems(raw)
  if (!cardsDone) await migrateCards(raw)
}
