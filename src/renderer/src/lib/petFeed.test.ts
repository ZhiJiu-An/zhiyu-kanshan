import { describe, expect, it } from 'vitest'
import type { HotItem } from '@shared/types'
import {
  chooseNext,
  emptyPrefs,
  markDisliked,
  normalizePrefs,
  sourceKeyOf,
  SOURCE_COOLDOWN_MS
} from './petFeedPick'

const now = new Date(2026, 10, 30, 12, 0, 0, 0).getTime()

const item = (n: number, topic: string, host = 'www.zhihu.com'): HotItem => ({
  Title: `标题 ${n}`,
  Url: `https://${host}/q/${n}`,
  ThumbnailUrl: '',
  Summary: '',
  topic
})

const pick = (items: HotItem[], extra: Partial<Parameters<typeof chooseNext>[0]> = {}) =>
  chooseNext({
    items,
    seen: [],
    prefs: emptyPrefs(),
    anchorBase: null,
    anchorType: null,
    topBase: null,
    now,
    random: () => 0,
    ...extra
  })

describe('桌宠推荐理由', () => {
  it('有主人格锚点时，只从锚点知识库里挑并给理由', () => {
    const r = pick([item(1, 'emotion'), item(2, 'tech')], { anchorBase: 'tech', anchorType: 'INTJ' })
    expect(r?.item.topic).toBe('tech')
    expect(r?.reason).toContain('INTJ')
    expect(r?.reason).toContain('技术 / 编程')
  })

  it('没有锚点但有最近集中知识库时，按它挑并给理由', () => {
    const r = pick([item(1, 'tech'), item(2, 'life')], { topBase: 'life' })
    expect(r?.item.topic).toBe('life')
    expect(r?.reason).toContain('生活 / 健康')
  })

  it('没有任何偏好证据时，只挑不解释', () => {
    const r = pick([item(1, 'tech')])
    expect(r?.item.topic).toBe('tech')
    expect(r?.reason).toBeUndefined()
  })

  it('锚点与最近集中库都不在候选里时，退回随机且不硬造理由', () => {
    const r = pick([item(1, 'tech')], { anchorBase: 'emotion', anchorType: 'INFP', topBase: 'life' })
    expect(r?.item.topic).toBe('tech')
    expect(r?.reason).toBeUndefined()
  })
})

describe('不喜欢与来源冷却', () => {
  it('明确不喜欢的条目会被排除', () => {
    const prefs = markDisliked(emptyPrefs(), item(1, 'tech'), now)
    const r = pick([item(1, 'tech'), item(2, 'tech')], { prefs })
    expect(r?.item.Url).toBe('https://www.zhihu.com/q/2')
  })

  it('同一来源冷却 7 天，但只降权：有替代就先避开', () => {
    const prefs = markDisliked(emptyPrefs(), item(1, 'tech'), now)
    const r = pick([item(1, 'tech'), item(2, 'life')], { prefs, random: () => 0 })
    expect(r?.item.topic).toBe('life')

    // 冷却过期后不再降权
    const later = pick([item(1, 'tech')], { prefs, now: now + SOURCE_COOLDOWN_MS + 1 })
    expect(later?.item.topic).toBe('tech')
  })

  it('全都讨厌过时仍会给出兜底候选，避免永远不说话', () => {
    const prefs = markDisliked(markDisliked(emptyPrefs(), item(1, 'tech'), now), item(2, 'life'), now)
    const r = pick([item(1, 'tech'), item(2, 'life')], { prefs })
    expect(r).not.toBeNull()
  })

  it('已读全用完时清空已读重新挑', () => {
    const r = pick([item(1, 'tech')], { seen: ['https://www.zhihu.com/q/1'] })
    expect(r?.item.Url).toBe('https://www.zhihu.com/q/1')
  })

  it('没有站点信息时按分类记来源', () => {
    expect(sourceKeyOf(item(1, 'tech'))).toBe('topic:tech')
  })

  it('偏好结构损坏时归一为空', () => {
    expect(normalizePrefs(null)).toEqual(emptyPrefs())
    expect(normalizePrefs({ ids: [1, 'a'], sources: [{ key: 'x' }] })).toEqual({ ids: ['a'], sources: [] })
  })
})
