/**
 * 今日待办的纯计算层：归属日、排序、提醒到期判定与往期整理。
 *
 * 这里不碰存储，方便单测；读写 Dexie 的部分在 stores/app.ts。
 *
 * 两条约定来自设计文档：
 * - 待办只来自用户（或演示模式）写入的记录，不再有按行为派生的内置项；
 * - 提醒错过不补发，超过 MISS_MS 直接判为过期，避免开机被一串旧提醒淹没。
 */
import type { TodoItem } from '@shared/types'

/** 超过这个时长还没提醒就算错过，不再补发 */
export const MISS_MS = 2 * 60 * 60_000

/** 手动排序的初始步长：新条目排在最后，留出插队空间 */
export const ORDER_STEP = 1024

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** 本地时区的自然日键 */
export function todayKey(ts: number = Date.now()): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function newTodoId(): string {
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

/** 把 HH:mm 解析成「当天该时刻」的时间戳；格式非法返回 null */
export function clockToTimestamp(clock: string, base: number = Date.now()): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(clock)
  if (!m) return null
  const d = new Date(base)
  d.setHours(Number(m[1]), Number(m[2]), 0, 0)
  return d.getTime()
}

/** 时间戳格式化成 HH:mm，供界面回显 */
export function timestampToClock(ts: number): string {
  const d = new Date(ts)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 旧记录没有 order 字段，用 createdAt 兜底，保证刷新后顺序不变 */
export function orderOf(t: TodoItem): number {
  return typeof t.order === 'number' && Number.isFinite(t.order) ? t.order : t.createdAt
}

/** 数据来源兜底：没有 source 字段的历史记录都算用户自己的 */
export function sourceOf(t: TodoItem): 'user' | 'demo' {
  return t.source === 'demo' ? 'demo' : 'user'
}

export function createTodo(title: string, now: number = Date.now(), order = now): TodoItem {
  return {
    id: newTodoId(),
    day: todayKey(now),
    title: title.trim(),
    done: false,
    doneAt: null,
    remindAt: null,
    remindedAt: null,
    createdAt: now,
    order,
    source: 'user'
  }
}

/** 追加到列表末尾时用的下一个位置 */
export function nextOrder(items: TodoItem[]): number {
  if (!items.length) return ORDER_STEP
  return Math.max(...items.map(orderOf)) + ORDER_STEP
}

/**
 * 拖动到 prev 与 next 之间时取中值，只写被拖动的那一条。
 * prev / next 为 null 表示落在列表首尾。
 */
export function orderBetween(prev: TodoItem | null, next: TodoItem | null): number | null {
  const lo = prev ? orderOf(prev) : null
  const hi = next ? orderOf(next) : null
  if (lo === null && hi === null) return ORDER_STEP
  if (lo === null) return (hi as number) - ORDER_STEP
  if (hi === null) return lo + ORDER_STEP
  // 相邻缝隙已被反复插入压到小于 1，交给调用方整表重编号
  if (hi - lo <= 1) return null
  return lo + (hi - lo) / 2
}

/**
 * 重编号：把传入列表按当前展示顺序重新分配 order。
 * 只在拖动把缝隙压没时调用，返回需要写回的记录。
 */
export function renumberTodos(items: TodoItem[]): TodoItem[] {
  return sortTodos(items).map((t, i) => ({ ...t, order: (i + 1) * ORDER_STEP }))
}

/** 只保留归属于今天的待办 */
export function todayTodos(all: TodoItem[], now: number = Date.now()): TodoItem[] {
  const key = todayKey(now)
  return all.filter((t) => t.day === key)
}

/** 今天以前尚未完成的待办，按日期倒序（最近的在最前） */
export function historyTodos(all: TodoItem[], now: number = Date.now()): TodoItem[] {
  const key = todayKey(now)
  return all
    .filter((t) => t.day < key && !t.done)
    .sort((a, b) => (a.day === b.day ? orderOf(b) - orderOf(a) : b.day.localeCompare(a.day)))
}

/**
 * 把一条往期待办挪到今天。
 * 提醒时刻是「当天某点」的语义，跨天搬运后原时刻已无意义，一并清空。
 */
export function moveTodoToToday(t: TodoItem, order: number, now: number = Date.now()): TodoItem {
  return { ...t, day: todayKey(now), order, remindAt: null, remindedAt: null }
}

/** 稍后再说：顺延提醒时刻并给它一次新的提醒机会 */
export function snoozeTodo(t: TodoItem, delayMs: number, now: number = Date.now()): TodoItem {
  return { ...t, remindAt: now + delayMs, remindedAt: null }
}

/**
 * 排序：未完成在前；同组内按手动 order 升序；order 相同按创建时间升序，
 * 保证列表顺序稳定不跳动。
 */
export function sortTodos(items: TodoItem[]): TodoItem[] {
  return [...items].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1
    const diff = orderOf(a) - orderOf(b)
    if (diff !== 0) return diff
    return a.createdAt - b.createdAt
  })
}

/** 完成进度：只统计当前列表里的真实待办 */
export function todoProgress(items: TodoItem[]): { done: number; total: number } {
  return { done: items.filter((t) => t.done).length, total: items.length }
}

/** 提醒已经过期太久，不再补发 */
export function isExpired(t: TodoItem, now: number = Date.now()): boolean {
  return t.remindAt !== null && now - t.remindAt > MISS_MS
}

/** 到了该提醒的时刻，且还没提醒过、还没完成 */
export function isDue(t: TodoItem, now: number = Date.now()): boolean {
  if (t.done || t.remindedAt !== null || t.remindAt === null) return false
  return now >= t.remindAt
}

/**
 * 取当天需要处理的提醒。
 * `due` 是应该冒泡的（按时刻升序，调用方只取第一条）；
 * `expired` 是错过太久的，调用方直接标记 remindedAt 跳过，不冒泡。
 */
export function dueTodos(
  all: TodoItem[],
  now: number = Date.now()
): { due: TodoItem[]; expired: TodoItem[] } {
  const today = todayTodos(all, now).filter((t) => isDue(t, now))
  const due: TodoItem[] = []
  const expired: TodoItem[] = []
  for (const t of today) (isExpired(t, now) ? expired : due).push(t)
  due.sort((a, b) => (a.remindAt ?? 0) - (b.remindAt ?? 0))
  return { due, expired }
}
