import { describe, expect, it } from 'vitest'
import {
  canSurface,
  dateKey,
  emptyRhythm,
  inQuietHours,
  recordRhythm,
  rollRhythm,
  waitForNext
} from './petRhythm'

const HOUR = 60 * 60_000
const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m, 0, 0).getTime()

describe('陪伴节奏', () => {
  it('当天第一条可以冒泡，第二天重置计数', () => {
    const now = at(10)
    expect(canSurface('high', emptyRhythm(now), now)).toBe(true)

    const spent = recordRhythm(emptyRhythm(now), now)
    expect(spent.count).toBe(1)
    expect(spent.lastAt).toBe(now)

    const nextDay = at(10) + 24 * HOUR
    expect(rollRhythm(spent, nextDay).count).toBe(0)
    expect(canSurface('high', spent, nextDay)).toBe(true)
  })

  it('高频：间隔不足 3 小时不冒泡，用满 3 次后当天不再冒泡', () => {
    const now = at(9)
    const first = recordRhythm(emptyRhythm(now), now)
    expect(canSurface('high', first, now + 1 * HOUR)).toBe(false)
    expect(canSurface('high', first, now + 3 * HOUR)).toBe(true)

    const second = recordRhythm(first, now + 3 * HOUR)
    const third = recordRhythm(second, now + 6 * HOUR)
    expect(third.count).toBe(3)
    expect(canSurface('high', third, now + 9 * HOUR)).toBe(false)
    // 当天用满后要等到第二天零点
    expect(waitForNext('high', third, now + 9 * HOUR)).toBe(at(0) + 24 * HOUR - (now + 9 * HOUR))
  })

  it('低频：24 小时内只主动一次，且间隔 8 小时', () => {
    const now = at(8)
    const first = recordRhythm(emptyRhythm(now), now)
    expect(first.count).toBe(1)
    expect(canSurface('low', first, now + 2 * HOUR)).toBe(false)
    expect(waitForNext('low', first, now + 2 * HOUR)).toBe(at(0) + 24 * HOUR - (now + 2 * HOUR))
    expect(canSurface('low', first, now + 9 * HOUR)).toBe(false)
  })

  it('关闭提醒后永不调度', () => {
    expect(canSurface('off', emptyRhythm(at(10)), at(10))).toBe(false)
    expect(waitForNext('off', null, at(10))).toBe(Number.POSITIVE_INFINITY)
  })

  it('安静时段：普通区间与跨午夜区间都能识别', () => {
    const day = { enabled: true, start: '13:00', end: '14:00' }
    expect(inQuietHours(day, at(13, 30))).toBe(true)
    expect(inQuietHours(day, at(12, 59))).toBe(false)
    expect(inQuietHours(day, at(14, 0))).toBe(false)

    const night = { enabled: true, start: '23:00', end: '08:00' }
    expect(inQuietHours(night, at(23, 30))).toBe(true)
    expect(inQuietHours(night, at(3))).toBe(true)
    expect(inQuietHours(night, at(8))).toBe(false)
    expect(inQuietHours(night, at(15))).toBe(false)
    expect(inQuietHours({ ...night, enabled: false }, at(3))).toBe(false)
  })

  it('日期键按本地时区生成', () => {
    expect(dateKey(at(0, 1))).toBe('2026-11-30')
    expect(dateKey(at(23, 59))).toBe('2026-11-30')
  })
})
