import { describe, expect, it } from 'vitest'
import { DISCOVER_THEMES, themeCover, themeName, themeOf } from './bridge'

const BASE_TO_THEME: Record<string, string> = {
  learning: 'growth',
  humanities: 'growth',
  tech: 'tech',
  product: 'tech',
  life: 'life',
  emotion: 'life',
  business: 'society',
  edu: 'society'
}

describe('发现页 4 主题映射', () => {
  it('8 个后端分类各自落到唯一主题', () => {
    for (const [topic, theme] of Object.entries(BASE_TO_THEME)) {
      expect(themeOf(topic)).toBe(theme)
    }
  })

  it('other 与未知分类不进入任何主题', () => {
    expect(themeOf('other')).toBeNull()
    expect(themeOf(undefined)).toBeNull()
    expect(themeOf('unknown')).toBeNull()
  })

  it('主题顺序、中文名与封面色稳定', () => {
    expect(DISCOVER_THEMES.map((t) => t.id)).toEqual(['growth', 'tech', 'life', 'society'])
    expect(themeName('growth')).toBe('认知成长')
    expect(themeName('society')).toBe('社会观察')
    expect(themeName(null)).toBe('其他')
    expect(themeCover('life')).toBe('nature')
    expect(themeCover('society')).toBe('books')
    expect(themeCover(null)).toBe('space')
  })
})
