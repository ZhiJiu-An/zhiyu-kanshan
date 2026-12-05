import { beforeEach, describe, expect, it, vi } from 'vitest'

/** 迁移只用到 readingItems / cards / kv 三张表，这里用最小内存实现代替 Dexie */
const fake = vi.hoisted(() => {
  type Row = Record<string, any>
  class FakeTable {
    rows = new Map<string, Row>()

    async put(row: Row) {
      this.rows.set(String(row.id), row)
    }
    async get(id: string) {
      return this.rows.get(id)
    }
    async update(id: string, patch: Row) {
      const row = this.rows.get(id)
      if (row) this.rows.set(id, { ...row, ...patch })
    }
    async toArray() {
      return [...this.rows.values()]
    }
    clear() {
      this.rows.clear()
    }
    where(field: string) {
      return {
        equals: (value: unknown) => ({
          first: async () => [...this.rows.values()].find((r) => r[field] === value)
        })
      }
    }
  }
  const kvRows = new Map<string, Row>()
  return {
    readingItems: new FakeTable(),
    cards: new FakeTable(),
    kv: {
      async get(key: string) {
        return kvRows.get(key)
      },
      async put(row: Row) {
        kvRows.set(String(row.key), row)
      },
      clear() {
        kvRows.clear()
      }
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import { migrateLegacyKnowledge } from './migrate'

const storage = new Map<string, string>()

beforeEach(() => {
  fake.readingItems.clear()
  fake.cards.clear()
  fake.kv.clear()
  storage.clear()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear()
  })
})

describe('旧 localStorage 迁移', () => {
  it('旧已读链接迁移后仍为已读', async () => {
    storage.set(
      'kanshan-v1',
      JSON.stringify({
        links: [
          {
            id: 'l1',
            title: '旧链接',
            source: 'https://example.com/a',
            date: '2026-01-02T00:00:00.000Z'
          }
        ],
        readLinks: ['l1'],
        cards: []
      })
    )

    await migrateLegacyKnowledge()

    const item = await fake.readingItems.get('l1')
    expect(item?.url).toBe('https://example.com/a')
    expect(item?.readAt).toBeTruthy()
  })

  it('旧 id 已被占用时建立映射，已读标记仍能落到新条目', async () => {
    await fake.readingItems.put({
      id: 'l1',
      url: 'https://example.com/other',
      title: '占位',
      readAt: null
    })
    storage.set(
      'kanshan-v1',
      JSON.stringify({
        links: [{ id: 'l1', title: '旧链接', source: 'https://example.com/b' }],
        readLinks: ['l1'],
        cards: []
      })
    )

    await migrateLegacyKnowledge()

    const rows = await fake.readingItems.toArray()
    const migrated = rows.find((r) => r.url === 'https://example.com/b')
    expect(migrated?.id).not.toBe('l1')
    expect(migrated?.readAt).toBeTruthy()
    expect((await fake.readingItems.get('l1'))?.readAt).toBeNull()
  })
})
