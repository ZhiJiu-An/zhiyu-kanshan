import { describe, expect, it } from 'vitest'
import type { GlobalSearchItem, KnowledgeCard } from '@shared/types'
import { buildAugmentBlock, cardReference, toWebSnippet, toggleCardRef, webReference } from './chatAugment'

const card = (p: Partial<KnowledgeCard> = {}): KnowledgeCard => ({
  id: 'k1',
  title: '注意力机制',
  conclusion: '先看查询与键的相似度',
  points: ['点一', '点二', '点三', '点四'],
  excerpt: '',
  source: {
    author: '',
    platform: 'zhihu',
    url: 'https://z.cn/a',
    snapshot: { voteUp: 0, comment: 0, savedAt: 1 }
  },
  baseId: 'tech',
  tags: [],
  note: '',
  confidence: 1,
  originalAlive: true,
  createdAt: 1,
  updatedAt: 1,
  ...p
})

const webItem = (p: Partial<GlobalSearchItem> = {}): GlobalSearchItem => ({
  Title: '新模型发布',
  Url: 'https://example.com/a',
  Summary: '一段摘要',
  SiteName: 'example.com',
  ...p
})

describe('buildAugmentBlock', () => {
  it('只有知识卡时输出知识卡段，不带全网段', () => {
    const block = buildAugmentBlock([card()], [])
    expect(block).toContain('【知识卡】')
    expect(block).not.toContain('【全网资料】')
    expect(block).toContain('标题：注意力机制')
    expect(block).toContain('结论：先看查询与键的相似度')
  })

  it('只有网页时输出全网段，不带知识卡段', () => {
    const block = buildAugmentBlock([], [toWebSnippet(webItem())])
    expect(block).toContain('【全网资料】')
    expect(block).not.toContain('【知识卡】')
    expect(block).toContain('站点：example.com')
  })

  it('两者皆空返回 null', () => {
    expect(buildAugmentBlock([], [])).toBeNull()
    expect(buildAugmentBlock([card({ title: '' })], [])).toBeNull()
  })

  it('空字段整行跳过，不留空占位', () => {
    const block = buildAugmentBlock([card({ conclusion: '' })], []) ?? ''
    expect(block).not.toContain('结论：')
    expect(block).toContain('标题：注意力机制')
  })

  it('把换行与连续空白压成空格', () => {
    const block = buildAugmentBlock([card({ title: '第一行\n第二行   第三行' })], []) ?? ''
    expect(block).toContain('标题：第一行 第二行 第三行')
    expect(block).not.toContain('\n- 标题：第一行\n第二行')
  })

  it('要点只取前 3 条并逐条截断到固定长度', () => {
    const long = '很长的要点'.repeat(40)
    const block = buildAugmentBlock([card({ points: [long, long, long, '第四条'] })], []) ?? ''
    expect(block).not.toContain('第四条')
    const pointsText = (block.split('要点：')[1] ?? '').split('；')[0]
    const points = pointsText.split(' / ')
    expect(points).toHaveLength(3)
    for (const p of points) expect(Array.from(p).length).toBeLessThanOrEqual(60)
    expect(block).not.toContain(long)
  })

  it('网页摘要截断到 200 字以内', () => {
    const longSummary = '摘要内容'.repeat(100)
    const block = buildAugmentBlock([], [toWebSnippet(webItem({ Summary: longSummary }))]) ?? ''
    const summary = block.split('摘要：')[1]?.split('；')[0] ?? ''
    expect(Array.from(summary).length).toBeLessThanOrEqual(200)
    expect(block).not.toContain(longSummary)
  })

  it('超过 3 张卡只保留前 3 张', () => {
    const cards = ['一', '二', '三', '四'].map((t, i) => card({ id: `k${i}`, title: `卡${t}` }))
    const block = buildAugmentBlock(cards, []) ?? ''
    expect(block).toContain('卡三')
    expect(block).not.toContain('卡四')
  })
})

describe('引用选择', () => {
  it('未选时追加到末尾', () => {
    expect(toggleCardRef(['k1'], 'k2')).toEqual(['k1', 'k2'])
  })

  it('已选时移除，不受上限影响', () => {
    expect(toggleCardRef(['k1', 'k2', 'k3'], 'k2')).toEqual(['k1', 'k3'])
  })

  it('已满 3 张时新增返回 null', () => {
    expect(toggleCardRef(['k1', 'k2', 'k3'], 'k4')).toBeNull()
  })
})

describe('参考条目与请求块一致', () => {
  it('卡标题在块里与参考里是同一个值', () => {
    const longTitle = '标'.repeat(100)
    const c = card({ title: longTitle })
    const block = buildAugmentBlock([c], []) ?? ''
    const ref = cardReference(c)

    expect(block).toContain(`标题：${ref.title}`)
    expect(Array.from(ref.title).length).toBeLessThanOrEqual(60)
    expect(ref.kind).toBe('card')
    expect(ref.id).toBe(c.id)
    expect(ref.url).toBe('https://z.cn/a')
  })

  it('网页标题与站点在块里和参考里一致', () => {
    const snippet = toWebSnippet(webItem({ Title: '推'.repeat(120) }))
    const block = buildAugmentBlock([], [snippet]) ?? ''
    const ref = webReference(snippet)

    expect(block).toContain(`标题：${ref.title}`)
    expect(ref.kind).toBe('web')
    expect(ref.site).toBe('example.com')
    expect(ref.url).toBe('https://example.com/a')
    expect(Array.from(ref.title).length).toBeLessThanOrEqual(80)
  })
})
