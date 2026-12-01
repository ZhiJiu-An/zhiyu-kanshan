import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTtlCache } from './ttlCache'

afterEach(() => {
  vi.useRealTimers()
})

describe('createTtlCache', () => {
  it('同 key 并发只调用一次 loader', async () => {
    const cache = createTtlCache<string>(60_000)
    let calls = 0
    const loader = async () => {
      calls += 1
      await Promise.resolve()
      return 'v'
    }

    const [a, b] = await Promise.all([cache.get('k', loader), cache.get('k', loader)])

    expect(calls).toBe(1)
    expect(a.value).toBe('v')
    expect(b.value).toBe('v')
    expect(a.cached).toBe(false)
    expect(b.cached).toBe(false)
    expect(a.at).toBe(b.at)
  })

  it('TTL 内命中缓存并保留首次拉取时间，过期后重新加载', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    const cache = createTtlCache<number>(1000)
    let calls = 0
    const loader = async () => {
      calls += 1
      return calls
    }

    const t0 = Date.now()
    const first = await cache.get('k', loader)
    expect(first).toEqual({ value: 1, at: t0, cached: false })

    vi.advanceTimersByTime(500)
    const hit = await cache.get('k', loader)
    expect(hit).toEqual({ value: 1, at: t0, cached: true })
    expect(calls).toBe(1)

    vi.advanceTimersByTime(600)
    const fresh = await cache.get('k', loader)
    expect(fresh.value).toBe(2)
    expect(fresh.cached).toBe(false)
    expect(calls).toBe(2)
  })

  it('loader 抛错不写缓存，下次调用会重试', async () => {
    const cache = createTtlCache<string>(60_000)
    const loader = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValue('ok')

    await expect(cache.get('k', loader)).rejects.toThrow('boom')

    const res = await cache.get('k', loader)
    expect(res.cached).toBe(false)
    expect(res.value).toBe('ok')
    expect(loader).toHaveBeenCalledTimes(2)
  })
})
