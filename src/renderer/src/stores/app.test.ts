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
    orderBy(field: string) {
      const sorted = () =>
        [...this.rows.values()].sort((a, b) => Number(a[field] ?? 0) - Number(b[field] ?? 0))
      return {
        toArray: async () => sorted(),
        reverse: () => ({ toArray: async () => sorted().reverse() })
      }
    }
  }
  const kvRows = new Map<string, Row>()
  return {
    cards: new FakeTable(),
    todos: new FakeTable(),
    memories: new FakeTable(),
    readingItems: new FakeTable(),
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
    },
    /** 测试里不需要真正的 Dexie 事务语义，直接执行回调 */
    async transaction(_mode: string, ...rest: unknown[]) {
      const fn = rest[rest.length - 1]
      return typeof fn === 'function' ? await (fn as () => Promise<unknown>)() : undefined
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
  fake.readingItems.clear()
  fake.kv.clear()
  useApp.setState({ cards: [], readingItems: [] })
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

describe('收藏文章分类', () => {
  const stubClassify = (fn: () => Promise<any>) =>
    vi.stubGlobal('window', { api: { getConfig: async () => ({}), classify: fn } })

  it('收藏后自动归类并写入条目', async () => {
    stubClassify(async () => ({ baseId: 'tech', confidence: 0.9, tags: [] }))

    const ok = await useApp
      .getState()
      .addReadingItem({ url: 'https://example.com/r1', title: 'React 入门', source: 'manual' })

    expect(ok).toBe(true)
    await wait(async () => {
      expect(useApp.getState().readingItems[0]?.baseId).toBe('tech')
      const rows = await fake.readingItems.toArray()
      expect(rows[0]?.baseId).toBe('tech')
    })
  })

  it('没把握时归入收件箱', async () => {
    stubClassify(async () => ({ baseId: 'tech', confidence: 0.2, tags: [] }))

    await useApp
      .getState()
      .addReadingItem({ url: 'https://example.com/r2', title: '一条模糊内容', source: 'manual' })

    await wait(async () => {
      expect(useApp.getState().readingItems[0]?.baseId).toBe('inbox')
    })
  })

  it('归类失败不阻塞保存，且保留未分类以便重试', async () => {
    stubClassify(async () => {
      throw new Error('classify failed')
    })

    const ok = await useApp
      .getState()
      .addReadingItem({ url: 'https://example.com/r3', title: '网络失败', source: 'manual' })

    expect(ok).toBe(true)
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(useApp.getState().readingItems[0]?.baseId).toBeUndefined()
    const rows = await fake.readingItems.toArray()
    expect(rows[0]?.baseId).toBeUndefined()
  })

  it('历史收藏只补归类一次', async () => {
    await fake.readingItems.put({
      id: 'r-old',
      url: 'https://example.com/old',
      title: '旧收藏',
      author: '',
      summary: '',
      platform: 'zhihu',
      source: 'manual',
      addedAt: 1,
      readAt: null
    })
    let calls = 0
    stubClassify(async () => {
      calls += 1
      return { baseId: 'life', confidence: 0.8, tags: [] }
    })

    await useApp.getState().loadReadingItems()
    await wait(async () => {
      expect(useApp.getState().readingItems[0]?.baseId).toBe('life')
    })

    await useApp.getState().loadReadingItems()
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(calls).toBe(1)
  })
})

describe('知识卡写入与删除', () => {
  it('能量副作用失败不影响知识卡保存', async () => {
    vi.stubGlobal('window', {
      api: {
        getConfig: async () => {
          throw new Error('config failed')
        }
      }
    })

    await useApp.getState().addCard({ ...card, id: 'c-energy' })

    expect(useApp.getState().cards.some((c) => c.id === 'c-energy')).toBe(true)
    expect(await fake.cards.get('c-energy')).toBeTruthy()
  })

  it('删除知识卡后清空收藏文章的 cardId 引用', async () => {
    const reading = {
      id: 'r1',
      url: 'https://example.com/r1',
      title: '已生成卡片',
      author: '',
      summary: '',
      platform: 'web' as const,
      source: 'manual' as const,
      addedAt: 1,
      readAt: null,
      cardId: 'c1'
    }
    await fake.cards.put(card)
    await fake.readingItems.put(reading)
    useApp.setState({ cards: [card], readingItems: [reading] })

    await useApp.getState().deleteCard('c1')

    expect(useApp.getState().cards).toHaveLength(0)
    expect(useApp.getState().readingItems[0]?.cardId).toBeUndefined()
    expect((await fake.readingItems.get('r1'))?.cardId).toBeUndefined()
  })
})
