import { describe, expect, it } from 'vitest'
import { shouldCelebrate } from './petCelebrate'

describe('升级庆祝', () => {
  it('首次运行没有记录时不庆祝', () => {
    expect(shouldCelebrate(null, 3)).toBe(false)
    expect(shouldCelebrate(undefined, 3)).toBe(false)
  })

  it('等级没变或回退时不庆祝', () => {
    expect(shouldCelebrate(3, 3)).toBe(false)
    expect(shouldCelebrate(3, 2)).toBe(false)
  })

  it('等级上涨时庆祝一次', () => {
    expect(shouldCelebrate(2, 3)).toBe(true)
    expect(shouldCelebrate(1, 5)).toBe(true)
  })

  it('脏数据不触发', () => {
    expect(shouldCelebrate(Number.NaN, 3)).toBe(false)
    expect(shouldCelebrate(2, Number.NaN)).toBe(false)
  })
})
