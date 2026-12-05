import { describe, expect, it } from 'vitest'
import { DISCOVER_THEMES, themeCover, themeName, themeOf, toUiCard } from './bridge'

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

describe('知识卡日期', () => {
  it('按本地时区展示，跨 UTC 日界不会错一天', () => {
    const createdAt = new Date(2026, 0, 2, 0, 30).getTime()
    const card = toUiCard({
      id: 'c1',
      title: '本地日期',
      conclusion: '结论',
      points: [],
      excerpt: '',
      source: {
        author: '',
        platform: 'web',
        url: 'https://example.com/a',
        siteName: 'example.com',
        snapshot: { voteUp: 0, comment: 0, savedAt: createdAt }
      },
      baseId: 'tech',
      tags: [],
      note: '',
      confidence: 0.9,
      originalAlive: true,
      createdAt,
      updatedAt: createdAt
    })
    expect(card.date).toBe('2026-01-02')
  })
})
