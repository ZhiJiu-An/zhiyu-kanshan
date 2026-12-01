/**
 * 桌宠的「能量 / 饱食度」——纯娱乐的附加玩法，不是硬性任务。
 * 规则：每收下一张知识卡 +1 能量，1 能量可以喂一次，每次 +1 饱食度；
 * 饱食度上限 10，每 3 小时自然掉 1 点。
 * 存 IndexedDB（kv 表），主窗口和桌宠两个渲染进程读写同一份。
 */
import { db } from '@/db'

export const SATIETY_MAX = 10
/** 每 3 小时掉 1 点饱食度 */
export const DECAY_MS = 3 * 60 * 60 * 1000
const KEY = 'petEnergy'

export interface Energy {
  /** 当前饱食度 0–10 */
  satiety: number
  /** 累计获得（每收一张卡 +1） */
  earned: number
  /** 累计喂食次数 */
  fed: number
  /** 上次结算衰减的时间点 */
  updatedAt: number
}

function fresh(): Energy {
  return { satiety: 6, earned: 0, fed: 0, updatedAt: Date.now() }
}

/** 按经过的时间扣饱食度；不足一个周期就原样返回（保留余数，不丢时间） */
function settle(e: Energy, now = Date.now()): Energy {
  const steps = Math.floor((now - e.updatedAt) / DECAY_MS)
  if (steps <= 0) return e
  return {
    satiety: Math.max(0, e.satiety - steps),
    earned: e.earned,
    fed: e.fed,
    updatedAt: e.updatedAt + steps * DECAY_MS
  }
}

async function read(): Promise<Energy> {
  const row = await db.kv.get(KEY)
  const raw = (row?.value as Energy | undefined) ?? fresh()
  const next = settle(raw)
  if (next !== raw) await db.kv.put({ key: KEY, value: next, at: Date.now() })
  return next
}

async function write(e: Energy): Promise<Energy> {
  await db.kv.put({ key: KEY, value: e, at: Date.now() })
  return e
}

export async function loadEnergy(): Promise<Energy> {
  return read()
}

/** 收下一张卡：+1 能量（不看饱食度，先攒着） */
export async function earnEnergy(n = 1): Promise<Energy> {
  const e = await read()
  return write({ ...e, earned: e.earned + n })
}

export type FeedFail = 'full' | 'empty'

export async function feedOnce(): Promise<{ ok: boolean; reason?: FeedFail; energy: Energy }> {
  const e = await read()
  if (e.satiety >= SATIETY_MAX) return { ok: false, reason: 'full', energy: e }
  if (e.earned - e.fed < 1) return { ok: false, reason: 'empty', energy: e }
  const next = { ...e, fed: e.fed + 1, satiety: Math.min(SATIETY_MAX, e.satiety + 1) }
  return { ok: true, energy: await write(next) }
}

/** 还没用掉的能量 */
export function energyLeft(e: Energy): number {
  return Math.max(0, e.earned - e.fed)
}

/** 下一次掉饱食度的时间（设置页展示用） */
export function nextDecayAt(e: Energy): number {
  return e.updatedAt + DECAY_MS
}
