import { beforeEach, describe, expect, it, vi } from 'vitest'

/** 主数据 Store 的记忆副作用：收卡、完成待办都写入事件记忆且不重复 */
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
    async delete(id: string) {
      this.rows.delete(id)
    }
    async toArray() {
      return [...this.rows.values()]
    }
    async bulkPut(items: Row[]) {
      for (const item of items) this.rows.set(String(item.id), item)
    }
    async bulkDelete(ids: string[]) {
      for (const id of ids) this.rows.delete(String(id))
    }
    clear() {
      this.rows.clear()
    }
    where(field: string) {
      return {
        equals: (value: unknown) => {
          const hit = () => [...this.rows.values()].filter((r) => r[field] === value)
          return {
            toArray: async () => hit(),
            first: async () => hit()[0],
            delete: async () => {
              for (const r of hit()) this.rows.delete(String(r.id))
            }
          }
        }
      }
    }
  }
  const kvRows = new Map<string, Row>()
  return {
    cards: new FakeTable(),
    todos: new FakeTable(),
    memories: new FakeTable(),
    kv: {
      async get(key: string) {
        return kvRows.get(key)
      },
      async put(row: Row) {
        kvRows.set(String(row.key), row)
      },
      async delete(key: string) {
        kvRows.delete(key)
      },
      clear() {
        kvRows.clear()
      },
      toArray: async () => [...kvRows.values()]
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import { todayKey } from '@/lib/todo'
import { useApp } from './app'

const card = {
  id: 'c1',
  title: '复利效应',
  conclusion: '时间会放大收益',
  points: ['收益按本金累积', '时间越长差距越大'],
  excerpt: '复利是世界第八大奇迹。',
  source: {
    author: '测试',
    platform: 'zhihu' as const,
    url: 'https://example.com/c1',
    snapshot: { voteUp: 0, comment: 0, savedAt: 1 }
  },
  baseId: 'business' as const,
  tags: ['复利'],
  note: '',
  confidence: 3,
  originalAlive: true,
  createdAt: 1,
  updatedAt: 1
}

const todo = {
  id: 't1',
  title: '整理知识卡',
  day: '2026-12-02',
  done: false,
  doneAt: null,
  remindAt: null,
  remindedAt: null,
  createdAt: 1,
  order: 1,
  source: 'user' as const
}

const wait = async (assert: () => Promise<void>) => {
  await vi.waitFor(assert)
}

beforeEach(() => {
  fake.cards.clear()
  fake.todos.clear()
  fake.memories.clear()
  fake.kv.clear()
  vi.stubGlobal('window', { api: { getConfig: async () => ({}) } })
})

describe('事件记忆', () => {
  it('收下知识卡后写入一条事件记忆', async () => {
    await useApp.getState().addCard(card)

    await wait(async () => {
      const rows = await fake.memories.toArray()
      expect(rows).toHaveLength(1)
      expect(rows[0].kind).toBe('event')
      expect(rows[0].originId).toBe('c1')
      expect(rows[0].content).toContain('复利效应')
    })
  })

  it('重复完成同一条待办只保留一条事件记忆', async () => {
    fake.todos.put({ ...todo, day: todayKey() })
    await useApp.getState().loadTodos()

    await useApp.getState().toggleTodo('t1')
    await useApp.getState().toggleTodo('t1')
    await useApp.getState().toggleTodo('t1')

    await wait(async () => {
      const rows = await fake.memories.toArray()
      expect(rows).toHaveLength(1)
      expect(rows[0].originId).toBe('t1')
      expect(rows[0].content).toContain('整理知识卡')
    })
  })
})
