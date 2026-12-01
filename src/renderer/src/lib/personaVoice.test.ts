import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  type Row = { key: string; value: unknown; at: number }
  const rows = new Map<string, Row>()
  return {
    kv: {
      async get(key: string) {
        return rows.get(key)
      },
      async put(row: Row) {
        rows.set(row.key, row)
      },
      async delete(key: string) {
        rows.delete(key)
      },
      async clear() {
        rows.clear()
      }
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import {
  AVOID_MAX,
  VOICE_KEY,
  loadPersonaVoice,
  normalizeCustom,
  savePersonaVoice,
  STYLE_MAX
} from './personaVoice'

beforeEach(async () => {
  await fake.kv.clear()
})

describe('normalizeCustom', () => {
  it('去掉首尾空白并折叠空行与多余空格', () => {
    const r = normalizeCustom('  先想再说\n\n\n  少用术语  \n', '  别列清单 ')
    expect(r.style).toBe('先想再说\n少用术语')
    expect(r.avoid).toBe('别列清单')
    expect(r.truncated).toBe(false)
  })

  it('只有空白时返回空串', () => {
    expect(normalizeCustom(' \n\n ', '\t')).toEqual({ style: '', avoid: '', truncated: false })
  })

  it('恰好等于上限不标记截断', () => {
    const r = normalizeCustom('字'.repeat(STYLE_MAX), '禁'.repeat(AVOID_MAX))
    expect(Array.from(r.style)).toHaveLength(STYLE_MAX)
    expect(r.truncated).toBe(false)
  })

  it('超长按码点截断并标记', () => {
    const r = normalizeCustom('字'.repeat(STYLE_MAX + 10), '禁'.repeat(AVOID_MAX + 5))
    expect(Array.from(r.style)).toHaveLength(STYLE_MAX)
    expect(Array.from(r.avoid)).toHaveLength(AVOID_MAX)
    expect(r.truncated).toBe(true)
  })

  it('emoji 不会被截成半截码点', () => {
    const r = normalizeCustom('🙂'.repeat(STYLE_MAX + 1), '')
    expect(r.style.endsWith('🙂')).toBe(true)
    expect(Array.from(r.style)).toHaveLength(STYLE_MAX)
  })
})

describe('savePersonaVoice / loadPersonaVoice', () => {
  it('空库读取返回 null', async () => {
    expect(await loadPersonaVoice()).toBeNull()
  })

  it('保存后能原样读回', async () => {
    const { setting, truncated } = await savePersonaVoice({
      source: 'custom',
      style: '短句，像朋友聊天',
      avoid: '不要总结'
    })
    expect(truncated).toBe(false)
    expect(setting?.source).toBe('custom')
    const loaded = await loadPersonaVoice()
    expect(loaded?.style).toBe('短句，像朋友聊天')
    expect(loaded?.avoid).toBe('不要总结')
    expect(loaded?.updatedAt).toBeGreaterThan(0)
  })

  it('自定义内容全空白时删除记录并回落', async () => {
    await savePersonaVoice({ source: 'custom', style: '有内容', avoid: '' })
    const r = await savePersonaVoice({ source: 'custom', style: '   ', avoid: '\n' })
    expect(r.setting).toBeNull()
    expect(await loadPersonaVoice()).toBeNull()
  })

  it('切换回养成时保留自定义文本但来源为 cultivated', async () => {
    await savePersonaVoice({ source: 'cultivated', style: '短句', avoid: '' })
    const loaded = await loadPersonaVoice()
    expect(loaded?.source).toBe('cultivated')
    expect(loaded?.style).toBe('短句')
  })

  it('写入的是白名单键名', async () => {
    await savePersonaVoice({ source: 'custom', style: '短句', avoid: '' })
    expect(await fake.kv.get(VOICE_KEY)).toBeTruthy()
  })
})