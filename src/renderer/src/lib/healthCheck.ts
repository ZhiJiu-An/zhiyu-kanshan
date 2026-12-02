/**
 * 项目检查的判定规则（纯函数）。
 *
 * 输入是采集好的数据快照，输出分级结论；不读写数据库、不碰 window.api，
 * 因此可以在单测里直接构造输入验证每一条规则。
 */

import { defaults } from '@/app/workspaceStore'

export type CheckLevel = 'pass' | 'warn' | 'fail'

export type CheckId = 'indexeddb' | 'prefs' | 'llm' | 'zhihu' | 'usage' | 'pet'

export const CHECK_ORDER: CheckId[] = ['indexeddb', 'prefs', 'llm', 'zhihu', 'usage', 'pet']

export const CHECK_TITLES: Record<CheckId, string> = {
  indexeddb: '本地数据库',
  prefs: '本地偏好',
  llm: '模型配置',
  zhihu: '知乎账号',
  usage: '使用记录',
  pet: '桌面看山'
}

/** 修复入口：设置页标签或导出备份，由页面映射成具体动作 */
export type FixAction = 'settings:model' | 'settings:zhihu' | 'settings:personal' | 'backup'

export interface HealthFix {
  hint: string
  action?: FixAction
}

export interface HealthItem {
  id: CheckId
  title: string
  level: CheckLevel
  detail: string
  fix?: HealthFix
}

export type TableName =
  | 'cards'
  | 'readingItems'
  | 'visits'
  | 'todos'
  | 'conversations'
  | 'messages'
  | 'memories'
  | 'quota'
  | 'audit'
  | 'kv'

export const TABLES: TableName[] = [
  'cards',
  'readingItems',
  'visits',
  'todos',
  'conversations',
  'messages',
  'memories',
  'quota',
  'audit',
  'kv'
]

export const TABLE_LABELS: Record<TableName, string> = {
  cards: '知识卡',
  readingItems: '收藏',
  visits: '到访',
  todos: '待办',
  conversations: '会话',
  messages: '消息',
  memories: '记忆',
  quota: '额度',
  audit: '审计',
  kv: '缓存'
}

/** 每张表至少要有的字段；字段改名时这里会先被类型检查发现 */
export const TABLE_FIELDS: Record<TableName, string[]> = {
  cards: ['id', 'title', 'createdAt'],
  readingItems: ['id', 'url', 'title'],
  visits: ['day'],
  todos: ['id', 'day', 'title'],
  conversations: ['id', 'createdAt', 'updatedAt'],
  messages: ['id', 'conversationId', 'content'],
  memories: ['id', 'kind', 'content', 'source'],
  quota: ['APIID'],
  audit: ['at', 'action'],
  kv: ['key']
}

export interface TableSnapshot {
  name: TableName
  count: number
  /** 本次抽样条数 */
  sampled: number
  /** 抽样中字段不完整的条数 */
  badRows: number
  error?: string
}

export interface ConfigSnapshot {
  hasSecret: boolean
  hasLlmKey: boolean
  demoMode: boolean
  llm: { provider?: string; baseUrl?: string; model?: string }
}

export interface QuotaSnapshot {
  APIID: string
  remaining: number
  total: number
}

export interface HealthSnapshot {
  tables: TableSnapshot[]
  dbError?: string
  prefsRaw: string | null
  config: ConfigSnapshot | null
  configError?: string
  quotaCached: QuotaSnapshot[]
  petVisible: boolean | null
  petError?: string
}

const LEVEL_WEIGHT: Record<CheckLevel, number> = { fail: 0, warn: 1, pass: 2 }

export function sortHealthItems(items: HealthItem[]): HealthItem[] {
  return [...items].sort(
    (a, b) => LEVEL_WEIGHT[a.level] - LEVEL_WEIGHT[b.level] || CHECK_ORDER.indexOf(a.id) - CHECK_ORDER.indexOf(b.id)
  )
}

export function summarize(items: HealthItem[]): Record<CheckLevel, number> {
  return items.reduce(
    (acc, item) => {
      acc[item.level] += 1
      return acc
    },
    { pass: 0, warn: 0, fail: 0 }
  )
}

/** 主键或必要字段为空的行数；只用于抽样结果 */
export function countIncompleteRows(table: TableName, rows: unknown[]): number {
  const fields = TABLE_FIELDS[table]
  return rows.filter((row) => {
    if (!row || typeof row !== 'object') return true
    const record = row as Record<string, unknown>
    return fields.some((f) => {
      const v = record[f]
      return v === undefined || v === null || v === ''
    })
  }).length
}

export function evaluateIndexedDb(tables: TableSnapshot[], dbError?: string): HealthItem {
  if (dbError) {
    return {
      id: 'indexeddb',
      title: CHECK_TITLES.indexeddb,
      level: 'fail',
      detail: `本地数据库打不开：${dbError}`,
      fix: { hint: '重启应用后重试；仍失败请先导出备份再重置数据', action: 'backup' }
    }
  }
  const failed = tables.filter((t) => t.error)
  if (failed.length) {
    return {
      id: 'indexeddb',
      title: CHECK_TITLES.indexeddb,
      level: 'fail',
      detail: `读取失败：${failed.map((t) => `${TABLE_LABELS[t.name]}（${t.error}）`).join('、')}`,
      fix: { hint: '重启应用后重试；仍失败请先导出备份', action: 'backup' }
    }
  }
  const bad = tables.filter((t) => t.badRows > 0)
  const total = tables.reduce((n, t) => n + t.count, 0)
  if (bad.length) {
    return {
      id: 'indexeddb',
      title: CHECK_TITLES.indexeddb,
      level: 'warn',
      detail: `共 ${total} 条记录；${bad.map((t) => `${TABLE_LABELS[t.name]} ${t.badRows} 条字段不完整`).join('、')}`,
      fix: { hint: '异常记录不影响启动，可在对应页面手动清理', action: 'backup' }
    }
  }
  return {
    id: 'indexeddb',
    title: CHECK_TITLES.indexeddb,
    level: 'pass',
    detail: `${tables.length} 张表均可读，共 ${total} 条记录`
  }
}

export function evaluatePrefs(raw: string | null): HealthItem {
  if (raw === null) {
    return {
      id: 'prefs',
      title: CHECK_TITLES.prefs,
      level: 'warn',
      detail: '还没有本地偏好，将使用默认设置',
      fix: { hint: '可在个人设置里调整名字、动效与备份', action: 'settings:personal' }
    }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return brokenPrefs()
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return brokenPrefs()

  const version = (parsed as { schemaVersion?: unknown }).schemaVersion
  const v = typeof version === 'number' ? version : 1
  if (v < defaults.schemaVersion) {
    return {
      id: 'prefs',
      title: CHECK_TITLES.prefs,
      level: 'warn',
      detail: `偏好版本 v${v} 低于当前 v${defaults.schemaVersion}，下次启动会自动迁移`
    }
  }
  return { id: 'prefs', title: CHECK_TITLES.prefs, level: 'pass', detail: '本地偏好读取正常' }
}

function brokenPrefs(): HealthItem {
  return {
    id: 'prefs',
    title: CHECK_TITLES.prefs,
    level: 'fail',
    detail: '本地偏好无法解析，内容已损坏',
    fix: { hint: '先导出备份，再到个人设置里重置', action: 'backup' }
  }
}

export function evaluateLlm(config: ConfigSnapshot | null, configError?: string): HealthItem {
  if (!config || configError) {
    return {
      id: 'llm',
      title: CHECK_TITLES.llm,
      level: 'fail',
      detail: `无法读取模型配置：${configError ?? '未知原因'}`,
      fix: { hint: '重启应用后重试', action: 'settings:model' }
    }
  }
  const { provider, baseUrl, model } = config.llm
  if (!baseUrl?.trim() || !model?.trim()) {
    return {
      id: 'llm',
      title: CHECK_TITLES.llm,
      level: 'warn',
      detail: '还没有配置模型，聊天与内容归类不可用',
      fix: { hint: '选择服务商并填写模型名', action: 'settings:model' }
    }
  }
  if (!/^https?:\/\/\S+$/i.test(baseUrl.trim())) {
    return {
      id: 'llm',
      title: CHECK_TITLES.llm,
      level: 'fail',
      detail: `模型地址不是 http/https 地址：${baseUrl}`,
      fix: { hint: '改成以 http:// 或 https:// 开头的地址', action: 'settings:model' }
    }
  }
  if (provider !== 'ollama' && !config.hasLlmKey) {
    return {
      id: 'llm',
      title: CHECK_TITLES.llm,
      level: 'warn',
      detail: `模型 ${model} 已配置，但还没有保存 Key`,
      fix: { hint: '填入 Key 并保存后聊天才能用', action: 'settings:model' }
    }
  }
  return {
    id: 'llm',
    title: CHECK_TITLES.llm,
    level: 'pass',
    detail: `模型 ${model} 已配置${config.hasLlmKey ? '，Key 已保存' : '（本地模型无需 Key）'}`
  }
}

export function evaluateZhihu(config: ConfigSnapshot | null, quotaCached: QuotaSnapshot[] | null): HealthItem {
  if (!config) {
    return {
      id: 'zhihu',
      title: CHECK_TITLES.zhihu,
      level: 'fail',
      detail: '无法读取知乎配置',
      fix: { hint: '重启应用后重试', action: 'settings:zhihu' }
    }
  }
  if (!config.hasSecret) {
    return {
      id: 'zhihu',
      title: CHECK_TITLES.zhihu,
      level: 'warn',
      detail: '未保存知乎 Access Secret，发现页与收藏同步不可用',
      fix: { hint: '填写 Access Secret 后保存', action: 'settings:zhihu' }
    }
  }
  const quota = quotaCached ?? []
  if (!quota.length) {
    return {
      id: 'zhihu',
      title: CHECK_TITLES.zhihu,
      level: 'pass',
      detail: 'Access Secret 已保存；本地暂无今日额度记录，可在知乎配置里刷新'
    }
  }
  const remaining = quota.reduce((n, q) => n + q.remaining, 0)
  const total = quota.reduce((n, q) => n + q.total, 0)
  if (remaining <= 0) {
    return {
      id: 'zhihu',
      title: CHECK_TITLES.zhihu,
      level: 'warn',
      detail: `Access Secret 已保存，今日额度已用完（共 ${total} 次）`,
      fix: { hint: '明天额度恢复，或先用演示模式', action: 'settings:zhihu' }
    }
  }
  return {
    id: 'zhihu',
    title: CHECK_TITLES.zhihu,
    level: 'pass',
    detail: `Access Secret 已保存，今日额度剩余 ${remaining}/${total} 次`
  }
}

export function evaluateUsage(tables: TableSnapshot[]): HealthItem {
  const count = (name: TableName) => tables.find((t) => t.name === name)?.count ?? 0
  const bad = (name: TableName) => tables.find((t) => t.name === name)?.badRows ?? 0

  const base = `知识卡 ${count('cards')} 张 · 收藏 ${count('readingItems')} 篇 · 待办 ${count('todos')} 条 · 长期记忆 ${count('memories')} 条`
  const problems: string[] = []
  if (bad('readingItems')) problems.push(`收藏 ${bad('readingItems')} 条缺链接或标题`)
  if (bad('todos')) problems.push(`待办 ${bad('todos')} 条缺日期或标题`)
  if (bad('memories')) problems.push(`记忆 ${bad('memories')} 条缺来源`)
  if (bad('cards')) problems.push(`知识卡 ${bad('cards')} 条缺标题`)

  if (problems.length) {
    return {
      id: 'usage',
      title: CHECK_TITLES.usage,
      level: 'warn',
      detail: `${base}；${problems.join('、')}`,
      fix: { hint: '异常条目不影响使用，可在对应页面手动清理' }
    }
  }
  return { id: 'usage', title: CHECK_TITLES.usage, level: 'pass', detail: base }
}

export function evaluatePet(petVisible: boolean | null, petError?: string): HealthItem {
  if (petError) {
    return {
      id: 'pet',
      title: CHECK_TITLES.pet,
      level: 'fail',
      detail: `桌宠状态读取失败：${petError}`,
      fix: { hint: '重启应用后重试' }
    }
  }
  if (petVisible === false) {
    return {
      id: 'pet',
      title: CHECK_TITLES.pet,
      level: 'warn',
      detail: '桌面看山当前没有显示',
      fix: { hint: '在左侧栏点击「唤出看山」重新显示' }
    }
  }
  return { id: 'pet', title: CHECK_TITLES.pet, level: 'pass', detail: '桌面看山正在显示' }
}

/** 按固定顺序评估全部检查项，并按失败 → 提醒 → 通过排序 */
export function evaluateHealth(snapshot: HealthSnapshot): HealthItem[] {
  return sortHealthItems([
    evaluateIndexedDb(snapshot.tables, snapshot.dbError),
    evaluatePrefs(snapshot.prefsRaw),
    evaluateLlm(snapshot.config, snapshot.configError),
    evaluateZhihu(snapshot.config, snapshot.quotaCached),
    evaluateUsage(snapshot.tables),
    evaluatePet(snapshot.petVisible, snapshot.petError)
  ])
}