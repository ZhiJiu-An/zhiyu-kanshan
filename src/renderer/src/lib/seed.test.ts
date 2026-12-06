import { beforeEach, describe, expect, it, vi } from 'vitest'

/** 内存假库：只实现 seed / backup 用到的 Dexie 子集。 */
const fake = vi.hoisted(() => {
  type Row = Record<string, any>
  class FakeTable {
    rows = new Map<string, Row>()
    constructor(private key: string) {}
    async get(k: string): Promise<Row | undefined> {
      return this.rows.get(k)
    }
    async put(row: Row): Promise<void> {
      this.rows.set(String(row[this.key]), row)
    }
    async count(): Promise<number> {
      return this.rows.size
    }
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
import { applySeedBackup, SEED_APPLIED_KV_KEY } from './seed'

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

const reading = (id: string) => ({
  id,
  url: `https://z.cn/${id}`,
  title: id,
  author: '',
  summary: '',
  platform: 'zhihu' as const,
  source: 'manual' as const,
  addedAt: 1,
  readAt: null
})

/** 模拟 test 包里的种子备份文件 */
const seedFile = (over: { cards?: unknown[]; readingItems?: unknown[] } = {}) => ({
  format: 'kanshan-backup',
  version: 5,
  exportedAt: 1,
  prefs: { userName: '种子用户' },
  db: {
    cards: [card('seed-card')],
    readingItems: [reading('seed-read')],
    visits: [],
    todos: [],
    conversations: [],
    messages: [],
    memories: [],
    kv: [],
    ...over
  }
})

const readSeedBackup = vi.fn<() => Promise<unknown>>()

beforeEach(async () => {
  readSeedBackup.mockReset()
  vi.stubGlobal('window', { api: { readSeedBackup } })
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

describe('applySeedBackup', () => {
  it('首次启动导入种子并返回 prefs，写入已导入标记', async () => {
    readSeedBackup.mockResolvedValue(seedFile())

    const prefs = await applySeedBackup()

    expect(prefs).toEqual({ userName: '种子用户' })
    expect((await fake.cards.toArray()).map((c) => c.id)).toEqual(['seed-card'])
    expect((await fake.readingItems.toArray()).map((r) => r.id)).toEqual(['seed-read'])
    expect(await fake.kv.get(SEED_APPLIED_KV_KEY)).toBeTruthy()
  })

  it('重复调用不再导入，清空数据后也不会重新灌入', async () => {
    readSeedBackup.mockResolvedValue(seedFile())
    await applySeedBackup()

    // 模拟用户在导入后清空知识卡与收藏
    await fake.cards.clear()
    await fake.readingItems.clear()

    const second = await applySeedBackup()

    expect(second).toBeNull()
    expect(await fake.cards.count()).toBe(0)
    expect(await fake.readingItems.count()).toBe(0)
  })

  it('本地已有数据时跳过导入，只补标记', async () => {
    fake.cards.seed([card('local')])
    readSeedBackup.mockResolvedValue(seedFile())

    const prefs = await applySeedBackup()

    expect(prefs).toBeNull()
    expect((await fake.cards.toArray()).map((c) => c.id)).toEqual(['local'])
    expect(await fake.readingItems.count()).toBe(0)
    expect(await fake.kv.get(SEED_APPLIED_KV_KEY)).toBeTruthy()
  })

  it('没有种子文件（正式包 / 开发环境）时不做任何事', async () => {
    readSeedBackup.mockResolvedValue(null)

    const prefs = await applySeedBackup()

    expect(prefs).toBeNull()
    expect(await fake.cards.count()).toBe(0)
    expect(await fake.kv.get(SEED_APPLIED_KV_KEY)).toBeUndefined()
  })

  it('种子文件无法解析时静默跳过，不阻塞启动', async () => {
    readSeedBackup.mockResolvedValue({ hello: 'world' })

    const prefs = await applySeedBackup()

    expect(prefs).toBeNull()
    expect(await fake.kv.get(SEED_APPLIED_KV_KEY)).toBeUndefined()
  })
})
