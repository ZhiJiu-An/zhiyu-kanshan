/**
 * 陪伴节奏：把「主动冒泡」的配额与间隔算清楚。
 * 高频 3 次 / 24h（间隔 ≥3h），低频 1 次 / 24h（间隔 ≥8h），关闭则不调度。
 * 纯计算部分不碰存储，方便单测；读写 kv 的部分放在文件末尾。
 */

import type { PetQuietHours, PetReminders } from '@shared/petConfig'
import { db } from '@/db'

const KEY = 'petRhythm'

export interface RhythmState {
  /** 本地日期，用来在跨天后重置计数 */
  date: string
  count: number
  lastAt: number
}

export const RHYTHM_LIMITS: Record<Exclude<PetReminders, 'off'>, { max: number; gapMs: number }> = {
  high: { max: 3, gapMs: 3 * 60 * 60_000 },
  low: { max: 1, gapMs: 8 * 60 * 60_000 }
}

const DAY_MS = 24 * 60 * 60_000

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** 本地时区的日期键，跨天按用户所在时区算 */
export function dateKey(ts: number): string {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function startOfDay(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function emptyRhythm(now: number): RhythmState {
  return { date: dateKey(now), count: 0, lastAt: 0 }
}

/** 跨天就把计数清零；同一天原样返回 */
export function rollRhythm(state: RhythmState | null | undefined, now: number): RhythmState {
  if (!state || state.date !== dateKey(now)) return emptyRhythm(now)
  return state
}

export function canSurface(
  reminders: PetReminders,
  state: RhythmState | null | undefined,
  now: number
): boolean {
  if (reminders === 'off') return false
  const limit = RHYTHM_LIMITS[reminders]
  const s = rollRhythm(state, now)
  if (s.count >= limit.max) return false
  if (s.lastAt && now - s.lastAt < limit.gapMs) return false
  return true
}

/** 成功冒泡一次，记一次配额 */
export function recordRhythm(state: RhythmState | null | undefined, now: number): RhythmState {
  const s = rollRhythm(state, now)
  return { date: s.date, count: s.count + 1, lastAt: now }
}

/** 距离下一次可以冒泡还有多久；已到期返回 0，关闭提醒返回 Infinity */
export function waitForNext(
  reminders: PetReminders,
  state: RhythmState | null | undefined,
  now: number
): number {
  if (reminders === 'off') return Infinity
  const limit = RHYTHM_LIMITS[reminders]
  const s = rollRhythm(state, now)
  if (s.count >= limit.max) return Math.max(0, startOfDay(now) + DAY_MS - now)
  const due = s.lastAt ? s.lastAt + limit.gapMs : now
  return Math.max(0, due - now)
}

function parseClock(value: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  if (!m) return null
  return Number(m[1]) * 60 + Number(m[2])
}

/** 安静时段：支持跨午夜（23:00–08:00） */
export function inQuietHours(hours: PetQuietHours | null | undefined, now: number): boolean {
  if (!hours?.enabled) return false
  const start = parseClock(hours.start)
  const end = parseClock(hours.end)
  if (start == null || end == null || start === end) return false
  const d = new Date(now)
  const minute = d.getHours() * 60 + d.getMinutes()
  return start < end ? minute >= start && minute < end : minute >= start || minute < end
}

// ---------- 存储 ----------

export async function loadRhythm(now = Date.now()): Promise<RhythmState> {
  const row = await db.kv.get(KEY)
  const saved = (row?.value as RhythmState | undefined) ?? null
  const rolled = rollRhythm(saved, now)
  if (!saved || saved.date !== rolled.date) await saveRhythm(rolled)
  return rolled
}

export async function saveRhythm(state: RhythmState): Promise<void> {
  await db.kv.put({ key: KEY, value: state, at: Date.now() })
}

/** 记一次冒泡并落盘 */
export async function recordSurface(now = Date.now()): Promise<RhythmState> {
  const next = recordRhythm(await loadRhythm(now), now)
  await saveRhythm(next)
  return next
}
