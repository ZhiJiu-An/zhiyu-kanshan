import { describe, expect, it, vi } from 'vitest'

/** 采集层在模块顶层引入真实 db；测试只注入假依赖，这里给一个空实现避免加载 Dexie */
vi.mock('@/db', () => ({ db: {} }))

import { CHECK_ORDER, type HealthItem } from './healthCheck'
import { type HealthDeps, runHealthChecks, SAMPLE_LIMIT } from './healthCollect'

const completeRow = {
  id: '1',
  title: '标题',
  createdAt: 1,
  updatedAt: 1,
  day: '2026-12-02',
  url: 'https://example.com/a',
  kind: 'fact',
  content: '内容',
  source: 'card',
  conversationId: 'c1',
  APIID: 'zhihu_search',
  at: 1,
  action: 'read',
  key: 'cache'
}

function deps(patch: Partial<HealthDeps> = {}): HealthDeps {
  return {
    openDb: async () => {},
    countRows: async () => 1,
    sampleRows: async () => [completeRow],
    readPrefs: () => JSON.stringify({ schemaVersion: 3 }),
    readConfig: async () => ({
      hasSecret: true,
      hasLlmKey: true,
      demoMode: false,
      llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
    }),
    readQuotaCache: async () => [],
    readPetVisible: async () => true,
    ...patch
  }
}

describe('runHealthChecks', () => {
  it('依次回调六项并返回全部通过的报告', async () => {
    const started: string[] = []
    const emitted: HealthItem[] = []
    const report = await runHealthChecks({
      deps: deps(),
      onStart: (id) => started.push(id),
      onItem: (item) => emitted.push(item)
    })

    expect(started).toEqual(CHECK_ORDER)
    expect(emitted).toHaveLength(6)
    expect(report.items).toHaveLength(6)
    expect(report.items.every((i) => i.level === 'pass')).toBe(true)
    expect(report.checkedAt).toBeGreaterThan(0)
  })

  it('单表读取失败时其余检查项照常返回', async () => {
    const report = await runHealthChecks({
      deps: deps({
        countRows: async (table) => {
          if (table === 'todos') throw new Error('ReadError')
          return 1
        }
      })
    })

    expect(report.items).toHaveLength(6)
    const db = report.items.find((i) => i.id === 'indexeddb')
    expect(db?.level).toBe('fail')
    expect(db?.detail).toContain('待办')
    expect(report.items.filter((i) => i.id !== 'indexeddb').every((i) => i.level !== 'fail')).toBe(true)
  })

  it('数据库打不开时只影响本地数据项', async () => {
    const report = await runHealthChecks({
      deps: deps({
        openDb: async () => {
          throw new Error('MissingAPIError')
        }
      })
    })

    expect(report.items).toHaveLength(6)
    expect(report.items.find((i) => i.id === 'indexeddb')?.detail).toContain('MissingAPIError')
    expect(report.items.find((i) => i.id === 'prefs')?.level).toBe('pass')
    expect(report.items.find((i) => i.id === 'llm')?.level).toBe('pass')
  })

  it('配置读取失败时模型与知乎都判失败', async () => {
    const report = await runHealthChecks({
      deps: deps({
        readConfig: async () => {
          throw new Error('IPC 中断')
        }
      })
    })

    expect(report.items.find((i) => i.id === 'llm')?.level).toBe('fail')
    expect(report.items.find((i) => i.id === 'zhihu')?.level).toBe('fail')
  })

  it('桌宠状态读取失败时给出重启建议', async () => {
    const report = await runHealthChecks({
      deps: deps({
        readPetVisible: async () => {
          throw new Error('window gone')
        }
      })
    })

    const pet = report.items.find((i) => i.id === 'pet')
    expect(pet?.level).toBe('fail')
    expect(pet?.fix?.hint).toContain('重启')
  })

  it('抽样上限固定，避免把整库读进内存', async () => {
    const limits: number[] = []
    await runHealthChecks({
      deps: deps({
        sampleRows: async (_table, limit) => {
          limits.push(limit)
          return [completeRow]
        }
      })
    })

    expect(limits).toHaveLength(10)
    expect(limits.every((n) => n === SAMPLE_LIMIT)).toBe(true)
  })
})