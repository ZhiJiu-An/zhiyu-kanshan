import { describe, expect, it } from 'vitest'
import type { Persona } from './persona'
import type { PersonaVoiceSetting } from './personaVoice'
import { composeVoice, resolveVoice, voiceSystemPrompt, VOICE_CONSTRAINTS } from './personaPrompt'

const persona = (over: Partial<Persona['main']> = {}, sample = 12): Persona => ({
  main: {
    type: 'ISTJ',
    axes: { EI: 80, SN: 70, TF: 60, JP: 75 },
    sample,
    undetermined: [],
    ...over
  },
  recent: null,
  pending: {},
  singleBase: false,
  updatedAt: 1
})

const custom = (style: string, avoid = ''): PersonaVoiceSetting => ({
  source: 'custom',
  style,
  avoid,
  updatedAt: 1
})

describe('resolveVoice', () => {
  it('自定义优先于养成', () => {
    expect(resolveVoice(custom('短句'), persona()).source).toBe('custom')
  })

  it('自定义有来源但没有内容时回落', () => {
    expect(resolveVoice(custom('  '), persona()).source).toBe('cultivated')
    expect(resolveVoice(custom('  '), null).source).toBe('baseline')
  })

  it('样本不足走基线', () => {
    expect(resolveVoice(null, persona({}, 5)).source).toBe('baseline')
    expect(resolveVoice(null, null).source).toBe('baseline')
  })

  it('样本达标走养成', () => {
    const r = resolveVoice(null, persona())
    expect(r.source).toBe('cultivated')
    expect(r.reason).toContain('ISTJ')
  })
})

describe('composeVoice', () => {
  it('同一输入两次输出逐字相同', () => {
    const a = composeVoice('cultivated', persona(), null)
    const b = composeVoice('cultivated', persona(), null)
    expect(a).toEqual(b)
  })

  it('养成来源包含四轴短句且跳过未定轴', () => {
    const p = persona({ undetermined: ['EI'] })
    const { text } = composeVoice('cultivated', p, null)
    expect(text).toContain('讲具体的事')
    expect(text).toContain('先把道理讲明白')
    expect(text).not.toContain('想到就说')
    expect(text).not.toContain('先想清楚再开口')
  })

  it('自定义来源含风格与不要做，不含四轴描述', () => {
    const { text } = composeVoice('custom', persona(), custom('像朋友聊天', '别列清单'))
    expect(text).toContain('像朋友聊天')
    expect(text).toContain('别列清单')
    expect(text).not.toContain('讲具体的事')
  })

  it('三条示例句随来源变化', () => {
    const a = composeVoice('baseline', null, null)
    const b = composeVoice('custom', null, custom('先想再说'))
    expect(a.examples).toHaveLength(3)
    expect(b.examples).toHaveLength(3)
    expect(a.examples).not.toEqual(b.examples)
  })
})

describe('voiceSystemPrompt', () => {
  it.each([
    ['baseline', null, null],
    ['cultivated', persona(), null],
    ['custom', persona(), custom('短句，别绕')]
  ] as const)('%s 来源都带三条约束', (_name, p, s) => {
    const text = voiceSystemPrompt(s, p)
    for (const c of VOICE_CONSTRAINTS) expect(text).toContain(c)
    expect(text).toContain('看山')
  })

  it('自定义内容出现在最终提示词里', () => {
    const text = voiceSystemPrompt(custom('像同事说话', '不要总结'), persona())
    expect(text).toContain('像同事说话')
    expect(text).toContain('不要总结')
    expect(text).not.toContain('讲具体的事')
  })
})