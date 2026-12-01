/**
 * 进程内 TTL 缓存 + 同 key 单飞。
 * 主进程与 vite 开发中间件共用：缓存窗口内不再打上游，并发请求共享同一次加载。
 * 加载失败不写入缓存，下一次调用会重新尝试。
 */

export interface TtlCacheResult<T> {
  value: T
  /** 该值首次成功拉取的时间戳（毫秒），缓存命中时保持不变 */
  at: number
  /** 本次是否命中缓存 */
  cached: boolean
}

export interface TtlCache<T> {
  get: (key: string, loader: () => Promise<T>) => Promise<TtlCacheResult<T>>
  clear: () => void
}

interface Slot<T> {
  value: T
  at: number
  expiresAt: number
}

export function createTtlCache<T>(ttlMs: number): TtlCache<T> {
  const slots = new Map<string, Slot<T>>()
  const inflight = new Map<string, Promise<TtlCacheResult<T>>>()

  return {
    async get(key, loader) {
      const now = Date.now()
      const hit = slots.get(key)
      if (hit && hit.expiresAt > now) {
        return { value: hit.value, at: hit.at, cached: true }
      }

      const running = inflight.get(key)
      if (running) return running

      const task = (async () => {
        try {
          const value = await loader()
          const at = Date.now()
          slots.set(key, { value, at, expiresAt: at + ttlMs })
          return { value, at, cached: false }
        } finally {
          inflight.delete(key)
        }
      })()
      inflight.set(key, task)
      return task
    },
    clear() {
      slots.clear()
    }
  }
}
