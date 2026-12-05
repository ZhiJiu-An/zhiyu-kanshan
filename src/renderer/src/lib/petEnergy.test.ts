import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  const rows = new Map<string, any>()
  return {
    kv: {
      async get(key: string) {
        return rows.get(key)
      },
      async put(row: any) {
        rows.set(String(row.key), row)
      },
      clear() {
        rows.clear()
      }
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import {
  DECAY_MS,
  type Energy,
  earnEnergy,
  energyLeft,
  feedOnce,
  loadEnergy,
  nextDecayAt,
  SATIETY_MAX
} from './petEnergy'

const KEY = 'petEnergy'

function seed(e: Partial<Energy>): Energy {
  const value: Energy = { satiety: 6, earned: 0, fed: 0, updatedAt: Date.now(), ...e }
  fake.kv.put({ key: KEY, value, at: Date.now() })
  return value
}

beforeEach(() => {
  fake.kv.clear()
})

describe('桌宠能量', () => {
  it('首次读取给出初始饱食度', async () => {
    const e = await loadEnergy()
    expect(e.satiety).toBe(6)
    expect(e.earned).toBe(0)
  })

  it('每收一张卡累积能量', async () => {
    await earnEnergy()
    const e = await earnEnergy(2)
    expect(e.earned).toBe(3)
    expect(energyLeft(e)).toBe(3)
  })

  it('饱食度满时喂食失败', async () => {
    seed({ satiety: SATIETY_MAX, earned: 5 })
    const r = await feedOnce()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('full')
  })

  it('没有可用能量时喂食失败', async () => {
    const r = await feedOnce()
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('empty')
  })

  it('喂食消耗一份能量并增加饱食度', async () => {
    seed({ satiety: 6, earned: 2, fed: 1 })
    const r = await feedOnce()
    expect(r.ok).toBe(true)
    expect(r.energy.satiety).toBe(7)
    expect(r.energy.fed).toBe(2)
    expect(energyLeft(r.energy)).toBe(0)
  })

  it('超过一个衰减周期后按整周期扣饱食度', async () => {
    const updatedAt = Date.now() - 2 * DECAY_MS - 1000
    seed({ satiety: 10, updatedAt })

    const e = await loadEnergy()
    expect(e.satiety).toBe(8)
    expect(e.updatedAt).toBe(updatedAt + 2 * DECAY_MS)
  })

  it('剩余能量不会为负，下次衰减时间可计算', () => {
    expect(energyLeft({ satiety: 3, earned: 1, fed: 4, updatedAt: 0 })).toBe(0)
    expect(nextDecayAt({ satiety: 3, earned: 1, fed: 4, updatedAt: 1000 })).toBe(1000 + DECAY_MS)
  })
})
