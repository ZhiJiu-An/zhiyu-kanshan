/**
 * 升级庆祝：只在「等级真的涨了」时播一次。
 * 首次运行没有记录，只记当前等级不播，避免一打开就莫名其妙放光环。
 */
import { db } from '@/db'

const KEY = 'petCelebratedLevel'

export function shouldCelebrate(celebrated: number | null | undefined, current: number): boolean {
  if (celebrated == null) return false
  if (!Number.isFinite(celebrated) || !Number.isFinite(current)) return false
  return current > celebrated
}

export async function loadCelebratedLevel(): Promise<number | null> {
  const row = await db.kv.get(KEY)
  const value = row?.value
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export async function saveCelebratedLevel(level: number): Promise<void> {
  await db.kv.put({ key: KEY, value: level, at: Date.now() })
}
