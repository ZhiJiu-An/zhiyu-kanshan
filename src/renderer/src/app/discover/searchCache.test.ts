import { describe, expect, it } from 'vitest'
import { SEARCH_TTL_MS, SearchCache } from './searchCache'

describe('检索缓存', () => {
  it('10 分钟内命中缓存，不重复请求', async () => {
    let clock = 0
    let calls = 0
    const cache = new SearchCache(SEARCH_TTL_MS, () => clock)
    const load = async () => {
      calls += 1
      return { items: [calls] }
    }

    expect(await cache.get('zhihu', '好奇心', load)).toEqual({ items: [1] })
    clock += SEARCH_TTL_MS - 1
    expect(await cache.get('zhihu', '好奇心', load)).toEqual({ items: [1] })
    expect(calls).toBe(1)
  })

  it('超过 10 分钟重新请求', async () => {
    let clock = 0
    let calls = 0
    const cache = new SearchCache(SEARCH_TTL_MS, () => clock)

    await cache.get('global', '芯片', async () => ++calls)
    clock += SEARCH_TTL_MS
    expect(await cache.get('global', '芯片', async () => ++calls)).toBe(2)
    expect(calls).toBe(2)
  })

  it('scope 与 query 不同时互不命中', async () => {
    let calls = 0
    const cache = new SearchCache()
    const load = async () => ++calls

    await cache.get('zhihu', 'AI', load)
    await cache.get('global', 'AI', load)
    await cache.get('zhihu', '机器人', load)
    expect(calls).toBe(3)
  })
})
