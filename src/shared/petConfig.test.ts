import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PET_CONFIG,
  isMutedNow,
  normalizePetConfig,
  normalizeQuietHours,
  normalizeReminders
} from './petConfig'

describe('normalizePetConfig', () => {
  it('空值回退到默认配置', () => {
    const pet = normalizePetConfig(undefined)
    expect(pet).toMatchObject(DEFAULT_PET_CONFIG)
    expect(pet.quietHours).toEqual(DEFAULT_PET_CONFIG.quietHours)
  })

  it('兼容旧版提醒频率文案', () => {
    expect(normalizeReminders('每天三次')).toBe('high')
    expect(normalizeReminders('每天一次')).toBe('low')
    expect(normalizeReminders('关闭主动提醒')).toBe('off')
    expect(normalizeReminders('不认识的')).toBe('low')
    expect(normalizePetConfig({ reminders: '每天三次' }).reminders).toBe('high')
  })

  it('补全缺失的安静时段与临时静音', () => {
    const pet = normalizePetConfig({ quiet: true, skin: 3 })
    expect(pet.quiet).toBe(true)
    expect(pet.skin).toBe(3)
    expect(pet.mutedUntil).toBeNull()
    expect(pet.quietHours).toEqual({ enabled: false, start: '23:00', end: '08:00' })
  })

  it('丢弃非法时间与未知字段值', () => {
    expect(normalizeQuietHours({ enabled: true, start: '25:00', end: 'later' })).toEqual({
      enabled: true,
      start: '23:00',
      end: '08:00'
    })
    expect(normalizePetConfig({ skin: 99 }).skin).toBe(7)
    expect(normalizePetConfig({ skin: -1 }).skin).toBe(0)
    expect(normalizePetConfig({ mutedUntil: Number.NaN }).mutedUntil).toBeNull()
  })
})

describe('isMutedNow', () => {
  const now = Date.parse('2026-11-30T10:00:00+08:00')

  it('长期静音始终生效', () => {
    expect(isMutedNow({ muted: true, mutedUntil: null }, now)).toBe(true)
  })

  it('临时静音到期后自动恢复', () => {
    expect(isMutedNow({ muted: false, mutedUntil: now + 60_000 }, now)).toBe(true)
    expect(isMutedNow({ muted: false, mutedUntil: now - 1 }, now)).toBe(false)
  })
})
