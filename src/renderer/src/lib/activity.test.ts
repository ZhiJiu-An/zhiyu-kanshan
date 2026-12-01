import { describe, expect, it } from 'vitest'
import {
  dayKey,
  readDays,
  readingStreak,
  todayReadCount,
  uniqueDays,
  visitDays
} from './activity'

const NOW = new Date(2026, 8, 2, 10, 30)

describe('activity 日键与去重', () => {
  it('按本地自然日生成 YYYY-MM-DD', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(dayKey(new Date(2026, 10, 9, 0, 1))).toBe('2026-11-09')
  })

  it('同一天多个时间戳只算一天', () => {
    const days = uniqueDays([
      new Date(2026, 8, 1, 8).getTime(),
      new Date(2026, 8, 1, 20).getTime(),
      null
    ])
    expect(days).toEqual(['2026-09-01'])
  })

  it('阅读日与到访日各自去重', () => {
    expect(readDays([{ readAt: null }, { readAt: new Date(2026, 8, 1).getTime() }])).toEqual([
      '2026-09-01'
    ])
    expect(visitDays([{ day: '2026-09-02' }, { day: '2026-09-02' }])).toEqual(['2026-09-02'])
  })
})

describe('activity 连续阅读天数', () => {
  it('没有已读记录时为 0', () => {
    expect(readingStreak([], NOW)).toBe(0)
  })

  it('昨天和前天连着读，今天没读也显示 2', () => {
    expect(readingStreak(['2026-09-01', '2026-08-31'], NOW)).toBe(2)
  })

  it('中断后只算最近一段', () => {
    expect(readingStreak(['2026-08-30'], NOW)).toBe(1)
    expect(readingStreak(['2026-08-29', '2026-08-28'], NOW)).toBe(2)
  })

  it('跨月连续也正确', () => {
    expect(readingStreak(['2026-09-01', '2026-08-31', '2026-08-30'], NOW)).toBe(3)
  })
})

describe('activity 今日阅读数', () => {
  it('只统计当天读完的文章', () => {
    const items = [
      { readAt: new Date(2026, 8, 2, 9).getTime() },
      { readAt: new Date(2026, 8, 2, 21).getTime() },
      { readAt: new Date(2026, 8, 1, 21).getTime() },
      { readAt: null }
    ]
    expect(todayReadCount(items, NOW)).toBe(2)
  })
})
