import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  type Row = Record<string, any>
  class FakeTable {
    rows = new Map<string, Row>()

    async put(row: Row) {
      this.rows.set(String(row.id), { ...row })
    }
    async get(id: string) {
      return this.rows.get(id)
    }
    async delete(id: string) {
      this.rows.delete(id)
    }
    async bulkDelete(ids: string[]) {
      for (const id of ids) this.rows.delete(id)
    }
    async toArray() {
      return [...this.rows.values()]
    }
    where(field: string) {
      return {
        equals: (value: unknown) => {
          const hit = () => [...this.rows.values()].filter((row) => row[field] === value)
          return {
            first: async () => hit()[0],
            toArray: async () => hit()
          }
        }
      }
    }
    clear() {
      this.rows.clear()
    }
  }
  const kv = new Map<string, Row>()
  return {
    memories: new FakeTable(),
    kv: {
      async get(key: string) {
        return kv.get(key)
      },
      async put(row: Row) {
        kv.set(String(row.key), row)
      },
      clear() {
        kv.clear()
      }
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import type { Memory } from '@/db'
import {
  addConfirmedMemory,
  addEventMemory,
  buildMemoryBlock,
  deleteMemory,
  extractMemoryOffer,
  INJECT_LIMIT,
  isIdentityOffer,
  keywordsOf,
  MEMORY_PREFS_KEY,
  rankMemories,
  readMemoryPrefs,
  saveSummaryMemory,
  trimMemories,
  upsertIdentityMemory,
  writeMemoryPrefs
} from './memories'

const DAY = 86_400_000

const memory = (over: Partial<Memory> = {}): Memory => ({
  id: over.id ?? crypto.randomUUID(),
  kind: 'fact',
  content: '默认内容',
  source: 'chat',
  keywords: [],
  createdAt: 0,
  updatedAt: 0,
  lastUsedAt: 0,
  ...over
})

beforeEach(() => {
  fake.memories.clear()
  fake.kv.clear()
})

describe('keywordsOf', () => {
  it('中文取 2-gram 并过滤停用词', () => {
    const keys = keywordsOf('我喜欢喝咖啡')
    expect(keys).toContain('咖啡')
    expect(keys).toContain('喜欢')
    expect(keys).not.toContain('什么')
  })

  it('英文按整词小写提取', () => {
    expect(keywordsOf('用 React 写代码')).toContain('react')
  })
})

describe('rankMemories', () => {
  const now = 100 * DAY

  it('身份记忆始终入选', () => {
    const identity = memory({ kind: 'identity', source: 'userName', content: '阿哲', keywords: ['阿哲'] })
    const other = memory({ content: '喜欢咖啡', keywords: ['咖啡'] })
    const picked = rankMemories([identity, other], '今天天气', [], now)
    expect(picked.map((m) => m.id)).toEqual([identity.id])
  })

  it('关键词命中的记忆排在前面', () => {
    const hit = memory({ id: 'hit', content: '喜欢咖啡', keywords: ['咖啡'], updatedAt: now })
    const miss = memory({ id: 'miss', content: '住在杭州', keywords: ['杭州'], updatedAt: now })
    const picked = rankMemories([hit, miss], '我想喝咖啡', [], now)
    expect(picked.map((m) => m.id)).toEqual(['hit'])
  })

  it('关闭的类型不参与，身份仍保留', () => {
    const identity = memory({ id: 'id', kind: 'identity', source: 'petName', content: '看山', keywords: [] })
    const pref = memory({ id: 'pref', kind: 'preference', content: '喜欢咖啡', keywords: ['咖啡'] })
    const picked = rankMemories([identity, pref], '咖啡', ['preference'], now)
    expect(picked.map((m) => m.id)).toEqual(['id'])
  })

  it('最多返回 8 条', () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      memory({ id: `m${i}`, content: '咖啡', keywords: ['咖啡'], updatedAt: now - i * DAY })
    )
    expect(rankMemories(rows, '咖啡', [], now)).toHaveLength(INJECT_LIMIT)
  })
})

describe('buildMemoryBlock', () => {
  it('空列表返回 null', () => {
    expect(buildMemoryBlock([])).toBeNull()
  })

  it('身份按来源标注，普通记忆按类型标注', () => {
    const block = buildMemoryBlock([
      memory({ kind: 'identity', source: 'petName', content: '看山' }),
      memory({ kind: 'preference', content: '先看结论' })
    ])
    expect(block).toContain('桌宠名字：看山')
    expect(block).toContain('偏好：先看结论')
  })

  it('超长内容截断并加省略号', () => {
    const block = buildMemoryBlock([memory({ content: '啊'.repeat(200) })])
    expect(block).toContain('…')
    expect((block ?? '').length).toBeLessThan(400)
  })
})

describe('extractMemoryOffer', () => {
  it('剥离末尾提议行并返回提议', () => {
    const { text, offer } = extractMemoryOffer('先看结论。\n\n[[记忆:偏好]] 先看结论再看推导')
    expect(text).toBe('先看结论。')
    expect(offer).toEqual({ kind: 'preference', content: '先看结论再看推导' })
  })

  it('非末尾行不识别，正文保持原样', () => {
    const raw = '[[记忆:事实]] 住在杭州\n\n后面还有回答'
    const { text, offer } = extractMemoryOffer(raw)
    expect(offer).toBeNull()
    expect(text).toBe(raw)
  })

  it('格式不完整时按普通文本处理', () => {
    const { text, offer } = extractMemoryOffer('可以记住这一点')
    expect(offer).toBeNull()
    expect(text).toBe('可以记住这一点')
  })

  it('只识别人物偏好与事实两类', () => {
    const { offer } = extractMemoryOffer('[[记忆:身份]] 我是看山')
    expect(offer).toBeNull()
  })
})

describe('isIdentityOffer', () => {
  const identity = { petName: '看山', userName: '阿哲' }

  it('称呼与名字类提议不生成卡片', () => {
    expect(isIdentityOffer('用户称呼：阿哲', identity)).toBe(true)
    expect(isIdentityOffer('名字叫阿哲', identity)).toBe(true)
    expect(isIdentityOffer('桌宠的名字是看山', identity)).toBe(true)
    expect(isIdentityOffer('阿哲', identity)).toBe(true)
  })

  it('真正的偏好与事实不受影响', () => {
    expect(isIdentityOffer('用户喜欢喝咖啡', identity)).toBe(false)
    expect(isIdentityOffer('用户在杭州工作', identity)).toBe(false)
  })
})

describe('身份与事件记忆', () => {
  it('身份记忆改名后就地更新，不新增', async () => {
    await upsertIdentityMemory('petName', '看山')
    await upsertIdentityMemory('petName', '小山')
    const rows = await fake.memories.where('source').equals('petName').toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0].content).toBe('小山')
  })

  it('改名后其他记忆里的旧称呼一起更新', async () => {
    await upsertIdentityMemory('userName', '阿哲')
    await fake.memories.put(
      memory({
        id: 'p',
        kind: 'preference',
        source: 'chat',
        content: '阿哲喜欢咖啡',
        keywords: keywordsOf('阿哲喜欢咖啡')
      })
    )
    await upsertIdentityMemory('userName', '小哲')
    const row = await fake.memories.get('p')
    expect(row?.content).toBe('小哲喜欢咖啡')
    expect(row?.keywords).toContain('小哲')
  })

  it('身份值为空时删除对应记忆', async () => {
    await upsertIdentityMemory('userName', '阿哲')
    await upsertIdentityMemory('userName', '  ')
    expect(await fake.memories.where('source').equals('userName').toArray()).toHaveLength(0)
  })

  it('同一来源重复写入事件只保留一条', async () => {
    await addEventMemory('card', 'card-1', '保存了《注意力机制》')
    await addEventMemory('card', 'card-1', '保存了《注意力机制》')
    const rows = await fake.memories.where('originId').equals('card-1').toArray()
    expect(rows).toHaveLength(1)
  })
})

describe('淘汰与开关', () => {
  it('某类超过 200 条时删最久未用，身份不受影响', async () => {
    for (let i = 0; i < 201; i++) {
      await fake.memories.put(memory({ id: `f${i}`, kind: 'fact', lastUsedAt: i }))
    }
    await fake.memories.put(memory({ id: 'id', kind: 'identity', source: 'petName', lastUsedAt: 0 }))
    const removed = await trimMemories('fact')
    expect(removed).toBe(1)
    expect(await fake.memories.get('f0')).toBeUndefined()
    expect(await fake.memories.get('id')).toBeDefined()
  })

  it('读写分类开关', async () => {
    await writeMemoryPrefs(['preference'])
    expect(await readMemoryPrefs()).toEqual(['preference'])
    expect(fake.kv.get(MEMORY_PREFS_KEY)).toBeDefined()
  })
})

describe('deleteMemory', () => {
  it('删除指定记忆', async () => {
    await fake.memories.put(memory({ id: 'a' }))
    await deleteMemory('a')
    expect(await fake.memories.get('a')).toBeUndefined()
  })

  it('删除偏好时一并清掉同内容的重复记录', async () => {
    await fake.memories.put(memory({ id: 'a', kind: 'preference', source: 'chat', content: '喜欢咖啡' }))
    await fake.memories.put(memory({ id: 'b', kind: 'preference', source: 'chat', content: '喜欢咖啡' }))
    await fake.memories.put(memory({ id: 'c', kind: 'preference', source: 'chat', content: '先看结论' }))
    await deleteMemory('a')
    expect(await fake.memories.get('a')).toBeUndefined()
    expect(await fake.memories.get('b')).toBeUndefined()
    expect(await fake.memories.get('c')).toBeDefined()
  })
})

describe('会话摘要', () => {
  const now = 100 * DAY

  it('同一会话重复生成只保留一条并更新内容', async () => {
    await saveSummaryMemory('c1', '用户聊了产品复盘。')
    await saveSummaryMemory('c1', '用户聊了产品复盘和增长实验。')

    const rows = await fake.memories.where('originId').equals('c1').toArray()
    expect(rows).toHaveLength(1)
    expect(rows[0].kind).toBe('summary')
    expect(rows[0].source).toBe('chat')
    expect(rows[0].content).toBe('用户聊了产品复盘和增长实验。')
  })

  it('空内容不写入', async () => {
    await saveSummaryMemory('c1', '   ')
    expect(await fake.memories.toArray()).toHaveLength(0)
  })

  it('关闭摘要后不参与注入，身份仍保留', () => {
    const summary = memory({ id: 's', kind: 'summary', content: '聊过增长实验', keywords: ['增长'] })
    const identity = memory({ id: 'i', kind: 'identity', source: 'petName', content: '看山' })

    const picked = rankMemories([identity, summary], '增长', ['summary'], now)
    expect(picked.map((m) => m.id)).toEqual(['i'])
  })

  it('摘要超过 200 条时按最久未用淘汰', async () => {
    for (let i = 0; i < 201; i++) {
      await fake.memories.put(memory({ id: `s${i}`, kind: 'summary', lastUsedAt: i }))
    }

    expect(await trimMemories('summary')).toBe(1)
    expect(await fake.memories.get('s0')).toBeUndefined()
  })
})

describe('addConfirmedMemory', () => {
  it('同类型同内容确认两次只保留一条', async () => {
    await addConfirmedMemory('preference', '先看结论')
    await addConfirmedMemory('preference', '先看结论')
    expect(await fake.memories.where('kind').equals('preference').toArray()).toHaveLength(1)
  })
})
