import { describe, expect, it } from 'vitest'
import { clickLine, timeBucketOf } from './petGreeting'

const at = (hour: number) => new Date(2026, 11, 2, hour, 0, 0)

describe('点击桌宠的问候', () => {
  it('按时段划分', () => {
    expect(timeBucketOf(at(6))).toBe('morning')
    expect(timeBucketOf(at(12))).toBe('noon')
    expect(timeBucketOf(at(15))).toBe('afternoon')
    expect(timeBucketOf(at(20))).toBe('evening')
    expect(timeBucketOf(at(23))).toBe('late')
    expect(timeBucketOf(at(2))).toBe('late')
  })

  it('句子不会太短，也不会连着重复', () => {
    let prev = ''
    for (let i = 0; i < 40; i++) {
      const line = clickLine(at(9))
      expect(line.text.length).toBeGreaterThanOrEqual(15)
      expect(line.text.length).toBeLessThanOrEqual(60)
      expect(line.text).not.toBe(prev)
      prev = line.text
    }
  })

  it('名句带出处，普通句子没有出处', () => {
    let withNote = 0
    for (let i = 0; i < 200; i++) {
      const line = clickLine(at(21))
      if (line.note) {
        withNote += 1
        expect(line.note.length).toBeGreaterThan(0)
      }
    }
    expect(withNote).toBeGreaterThan(0)
    expect(withNote).toBeLessThan(200)
  })
})
