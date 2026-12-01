/**
 * 把未捕获的渲染层异常转给主进程日志。
 * ErrorBoundary 只能拦住渲染期间抛出的错误；
 * 事件回调、Promise 里的异常要靠这里兜住。
 */
export function installErrorReporting(scope: string): void {
  window.addEventListener('error', (e) => {
    const err = e.error instanceof Error ? e.error : null
    void window.api
      ?.reportError?.({
        scope,
        message: err?.message ?? e.message ?? 'unknown error',
        stack: err?.stack ?? `${e.filename}:${e.lineno}:${e.colno}`
      })
      .catch(() => {})
  })

  window.addEventListener('unhandledrejection', (e) => {
    const reason = e.reason
    void window.api
      ?.reportError?.({
        scope,
        message: reason instanceof Error ? reason.message : String(reason),
        stack: reason instanceof Error ? (reason.stack ?? '') : 'unhandledrejection'
      })
      .catch(() => {})
  })
}
