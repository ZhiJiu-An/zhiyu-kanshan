import { describe, expect, it } from 'vitest'
import {
  evaluateHealth,
  evaluateIndexedDb,
  evaluateLlm,
  evaluatePrefs,
  evaluateUsage,
  type HealthSnapshot,
  summarize,
  TABLES,
  type TableSnapshot
} from './healthCheck'

/** 全部正常的表快照：每张表都有记录，字段完整 */
function healthyTables(): TableSnapshot[] {
  return TABLES.map((name) => ({
    name,
    count: name === 'cards' ? 6 : 2,
    sampled: 2,
    badRows: 0
  }))
}

function snapshot(patch: Partial<HealthSnapshot> = {}): HealthSnapshot {
  return {
    tables: healthyTables(),
    prefsRaw: JSON.stringify({ schemaVersion: 3, name: '看山' }),
    config: {
      hasSecret: true,
      hasLlmKey: true,
      demoMode: false,
      llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
    },
    quotaCached: [{ APIID: 'zhihu_search', remaining: 2, total: 2 }],
    petVisible: true,
    ...patch
  }
}

describe('evaluateHealth', () => {
  it('数据、偏好与配置都正常时全部通过', () => {
    const items = evaluateHealth(snapshot())
    expect(items).toHaveLength(6)
    expect(items.every((i) => i.level === 'pass')).toBe(true)
    expect(items.find((i) => i.id === 'indexeddb')?.detail).toContain('10 张表')
  })

  it('失败项排在提醒与通过之前', () => {
    const items = evaluateHealth(snapshot({ dbError: 'MissingAPIError', petVisible: false }))
    expect(items[0].id).toBe('indexeddb')
    expect(items[0].level).toBe('fail')
    const levels = items.map((i) => i.level)
    expect(levels).toEqual([...levels].sort((a, b) => ({ fail: 0, warn: 1, pass: 2 })[a] - ({ fail: 0, warn: 1, pass: 2 })[b]))
  })

  it('汇总数量与列表一致', () => {
    const items = evaluateHealth(snapshot({ prefsRaw: null, petVisible: false }))
    const counts = summarize(items)
    expect(counts.warn).toBe(2)
    expect(counts.pass).toBe(4)
    expect(counts.fail).toBe(0)
  })
})

describe('本地数据库', () => {
  it('数据库打不开时判定失败并给出备份入口', () => {
    const item = evaluateIndexedDb(TABLES.map((name) => ({ name, count: 0, sampled: 0, badRows: 0 })), 'MissingAPIError')
    expect(item.level).toBe('fail')
    expect(item.fix?.action).toBe('backup')
  })

  it('单表读取失败时点出表名', () => {
    const tables = healthyTables()
    tables[3].error = 'ReadError'
    const item = evaluateIndexedDb(tables)
    expect(item.level).toBe('fail')
    expect(item.detail).toContain('待办')
  })

  it('字段不完整的抽样记为提醒', () => {
    const tables = healthyTables()
    tables[1].badRows = 3
    const item = evaluateIndexedDb(tables)
    expect(item.level).toBe('warn')
    expect(item.detail).toContain('收藏 3 条')
  })
})

describe('本地偏好', () => {
  it('没有偏好时提醒使用默认设置', () => {
    const item = evaluatePrefs(null)
    expect(item.level).toBe('warn')
    expect(item.fix?.action).toBe('settings:personal')
  })

  it('偏好损坏时失败并建议先备份', () => {
    const item = evaluatePrefs('{not json')
    expect(item.level).toBe('fail')
    expect(item.fix?.action).toBe('backup')
    expect(item.detail).toContain('损坏')
  })

  it('偏好版本落后时提醒下次迁移', () => {
    const item = evaluatePrefs(JSON.stringify({ schemaVersion: 1 }))
    expect(item.level).toBe('warn')
    expect(item.detail).toContain('v1')
  })

  it('版本一致时通过', () => {
    expect(evaluatePrefs(JSON.stringify({ schemaVersion: 3 })).level).toBe('pass')
  })
})

describe('模型配置', () => {
  it('未配置模型时提醒去模型配置', () => {
    const item = evaluateLlm({
      hasSecret: false,
      hasLlmKey: false,
      demoMode: false,
      llm: {}
    })
    expect(item.level).toBe('warn')
    expect(item.fix?.action).toBe('settings:model')
  })

  it('地址不是 http/https 时失败', () => {
    const item = evaluateLlm({
      hasSecret: false,
      hasLlmKey: true,
      demoMode: false,
      llm: { provider: 'custom', baseUrl: 'api.deepseek.com/v1', model: 'deepseek-chat' }
    })
    expect(item.level).toBe('fail')
    expect(item.detail).toContain('http')
  })

  it('缺少 Key 时提醒，本地 Ollama 除外', () => {
    const cloud = evaluateLlm({
      hasSecret: false,
      hasLlmKey: false,
      demoMode: false,
      llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
    })
    expect(cloud.level).toBe('warn')

    const local = evaluateLlm({
      hasSecret: false,
      hasLlmKey: false,
      demoMode: false,
      llm: { provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' }
    })
    expect(local.level).toBe('pass')
  })

  it('读取配置失败时判定失败', () => {
    expect(evaluateLlm(null, 'IPC 中断').level).toBe('fail')
  })
})

describe('知乎账号', () => {
  it('缺少 Access Secret 时提醒', () => {
    const item = evaluateHealth(
      snapshot({
        config: {
          hasSecret: false,
          hasLlmKey: true,
          demoMode: false,
          llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }
        }
      })
    ).find((i) => i.id === 'zhihu')
    expect(item?.level).toBe('warn')
    expect(item?.fix?.action).toBe('settings:zhihu')
  })

  it('今日额度为 0 时提醒', () => {
    const item = evaluateHealth(snapshot({ quotaCached: [{ APIID: 'zhihu_search', remaining: 0, total: 2 }] })).find(
      (i) => i.id === 'zhihu'
    )
    expect(item?.level).toBe('warn')
    expect(item?.detail).toContain('用完')
  })

  it('没有本地额度记录时仍然通过', () => {
    const item = evaluateHealth(snapshot({ quotaCached: [] })).find((i) => i.id === 'zhihu')
    expect(item?.level).toBe('pass')
    expect(item?.detail).toContain('暂无今日额度')
  })
})

describe('使用记录', () => {
  it('字段不完整时给出具体类型', () => {
    const tables = healthyTables()
    tables[1].badRows = 2
    tables[3].badRows = 1
    const item = evaluateUsage(tables)
    expect(item.level).toBe('warn')
    expect(item.detail).toContain('收藏 2 条')
    expect(item.detail).toContain('待办 1 条')
  })

  it('记录正常时通过并显示四类数量', () => {
    const item = evaluateUsage(healthyTables())
    expect(item.level).toBe('pass')
    expect(item.detail).toContain('知识卡 6 张')
  })
})

describe('桌宠状态', () => {
  it('读取失败时失败并建议重启', () => {
    const item = evaluateHealth(snapshot({ petVisible: null, petError: 'boom' })).find((i) => i.id === 'pet')
    expect(item?.level).toBe('fail')
    expect(item?.fix?.hint).toContain('重启')
  })

  it('浮宠被隐藏时只有文字建议', () => {
    const item = evaluateHealth(snapshot({ petVisible: false })).find((i) => i.id === 'pet')
    expect(item?.level).toBe('warn')
    expect(item?.fix?.action).toBeUndefined()
    expect(item?.fix?.hint).toContain('唤出看山')
  })
})