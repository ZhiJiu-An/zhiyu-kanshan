/**
 * 是否运行在纯浏览器预览里（非 Electron）。
 * 在 main.tsx 安装 mock 之前求值，所以 Electron 下这里已经是 false。
 */
export const IS_WEB_PREVIEW = typeof window !== 'undefined' && !(window as unknown as { api?: unknown }).api
