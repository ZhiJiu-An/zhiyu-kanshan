import { afterEach, describe, expect, it, vi } from 'vitest'

// 计算层不碰真实数据库：kv / cards 全部用桩
vi.mock('@/db', () => ({
  db: {
    kv: { get: async () => undefined, put: async () => undefined },
    cards: { toArray: async () => [] }
  }
}))

import {
  AXES,
  BASE_VOTES,
  MIN_SAMPLE,
  baseOfType,
  computePersona,
  dayKey,
  statusChips,
  type Persona
} from './persona'
import { personaLine, poolNameOf } from './personaCopy'

const NOW = new Date('2026-11-24T10:00:00+08:00').getTime()
const DAY = 24 * 60 * 60 * 1000

type Cards = Parameters<typeof computePersona>[0]['cards']
const cards = (baseId: string, n: number, createdAt = NOW): Cards =>
  Array.from({ length: n }, () => ({ baseId, createdAt })) as Cards

afterEach(() => {
  vi.restoreAllMocks()
})

describe('固定映射与整票计数', () => {
  it('纯技术库得到 ISTJ，四轴各占一端', () => {
    const p = computePersona({ cards: cards('tech', 8), now: NOW })
    expect(p.main?.type).toBe('ISTJ')
    expect(p.main?.axes).toEqual({ EI: 0, SN: 100, TF: 100, JP: 100 })
    expect(p.main?.sample).toBe(MIN_SAMPLE)
  })

  it('教育 / 家庭库得到 ESFJ', () => {
    const p = computePersona({ cards: cards('edu', 8), now: NOW })
    expect(p.main?.type).toBe('ESFJ')
    expect(p.main?.axes).toEqual({ EI: 100, SN: 100, TF: 0, JP: 100 })
  })

  it('收件箱卡片不参与计算', () => {
    const p = computePersona({ cards: [...cards('inbox', 20), ...cards('tech', 8)], now: NOW })
    expect(p.main?.sample).toBe(8)
    expect(p.main?.type).toBe('ISTJ')
  })

  it('全部在收件箱时不生成类型', () => {
    expect(computePersona({ cards: cards('inbox', 30), now: NOW }).main).toBeNull()
  })
})

describe('十六种类型全部可达', () => {
  it('随机权重下能覆盖 ESFJ / ENFJ / ISFJ / INFJ', () => {
    const keys = Object.keys(BASE_VOTES)
    let seed = 12345
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    const seen = new Set<string>()

    for (let i = 0; i < 20000; i++) {
      const w = keys.map(() => -Math.log(1 - rnd() * 0.999))
      const sum = w.reduce((a, b) => a + b, 0)
      const wt = new Map(keys.map((k, j) => [k, w[j] / sum]))

      let type = ''
      for (const a of AXES) {
        let first = 0
        let second = 0
        for (const k of keys) {
          const v = wt.get(k) ?? 0
          if (BASE_VOTES[k as keyof typeof BASE_VOTES][a.key] === a.first) first += v
          else second += v
        }
        type += first > second ? a.first : a.second
      }
      seen.add(type)
    }

    expect(seen.size).toBe(16)
    for (const t of ['ESFJ', 'ENFJ', 'ISFJ', 'INFJ']) expect(seen.has(t)).toBe(true)
  })
})

describe('样本门槛', () => {
  it('少于 8 张不生成类型', () => {
    expect(computePersona({ cards: cards('tech', 7), now: NOW }).main).toBeNull()
  })

  it('满 8 张生成第一版类型', () => {
    expect(computePersona({ cards: cards('tech', 8), now: NOW }).main?.type).toBe('ISTJ')
  })
})

describe('未定轴分级', () => {
  const tieEI: Cards = [...cards('business', 4), ...cards('tech', 4)]

  it('一轴平局仍给四字母类型', () => {
    const p = computePersona({ cards: tieEI, now: NOW })
    expect(p.main?.axes.EI).toBe(50)
    expect(p.main?.undetermined).toEqual(['EI'])
    expect(p.main?.type).toHaveLength(4)
  })

  it('两轴以上平局不给类型', () => {
    const p = computePersona({
      cards: [
        ...cards('business', 2),
        ...cards('tech', 2),
        ...cards('emotion', 2),
        ...cards('humanities', 2)
      ],
      now: NOW
    })
    expect(p.main?.undetermined).toHaveLength(4)
    expect(p.main?.type).toBeNull()
  })

  it('45% 与 55% 属于明确倾向，不算未定', () => {
    const at55 = computePersona({ cards: [...cards('business', 11), ...cards('tech', 9)], now: NOW })
    expect(at55.main?.axes.EI).toBe(55)
    expect(at55.main?.undetermined).not.toContain('EI')

    const at45 = computePersona({ cards: [...cards('business', 9), ...cards('tech', 11)], now: NOW })
    expect(at45.main?.axes.EI).toBe(45)
    expect(at45.main?.undetermined).not.toContain('EI')
  })
})

describe('副人格近 30 天窗口', () => {
  it('近期样本不足时沿用主人格并标记 fallback', () => {
    const old = NOW - 40 * DAY
    const mixed: Cards = [...cards('tech', 35, old), ...cards('business', 5)]
    const p = computePersona({ cards: mixed, now: NOW })
    expect(p.recent?.fallback).toBe(true)
    expect(p.recent?.sample).toBe(5)
    expect(p.recent?.type).toBe(p.main?.type)
  })

  it('近期样本足够时可以直接变化', () => {
    const p = computePersona({ cards: cards('business', 10), now: NOW })
    expect(p.recent?.type).toBe('ESTJ')
  })
})

describe('主人格按天防抖', () => {
  const flip: Cards = [...cards('business', 7), ...cards('tech', 1)]

  it('首次生成不走防抖', () => {
    const prev = computePersona({ cards: cards('tech', 8), now: NOW })
    expect(prev.main?.type).toBe('ISTJ')
    expect(prev.pending).toEqual({})
  })

  it('第一天不切换，同日多次重算只算一天', () => {
    const prev = computePersona({ cards: cards('tech', 8), now: NOW })
    const d1 = computePersona({ cards: flip, prev, now: NOW })
    expect(d1.main?.type).toBe('ISTJ')
    expect(d1.pending.EI).toEqual({ letter: 'E', days: 1, lastDay: dayKey(NOW) })

    const sameDay = computePersona({ cards: flip, prev: d1, now: NOW + 3600_000 })
    expect(sameDay.pending.EI?.days).toBe(1)
  })

  it('连续三天达到阈值后才切换', () => {
    const prev = computePersona({ cards: cards('tech', 8), now: NOW })
    const d1 = computePersona({ cards: flip, prev, now: NOW })
    const d2 = computePersona({ cards: flip, prev: d1, now: NOW + DAY })
    expect(d2.main?.type).toBe('ISTJ')
    expect(d2.pending.EI?.days).toBe(2)

    const d3 = computePersona({ cards: flip, prev: d2, now: NOW + 2 * DAY })
    expect(d3.main?.type).toBe('ESTJ')
    expect(d3.pending).toEqual({})
  })

  it('领先但不足 55% 时保留旧字母且不累计', () => {
    const prev = computePersona({ cards: cards('tech', 8), now: NOW })
    const weak: Cards = [...cards('business', 13), ...cards('tech', 12)]
    const w = computePersona({ cards: weak, prev, now: NOW })
    expect(w.main?.axes.EI).toBe(52)
    expect(w.main?.type).toBe('ISTJ')
    expect(w.pending).toEqual({})
  })
})

describe('单一样本标注', () => {
  it('20 张全在学习库：正常出 INTJ，百分比不被改写', () => {
    const p = computePersona({ cards: cards('learning', 20), now: NOW })
    expect(p.main?.type).toBe('INTJ')
    expect(p.main?.axes).toEqual({ EI: 0, SN: 0, TF: 100, JP: 100 })
    expect(p.singleBase).toBe(true)
    expect(statusChips(p)).toContain('样本单一')
  })
})

describe('状态标签', () => {
  const p = (c: Cards): Persona => computePersona({ cards: c, now: NOW })

  it('观察中由页面标题承担，不出标签', () => {
    expect(statusChips(p(cards('tech', 7)))).toEqual([])
    expect(statusChips(null)).toEqual([])
  })

  it('单一知识库标注样本单一', () => {
    expect(statusChips(p(cards('tech', 8)))).toEqual(['样本单一', '近期一致'])
  })

  it('一轴未定与两轴以上未定', () => {
    expect(statusChips(p([...cards('business', 4), ...cards('tech', 4)]))).toEqual([
      '1 轴未定',
      '近期一致'
    ])
    expect(
      statusChips(
        p([
          ...cards('business', 2),
          ...cards('tech', 2),
          ...cards('emotion', 2),
          ...cards('humanities', 2)
        ])
      )
    ).toEqual(['两轴以上未定'])
  })

  it('切换中与近期样本不足', () => {
    const prev = p(cards('tech', 8))
    const flip: Cards = [...cards('business', 7), ...cards('tech', 1)]
    expect(statusChips(computePersona({ cards: flip, prev, now: NOW }))).toContain(
      '倾向变化中，暂不切换'
    )

    const old = NOW - 40 * DAY
    expect(statusChips(p([...cards('tech', 35, old), ...cards('business', 5)]))).toEqual([
      '近期样本不足，先沿用主人格'
    ])
  })
})

describe('气泡文案', () => {
  const persona = (mainType: string, recentType: string): Persona => ({
    main: { type: mainType, axes: { EI: 70, SN: 60, TF: 58, JP: 66 }, sample: 20, undetermined: [] },
    recent: { type: recentType, axes: { EI: 60, SN: 60, TF: 55, JP: 60 }, sample: 10, undetermined: [] },
    pending: {},
    singleBase: false,
    updatedAt: 0
  })

  it('锚点类型走专属文案', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(personaLine(persona('ISTJ', 'ISTJ'))).toBe('我记着呢')
    expect(poolNameOf('ISTJ')).toBe('type:ISTJ')
  })

  it('混合类型回落到气质组', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(personaLine(persona('INFJ', 'INFJ'))).toBe('我懂你的意思')
    expect(poolNameOf('INFJ')).toBe('group:NF')
    expect(poolNameOf('ISFP')).toBe('group:SP')
  })

  it('没有人格时回落通用池', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(personaLine(null)).toBe('嗯？')
  })

  it('主副人格不同才出「最近」句', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    expect(personaLine(persona('ISTJ', 'ENFP'))).toBe('最近你在看关系的话题，我说话软了一点')
    expect(personaLine(persona('ISTJ', 'ISTJ'))).toBe('我记着呢')
  })

  it('锚点类型可以反查知识库', () => {
    expect(baseOfType('ESFJ')).toBe('edu')
    expect(baseOfType('INFJ')).toBeNull()
  })
})
