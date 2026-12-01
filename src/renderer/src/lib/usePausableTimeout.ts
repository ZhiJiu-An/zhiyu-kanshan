import { useCallback, useEffect, useMemo, useRef } from 'react'

export interface PausableTimer {
  /** 开始（或替换）一个可暂停的倒计时 */
  start: (ms: number, onTimeout: () => void) => void
  /** 悬停时暂停，保留剩余时间 */
  pause: () => void
  /** 移开后接着走 */
  resume: () => void
  cancel: () => void
}

/**
 * 可暂停的 setTimeout：气泡在鼠标悬停时不应自动收起，
 * 移开后再用剩余时间继续倒计时，而不是重新计时。
 */
export function usePausableTimeout(): PausableTimer {
  const callback = useRef<(() => void) | null>(null)
  const remaining = useRef(0)
  const startedAt = useRef(0)
  const handle = useRef<number | null>(null)
  const running = useRef(false)

  const clear = useCallback(() => {
    if (handle.current != null) window.clearTimeout(handle.current)
    handle.current = null
    running.current = false
  }, [])

  const fire = useCallback(() => {
    const fn = callback.current
    clear()
    callback.current = null
    fn?.()
  }, [clear])

  const start = useCallback(
    (ms: number, onTimeout: () => void) => {
      clear()
      callback.current = onTimeout
      remaining.current = Math.max(0, ms)
      startedAt.current = Date.now()
      running.current = true
      handle.current = window.setTimeout(fire, remaining.current)
    },
    [clear, fire]
  )

  const pause = useCallback(() => {
    if (!running.current) return
    remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current))
    clear()
  }, [clear])

  const resume = useCallback(() => {
    if (running.current || !callback.current) return
    startedAt.current = Date.now()
    running.current = true
    handle.current = window.setTimeout(fire, remaining.current)
  }, [fire])

  const cancel = useCallback(() => {
    clear()
    callback.current = null
  }, [clear])

  useEffect(() => cancel, [cancel])

  // 返回稳定引用，避免调用方把 effect 依赖写成 hold 时反复重建
  return useMemo(() => ({ start, pause, resume, cancel }), [start, pause, resume, cancel])
}
