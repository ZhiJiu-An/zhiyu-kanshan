/**
 * 发现页检索缓存：同一 `scope + query` 在 10 分钟内只真正请求一次。
 *
 * 纯内存缓存，刷新即失效；目的是减少重复额度消耗，不改变接口语义。
 * `now` 可注入，方便单测验证过期重取。
 */
export const SEARCH_TTL_MS = 10 * 60_000

export class SearchCache {
  private store = new Map<string, { at: number; value: unknown }>()

  constructor(
    private readonly ttlMs = SEARCH_TTL_MS,
    private readonly now: () => number = Date.now
  ) {}

  async get<T>(scope: string, query: string, load: () => Promise<T>): Promise<T> {
    const key = `${scope}:${query.trim()}`
    const hit = this.store.get(key)
    if (hit && this.now() - hit.at < this.ttlMs) return hit.value as T

    const value = await load()
    // 演示/兜底结果不进缓存，避免接口恢复后十分钟内仍看到快照
    if ((value as { demo?: boolean } | null)?.demo !== true) {
      this.store.set(key, { at: this.now(), value })
    }
    return value
  }

  clear(): void {
    this.store.clear()
  }
}

export const searchCache = new SearchCache()
