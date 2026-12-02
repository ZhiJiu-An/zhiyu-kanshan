/**
 * 项目检查的数据采集。
 *
 * 只读取、不写入：数据库用 count() 与限量抽样，偏好读 localStorage 原文，
 * 配置与桌宠状态走已有的 window.api；不调用模型接口，也不刷新额度。
 * 依赖以参数注入，单测里可以模拟单表失败而不需要真实 IndexedDB。
 */

import { db } from '@/db'
import { dayKey } from './activity'
import {
  type CheckId,
  type ConfigSnapshot,
  countIncompleteRows,
  evaluateIndexedDb,
  evaluateLlm,
  evaluatePet,
  evaluatePrefs,
  evaluateUsage,
  evaluateZhihu,
  type HealthItem,
  type QuotaSnapshot,
  sortHealthItems,
  TABLES,
  type TableName,
  type TableSnapshot
} from './healthCheck'

/** 每张表最多抽样多少条做字段完整性检查 */
export const SAMPLE_LIMIT = 200

export interface HealthDeps {
  openDb: () => Promise<void>
  countRows: (table: TableName) => Promise<number>
  sampleRows: (table: TableName, limit: number) => Promise<unknown[]>
  readPrefs: () => string | null
  readConfig: () => Promise<ConfigSnapshot>
  readQuotaCache: () => Promise<QuotaSnapshot[]>
  readPetVisible: () => Promise<boolean>
}

export interface RunHealthOptions {
  deps?: HealthDeps
  /** 某一项开始检查时回调，用于页面展示「检查中」 */
  onStart?: (id: CheckId) => void
  /** 某一项得出结果时回调 */
  onItem?: (item: HealthItem) => void
}

export interface HealthReport {
  items: HealthItem[]
  checkedAt: number
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function emptyTable(name: TableName): TableSnapshot {
  return { name, count: 0, sampled: 0, badRows: 0 }
}

/** 默认依赖：真实数据库与主进程接口 */
export function defaultHealthDeps(): HealthDeps {
  return {
    openDb: async () => {
      await db.open()
    },
    countRows: (table) => db.table(table).count(),
    sampleRows: (table, limit) => db.table(table).limit(limit).toArray() as Promise<unknown[]>,
    readPrefs: () => localStorage.getItem('kanshan-v1'),
    readConfig: async () => {
      const c = (await window.api.getConfig()) as {
        hasSecret?: boolean
        hasLlmKey?: boolean
        demoMode?: boolean
        llm?: { provider?: string; baseUrl?: string; model?: string }
      } | null
      return {
        hasSecret: Boolean(c?.hasSecret),
        hasLlmKey: Boolean(c?.hasLlmKey),
        demoMode: Boolean(c?.demoMode),
        llm: c?.llm ?? {}
      }
    },
    readQuotaCache: async () => {
      const rows = await db.quota.toArray()
      const today = dayKey()
      return rows
        .filter((r) => r.date === today)
        .map((r) => ({
          APIID: String(r.APIID),
          remaining: Number(r.RemainingQuota) || 0,
          total: Number(r.TotalQuota) || 0
        }))
    },
    readPetVisible: () => window.api.petVisible()
  }
}

/**
 * 读取全部表：先确认数据库能打开，再并行取计数与抽样；
 * 单表失败只影响该表，其余表照常返回。
 */
async function readTables(deps: HealthDeps): Promise<{ tables: TableSnapshot[]; dbError?: string }> {
  try {
    await deps.openDb()
  } catch (err) {
    return { tables: TABLES.map(emptyTable), dbError: reason(err) }
  }

  const settled = await Promise.allSettled(
    TABLES.map(async (name) => {
      const [count, rows] = await Promise.all([
        deps.countRows(name),
        deps.sampleRows(name, SAMPLE_LIMIT)
      ])
      return { name, count, sampled: rows.length, badRows: countIncompleteRows(name, rows) }
    })
  )

  return {
    tables: settled.map((r, i) =>
      r.status === 'fulfilled' ? r.value : { ...emptyTable(TABLES[i]), error: reason(r.reason) }
    )
  }
}

/** 依次检查六项，每项出结果就回调，最后返回按分级排好序的整体报告 */
export async function runHealthChecks(options: RunHealthOptions = {}): Promise<HealthReport> {
  const deps = options.deps ?? defaultHealthDeps()
  const items: HealthItem[] = []
  const emit = (item: HealthItem) => {
    items.push(item)
    options.onItem?.(item)
  }
  const start = (id: CheckId) => options.onStart?.(id)

  start('indexeddb')
  const { tables, dbError } = await readTables(deps)
  emit(evaluateIndexedDb(tables, dbError))

  start('prefs')
  let prefsRaw: string | null = null
  try {
    prefsRaw = deps.readPrefs()
  } catch {
    prefsRaw = null
  }
  emit(evaluatePrefs(prefsRaw))

  start('llm')
  const [configResult, quotaResult] = await Promise.allSettled([
    deps.readConfig(),
    deps.readQuotaCache()
  ])
  const config = configResult.status === 'fulfilled' ? configResult.value : null
  const configError = configResult.status === 'rejected' ? reason(configResult.reason) : undefined
  const quotaCached = quotaResult.status === 'fulfilled' ? quotaResult.value : null
  emit(evaluateLlm(config, configError))

  start('zhihu')
  emit(evaluateZhihu(config, quotaCached))

  start('usage')
  emit(evaluateUsage(tables))

  start('pet')
  const petResult = await Promise.allSettled([deps.readPetVisible()])
  const petEntry = petResult[0]
  emit(
    evaluatePet(
      petEntry.status === 'fulfilled' ? petEntry.value : null,
      petEntry.status === 'rejected' ? reason(petEntry.reason) : undefined
    )
  )

  return { items: sortHealthItems(items), checkedAt: Date.now() }
}