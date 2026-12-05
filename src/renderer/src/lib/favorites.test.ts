import type { FavoriteItem } from '@shared/types'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const fake = vi.hoisted(() => {
  const rows = new Map<string, any>()
  let puts = 0
  return {
    kv: {
      async get(key: string) {
        return rows.get(key)
      },
      async put(row: any) {
        puts += 1
        rows.set(String(row.key), row)
      },
      clear() {
        rows.clear()
        puts = 0
      },
      putCount() {
        return puts
      }
    }
  }
})

vi.mock('@/db', () => ({ db: fake }))

import { classifyFavorites, FAVORITES_CATEGORY_KEY, mergeFavoriteFolders } from './favorites'

/** 造一条字段完整的收藏，避免测试里到处补空字段 */
function favorite(Url: string, FavTime: number): FavoriteItem {
  return {
    ContentType: 'answer',
    Url,
    CreatedAt: 0,
    FavTime,
    LikeCount: 0,
    CommentCount: 0,
    FavoriteCount: 0,
    Title: Url,
    Summary: '',
    Favlists: [],
    Author: { Name: '知乎用户', UrlToken: '1', Url: '', Gender: 0, Headline: '' }
  }
}

beforeEach(() => {
  fake.kv.clear()
  vi.unstubAllGlobals()
})

describe('收藏夹合并', () => {
  it('同一 URL 只保留首次出现的收藏夹', () => {
    const rows = mergeFavoriteFolders([
      {
        folder: '机器学习',
        items: [favorite('https://zhihu.com/a', 100), favorite('https://zhihu.com/b', 300)]
      },
      {
        folder: '产品设计',
        items: [favorite('https://zhihu.com/b', 300), favorite('https://zhihu.com/c', 200)]
      }
    ])

    expect(rows.map((r) => [r.Url, r.Folder])).toEqual([
      ['https://zhihu.com/b', '机器学习'],
      ['https://zhihu.com/c', '产品设计'],
      ['https://zhihu.com/a', '机器学习']
    ])
  })

  it('按收藏时间倒序，跳过没有 URL 的条目', () => {
    const rows = mergeFavoriteFolders([
      { folder: '默认收藏夹', items: [favorite('https://zhihu.com/old', 10), favorite('', 999)] }
    ])

    expect(rows).toHaveLength(1)
    expect(rows[0].Url).toBe('https://zhihu.com/old')
  })
})

describe('知乎收藏分类缓存', () => {
  it('首次同步归类并写入 URL 与分类', async () => {
    const classify = vi.fn(async () => ({ baseId: 'tech', confidence: 0.9, tags: [] }))
    vi.stubGlobal('window', { api: { classify } })

    const map = await classifyFavorites([
      { Url: 'https://zhihu.com/a', Title: '前端', Summary: 'React 教程' }
    ])

    expect(classify).toHaveBeenCalledTimes(1)
    expect(map['https://zhihu.com/a']).toBe('tech')
    const row = await fake.kv.get(FAVORITES_CATEGORY_KEY)
    expect(row.value).toEqual({ 'https://zhihu.com/a': 'tech' })
  })

  it('缓存命中时不重复调用归类', async () => {
    await fake.kv.put({
      key: FAVORITES_CATEGORY_KEY,
      value: { 'https://zhihu.com/a': 'life' },
      at: 1
    })
    const classify = vi.fn(async () => ({ baseId: 'tech', confidence: 0.9, tags: [] }))
    vi.stubGlobal('window', { api: { classify } })

    const map = await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '旧收藏' }])

    expect(classify).not.toHaveBeenCalled()
    expect(map['https://zhihu.com/a']).toBe('life')
  })

  it('只为新 URL 补归类', async () => {
    await fake.kv.put({
      key: FAVORITES_CATEGORY_KEY,
      value: { 'https://zhihu.com/a': 'tech' },
      at: 1
    })
    const classify = vi.fn(async () => ({ baseId: 'business', confidence: 0.8, tags: [] }))
    vi.stubGlobal('window', { api: { classify } })

    const map = await classifyFavorites([
      { Url: 'https://zhihu.com/a', Title: '已有' },
      { Url: 'https://zhihu.com/b', Title: '新增' }
    ])

    expect(classify).toHaveBeenCalledTimes(1)
    expect(map).toEqual({ 'https://zhihu.com/a': 'tech', 'https://zhihu.com/b': 'business' })
  })

  it('归类失败不写缓存，下次同步重试', async () => {
    const classify = vi.fn(async () => {
      throw new Error('classify failed')
    })
    vi.stubGlobal('window', { api: { classify } })

    const first = await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '失败' }])
    expect(first['https://zhihu.com/a']).toBeUndefined()
    expect(await fake.kv.get(FAVORITES_CATEGORY_KEY)).toBeUndefined()

    const second = await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '失败' }])
    expect(second['https://zhihu.com/a']).toBeUndefined()
    expect(classify).toHaveBeenCalledTimes(2)
  })

  it('归类恢复后再次同步可补上分类', async () => {
    const classify = vi
      .fn()
      .mockRejectedValueOnce(new Error('classify failed'))
      .mockResolvedValueOnce({ baseId: 'tech', confidence: 0.9, tags: [] })
    vi.stubGlobal('window', { api: { classify } })

    const first = await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '失败' }])
    expect(first['https://zhihu.com/a']).toBeUndefined()

    const second = await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '恢复' }])
    expect(second['https://zhihu.com/a']).toBe('tech')
  })

  it('缓存只保存 URL 与分类，不保存标题和摘要', async () => {
    const classify = vi.fn(async () => ({ baseId: 'humanities', confidence: 0.7, tags: [] }))
    vi.stubGlobal('window', { api: { classify } })

    await classifyFavorites([{ Url: 'https://zhihu.com/a', Title: '标题正文', Summary: '摘要正文' }])

    const row = await fake.kv.get(FAVORITES_CATEGORY_KEY)
    expect(row.value).toEqual({ 'https://zhihu.com/a': 'humanities' })
    expect(JSON.stringify(row.value)).not.toContain('标题正文')
    expect(JSON.stringify(row.value)).not.toContain('摘要正文')
  })

  it('一次同步多条新收藏只在结束时写一次缓存', async () => {
    const classify = vi.fn(async () => ({ baseId: 'tech', confidence: 0.9, tags: [] }))
    vi.stubGlobal('window', { api: { classify } })

    const map = await classifyFavorites([
      { Url: 'https://zhihu.com/a', Title: 'a' },
      { Url: 'https://zhihu.com/b', Title: 'b' },
      { Url: 'https://zhihu.com/c', Title: 'c' }
    ])

    expect(Object.keys(map)).toHaveLength(3)
    expect(classify).toHaveBeenCalledTimes(3)
    expect(fake.kv.putCount()).toBe(1)
  })
})
