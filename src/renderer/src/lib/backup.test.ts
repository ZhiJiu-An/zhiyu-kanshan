import { beforeEach, describe, expect, it, vi } from 'vitest'

/** 内存假库：只实现 backup.ts 用到的 Dexie 子集。
 *  vi.mock 会被提升到文件顶部，所以用 vi.hoisted 一并提升定义。 */
const fake = vi.hoisted(() => {
  type Row = Record<string, any>
  class FakeTable {
    rows = new Map<string, Row>()
    constructor(private key: string) {}
    async toArray(): Promise<Row[]> {
      return [...this.rows.values()]
    }
    async bulkPut(items: Row[]): Promise<void> {
      for (const it of items) this.rows.set(String(it[this.key]), it)
    }
    async clear(): Promise<void> {
      this.rows.clear()
    }
    async delete(k: string): Promise<void> {
      this.rows.delete(k)
    }
    seed(items: Row[]): void {
      for (const it of items) this.rows.set(String(it[this.key]), it)
    }
  }
  return {
    cards: new FakeTable('id'),
    readingItems: new FakeTable('id'),
    visits: new FakeTable('day'),
    todos: new FakeTable('id'),
    conversations: new FakeTable('id'),
    messages: new FakeTable('id'),
    memories: new FakeTable('id'),
    kv: new FakeTable('key'),
    transaction: async (..._args: unknown[]) => {
      const fn = _args[_args.length - 1] as () => Promise<void>
      return fn()
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import type { KnowledgeBaseId } from '@shared/types'
import type { ChatMessage, Conversation, Memory } from '@/db'
import {
  applyBackup,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  type BackupPayload,
  backupFileName,
  clearLocalData,
  collectBackup,
  parseBackup
} from './backup'

/** 构造一份完整 payload：只写关心的表，其余留空 */
const payload = (p: Partial<BackupPayload> = {}): BackupPayload => ({
  cards: [],
  readingItems: [],
  visits: [],
  todos: [],
  conversations: [],
  messages: [],
  memories: [],
  kv: [],
  ...p
})

const card = (id: string, baseId: KnowledgeBaseId = 'tech') => ({
  id,
  title: `卡 ${id}`,
  conclusion: '',
  points: [] as string[],
  excerpt: '',
  source: {
    author: '',
    platform: 'zhihu' as const,
    url: '',
    snapshot: { voteUp: 0, comment: 0, savedAt: 1 }
  },
  baseId,
  tags: [] as string[],
  note: '',
  confidence: 1,
  originalAlive: true,
  createdAt: 1,
  updatedAt: 1
})

const reading = (id: string, url = `https://z.cn/${id}`) => ({
  id,
  url,
  title: id,
  author: '',
  summary: '',
  platform: 'zhihu' as const,
  source: 'manual' as const,
  addedAt: 1,
  readAt: null
})

beforeEach(async () => {
  await Promise.all([
    fake.cards.clear(),
    fake.readingItems.clear(),
    fake.visits.clear(),
    fake.todos.clear(),
    fake.conversations.clear(),
    fake.messages.clear(),
    fake.memories.clear(),
    fake.kv.clear()
  ])
})

describe('collectBackup', () => {
  it('把四张表全部收进备份，并带上 format / version', async () => {
    fake.cards.seed([card('c1'), card('c2')])
    fake.readingItems.seed([reading('r1')])
    fake.visits.seed([{ day: '2026-12-01', at: 1 }])

    const b = await collectBackup({ userName: '枳杦' })

    expect(b.format).toBe(BACKUP_FORMAT)
    expect(b.version).toBe(BACKUP_VERSION)
    expect(b.db.cards).toHaveLength(2)
    expect(b.db.readingItems).toHaveLength(1)
    expect(b.db.visits).toHaveLength(1)
    expect(b.prefs).toEqual({ userName: '枳杦' })
  })

  it('kv 只导出白名单内的键', async () => {
    fake.kv.seed([
      { key: 'petEnergy', value: { earned: 12 }, at: 1 },
      { key: 'knowledgePersona', value: { main: null }, at: 1 },
      { key: 'petPrefs.disliked', value: [], at: 1 },
      { key: 'petCelebratedLevel', value: 3, at: 1 },
      { key: 'personaVoice', value: { source: 'custom', style: '短句', avoid: '', updatedAt: 1 }, at: 1 },
      { key: 'memoryPrefs', value: ['preference'], at: 1 },
      { key: 'hot', value: { items: [] }, at: 1 },
      { key: 'petSeen', value: [], at: 1 },
      { key: 'petRhythm', value: {}, at: 1 }
    ])

    const keys = (await collectBackup({})).db.kv.map((r) => r.key).sort()

    expect(keys).toEqual([
      'knowledgePersona',
      'memoryPrefs',
      'personaVoice',
      'petCelebratedLevel',
      'petEnergy',
      'petPrefs.disliked'
    ])
  })

  it('绝不导出迁移标记，否则目标机器会跳过自己的旧数据迁移', async () => {
    fake.kv.seed([
      { key: 'readingItemsMigrated', value: true, at: 1 },
      { key: 'legacyCardsMigrated', value: true, at: 1 },
      { key: 'petEnergy', value: { earned: 1 }, at: 1 }
    ])

    const keys = (await collectBackup({})).db.kv.map((r) => r.key)

    expect(keys).toEqual(['petEnergy'])
  })
})

describe('parseBackup', () => {
  it('没有 format 字段的旧备份按 v1 处理，只恢复偏好', () => {
    const p = parseBackup({ schemaVersion: 3, cards: [], links: [], userName: '旧' })

    expect(p.legacy).toBe(true)
    expect(p.version).toBe(1)
    expect(p.payload.cards).toEqual([])
    expect(p.prefs).toMatchObject({ userName: '旧' })
  })

  it('v2 备份解析出完整 payload', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 2,
      exportedAt: 123,
      prefs: { userName: 'x' },
      db: {
        cards: [card('c1')],
        readingItems: [reading('r1')],
        visits: [{ day: '2026-12-01', at: 1 }],
        kv: []
      }
    })

    expect(p.legacy).toBe(false)
    expect(p.payload.cards).toHaveLength(1)
    expect(p.payload.readingItems).toHaveLength(1)
    expect(p.payload.visits).toHaveLength(1)
  })

  it('丢弃缺主键的坏行，避免整批写入失败', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 2,
      db: { cards: [card('c1'), { title: '没有 id' }, null], readingItems: [], visits: [], kv: [] }
    })

    expect(p.payload.cards).toHaveLength(1)
  })

  it('即使备份文件里混进迁移标记也会被过滤', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 2,
      db: {
        cards: [],
        readingItems: [],
        visits: [],
        kv: [
          { key: 'legacyCardsMigrated', value: true, at: 1 },
          { key: 'petEnergy', value: { earned: 2 }, at: 1 }
        ]
      }
    })

    expect(p.payload.kv.map((r) => r.key)).toEqual(['petEnergy'])
  })

  it('拒绝无法识别的 JSON 与更高版本', () => {
    expect(() => parseBackup({ hello: 'world' })).toThrow()
    expect(() => parseBackup(null)).toThrow()
    expect(() => parseBackup({ format: BACKUP_FORMAT, version: 99, db: {} })).toThrow(/无法读取/)
  })
})

describe('applyBackup', () => {
  it('合并模式保留目标库里备份没有的记录', async () => {
    fake.cards.seed([card('local')])

    const stats = await applyBackup(
      payload({ cards: [card('fromBackup')] }),
      'merge'
    )

    const ids = (await fake.cards.toArray()).map((c) => c.id).sort()
    expect(ids).toEqual(['fromBackup', 'local'])
    expect(stats.cards).toBe(1)
  })

  it('合并模式按 id 覆盖同一条记录', async () => {
    fake.cards.seed([{ ...card('c1'), note: '旧笔记' }])

    await applyBackup(
      payload({ cards: [{ ...card('c1'), note: '新笔记' }] }),
      'merge'
    )

    const rows = await fake.cards.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0].note).toBe('新笔记')
  })

  it('替换模式清空后只剩备份内容', async () => {
    fake.cards.seed([card('local1'), card('local2')])
    fake.readingItems.seed([reading('r-local')])

    await applyBackup(payload({ cards: [card('only')] }), 'replace')

    expect((await fake.cards.toArray()).map((c) => c.id)).toEqual(['only'])
    expect(await fake.readingItems.toArray()).toEqual([])
  })

  it('替换模式不清除迁移标记，只清白名单内的 kv', async () => {
    fake.kv.seed([
      { key: 'legacyCardsMigrated', value: true, at: 1 },
      { key: 'petEnergy', value: { earned: 9 }, at: 1 },
      { key: 'personaVoice', value: { source: 'custom', style: '旧', avoid: '', updatedAt: 1 }, at: 1 },
      { key: 'hot', value: { items: [1] }, at: 1 }
    ])

    await applyBackup(payload(), 'replace')

    const keys = (await fake.kv.toArray()).map((r) => r.key).sort()
    expect(keys).toContain('legacyCardsMigrated')
    expect(keys).toContain('hot')
    expect(keys).not.toContain('petEnergy')
    expect(keys).not.toContain('personaVoice')
  })

  it('自定义说话风格随备份往返恢复', async () => {
    const voice = { source: 'custom', style: '像朋友聊天', avoid: '别总结', updatedAt: 9 }
    await applyBackup(payload({ kv: [{ key: 'personaVoice', value: voice, at: 9 }] }), 'replace')

    const row = (await fake.kv.toArray()).find((r) => r.key === 'personaVoice')
    expect(row?.value).toEqual(voice)
  })

  it('不含 personaVoice 的旧备份导入不报错，按未设置处理', async () => {
    fake.kv.seed([{ key: 'petEnergy', value: { earned: 2 }, at: 1 }])

    await expect(applyBackup(payload(), 'merge')).resolves.toBeTruthy()

    const keys = (await fake.kv.toArray()).map((r) => r.key)
    expect(keys).toEqual(['petEnergy'])
  })
})

describe('clearLocalData', () => {
  it('清空三张表与白名单 kv，但保留迁移标记', async () => {
    fake.cards.seed([card('c1')])
    fake.readingItems.seed([reading('r1')])
    fake.visits.seed([{ day: '2026-12-01', at: 1 }])
    fake.kv.seed([
      { key: 'petEnergy', value: { earned: 5 }, at: 1 },
      { key: 'readingItemsMigrated', value: true, at: 1 }
    ])

    await clearLocalData()

    expect(await fake.cards.toArray()).toEqual([])
    expect(await fake.readingItems.toArray()).toEqual([])
    expect(await fake.visits.toArray()).toEqual([])
    expect((await fake.kv.toArray()).map((r) => r.key)).toEqual(['readingItemsMigrated'])
  })
})

describe('todos 纳入备份', () => {
  const td = (id: string) => ({
    id,
    day: '2026-12-01',
    title: `待办 ${id}`,
    done: false,
    doneAt: null,
    remindAt: 1796000000000,
    remindedAt: null,
    createdAt: 1796000000000,
    order: 1796000000000,
    source: 'user' as const
  })

  it('导出包含 todos', async () => {
    fake.todos.seed([td('t1'), td('t2')])
    const b = await collectBackup({})
    expect(b.version).toBe(BACKUP_VERSION)
    expect(b.db.todos).toHaveLength(2)
  })

  it('v3 往返保留完成状态与提醒时间', async () => {
    const done = { ...td('t1'), done: true, doneAt: 1796000111000 }
    const parsed = parseBackup({
      format: BACKUP_FORMAT,
      version: 3,
      db: { cards: [], readingItems: [], visits: [], todos: [done], kv: [] }
    })
    await applyBackup(parsed.payload, 'merge')
    const rows = await fake.todos.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0].done).toBe(true)
    expect(rows[0].doneAt).toBe(1796000111000)
    expect(rows[0].remindAt).toBe(1796000000000)
  })

  it('不含 todos 的 v2 旧备份解析为空数组且不报错', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 2,
      db: { cards: [card('c1')], readingItems: [], visits: [], kv: [] }
    })
    expect(p.payload.todos).toEqual([])
    expect(p.payload.cards).toHaveLength(1)
  })

  it('替换模式清空原有 todos', async () => {
    fake.todos.seed([td('local')])
    await applyBackup(
      payload({ todos: [td('fromBackup')] }),
      'replace'
    )
    expect((await fake.todos.toArray()).map((t) => t.id)).toEqual(['fromBackup'])
  })

  it('clearLocalData 清空 todos', async () => {
    fake.todos.seed([td('t1')])
    await clearLocalData()
    expect(await fake.todos.toArray()).toEqual([])
  })
})

describe('会话与消息纳入备份', () => {
  const conv = (id: string): Conversation => ({
    id,
    title: `会话 ${id}`,
    model: 'deepseek-chat',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 2
  })
  const msg = (id: string, conversationId: string, status: ChatMessage['status'] = 'done'): ChatMessage => ({
    id,
    conversationId,
    role: 'assistant',
    content: `内容 ${id}`,
    createdAt: 1,
    status
  })

  it('导出包含会话与消息', async () => {
    fake.conversations.seed([conv('c1')])
    fake.messages.seed([msg('m1', 'c1'), msg('m2', 'c1')])
    const b = await collectBackup({})
    expect(b.db.conversations).toHaveLength(1)
    expect(b.db.messages).toHaveLength(2)
  })

  it('v4 往返保留已中断状态', async () => {
    const parsed = parseBackup({
      format: BACKUP_FORMAT,
      version: 4,
      db: {
        cards: [],
        readingItems: [],
        visits: [],
        todos: [],
        conversations: [conv('c1')],
        messages: [msg('m1', 'c1', 'stopped')],
        kv: []
      }
    })
    await applyBackup(parsed.payload, 'merge')
    const rows = await fake.messages.toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0].status).toBe('stopped')
  })

  it('v3 旧备份没有对话字段时解析为空数组且不报错', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 3,
      db: { cards: [card('c1')], readingItems: [], visits: [], todos: [], kv: [] }
    })
    expect(p.payload.conversations).toEqual([])
    expect(p.payload.messages).toEqual([])
    expect(p.payload.cards).toHaveLength(1)
  })

  it('替换模式清空原有会话与消息', async () => {
    fake.conversations.seed([conv('local')])
    fake.messages.seed([msg('m-local', 'local')])
    await applyBackup(
      payload({ conversations: [conv('fromBackup')], messages: [msg('m1', 'fromBackup')] }),
      'replace'
    )
    expect((await fake.conversations.toArray()).map((c) => c.id)).toEqual(['fromBackup'])
    expect((await fake.messages.toArray()).map((m) => m.id)).toEqual(['m1'])
  })

  it('clearLocalData 清空会话与消息', async () => {
    fake.conversations.seed([conv('c1')])
    fake.messages.seed([msg('m1', 'c1')])
    await clearLocalData()
    expect(await fake.conversations.toArray()).toEqual([])
    expect(await fake.messages.toArray()).toEqual([])
  })
})

describe('聊天增强字段随备份往返', () => {
  const conv = (id: string): Conversation => ({
    id,
    title: `会话 ${id}`,
    model: 'deepseek-chat',
    createdAt: 1,
    updatedAt: 2,
    messageCount: 2,
    cardIds: ['c1', 'c2'],
    webSearch: true
  })
  const msg = (id: string, conversationId: string): ChatMessage => ({
    id,
    conversationId,
    role: 'assistant',
    content: `内容 ${id}`,
    createdAt: 1,
    status: 'done',
    references: [
      { kind: 'card', id: 'c1', title: '注意力机制' },
      { kind: 'web', title: '全网资料', url: 'https://z.cn/a', site: '知乎' }
    ],
    augmentNote: '这次没搜到全网资料（搜索超时）'
  })

  it('导出后再解析，引用选择与消息参考都保留', async () => {
    fake.conversations.seed([conv('c1')])
    fake.messages.seed([msg('m1', 'c1')])

    const exported = await collectBackup({})
    const parsed = parseBackup(JSON.parse(JSON.stringify(exported)))

    expect(parsed.payload.conversations[0].cardIds).toEqual(['c1', 'c2'])
    expect(parsed.payload.conversations[0].webSearch).toBe(true)
    expect(parsed.payload.messages[0].references).toHaveLength(2)
    expect(parsed.payload.messages[0].augmentNote).toBe('这次没搜到全网资料（搜索超时）')
  })

  it('缺少增强字段的旧备份按未设置处理，导入不报错', async () => {
    const parsed = parseBackup({
      format: BACKUP_FORMAT,
      version: 4,
      db: {
        cards: [],
        readingItems: [],
        visits: [],
        todos: [],
        conversations: [
          { id: 'c1', title: '旧会话', model: 'm', createdAt: 1, updatedAt: 2, messageCount: 1 }
        ],
        messages: [
          { id: 'm1', conversationId: 'c1', role: 'assistant', content: '旧内容', createdAt: 1, status: 'done' }
        ],
        kv: []
      }
    })

    await expect(applyBackup(parsed.payload, 'merge')).resolves.toBeTruthy()

    const [row] = await fake.conversations.toArray()
    expect(row.cardIds).toBeUndefined()
    expect(row.webSearch).toBeUndefined()
    const [m] = await fake.messages.toArray()
    expect(m.references).toBeUndefined()
    expect(m.augmentNote).toBeUndefined()
  })
})

describe('长期记忆纳入备份', () => {
  const mem = (id: string, over: Partial<Memory> = {}): Memory => ({
    id,
    kind: 'preference',
    content: `记忆 ${id}`,
    source: 'chat',
    keywords: ['咖啡'],
    createdAt: 1,
    updatedAt: 1,
    lastUsedAt: 1,
    ...over
  })

  it('v5 导出后再解析，记忆完整保留', async () => {
    fake.memories.seed([
      mem('m1'),
      mem('m2', { kind: 'identity', source: 'petName' }),
      mem('m3', { kind: 'summary', originId: 'c1' })
    ])

    const exported = await collectBackup({})
    expect(exported.version).toBe(5)
    const parsed = parseBackup(JSON.parse(JSON.stringify(exported)))

    expect(parsed.payload.memories).toHaveLength(3)
    expect(parsed.payload.memories[1].kind).toBe('identity')
    expect(parsed.payload.memories[2]).toMatchObject({ kind: 'summary', originId: 'c1' })
  })

  it('v4 旧备份没有 memories 字段时解析为空数组且不报错', () => {
    const p = parseBackup({
      format: BACKUP_FORMAT,
      version: 4,
      db: { cards: [card('c1')], readingItems: [], visits: [], todos: [], conversations: [], messages: [], kv: [] }
    })
    expect(p.payload.memories).toEqual([])
    expect(p.payload.cards).toHaveLength(1)
  })

  it('替换模式清空原有记忆后写入备份内容', async () => {
    fake.memories.seed([mem('local')])
    const stats = await applyBackup(payload({ memories: [mem('fromBackup')] }), 'replace')

    expect(stats.memories).toBe(1)
    expect((await fake.memories.toArray()).map((m) => m.id)).toEqual(['fromBackup'])
  })

  it('clearLocalData 清空记忆', async () => {
    fake.memories.seed([mem('m1')])
    await clearLocalData()
    expect(await fake.memories.toArray()).toEqual([])
  })
})

describe('backupFileName', () => {
  it('带零填充的日期', () => {
    expect(backupFileName(new Date(2026, 0, 5))).toBe('kanshan-backup-20260105.json')
    expect(backupFileName(new Date(2026, 11, 1))).toBe('kanshan-backup-20261201.json')
  })
})
