/** 本地自然日键：YYYY-MM-DD */
export function dayKey(value: Date | number = new Date()): string {
  const d = value instanceof Date ? value : new Date(value)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function shiftDay(date: Date, offset: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
}

/** 时间戳集合去重成有序日键；空值忽略 */
export function uniqueDays(values: Iterable<Date | number | null | undefined>): string[] {
  const days = new Set<string>()
  for (const value of values) {
    if (value === null || value === undefined) continue
    days.add(dayKey(value))
  }
  return [...days].sort()
}

/** 阅读记录对应的日键集合 */
export function readDays(items: readonly { readAt: number | null }[]): string[] {
  return uniqueDays(items.map((item) => item.readAt))
}

/** 到访记录对应的日键集合（同一天重复写入只算一天） */
export function visitDays(visits: readonly { day: string }[]): string[] {
  return [...new Set(visits.map((visit) => visit.day))].sort()
}

/**
 * 连续阅读天数：以最近一个已读日为终点向前连续计数。
 * 最近一次阅读距今超过一天时，返回该段连续长度，而不是补 0。
 */
export function readingStreak(days: readonly string[], now: Date = new Date()): number {
  const today = dayKey(now)
  const set = new Set(days.filter((day) => day <= today))
  if (!set.size) return 0
  let cursor = parseDay([...set].sort()[set.size - 1])
  let streak = 0
  while (set.has(dayKey(cursor))) {
    streak += 1
    cursor = shiftDay(cursor, -1)
  }
  return streak
}

/** 当天标记读完的文章数 */
export function todayReadCount(
  items: readonly { readAt: number | null }[],
  now: Date = new Date()
): number {
  const today = dayKey(now)
  return items.filter((item) => item.readAt !== null && dayKey(item.readAt) === today).length
}
