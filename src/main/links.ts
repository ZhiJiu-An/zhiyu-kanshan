import { shell } from 'electron'

/** 只放行 http(s)：file:/javascript:/自定义协议一律拒绝 */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** 安全打开外部链接；协议不合法时返回 false，不做任何系统调用 */
export async function openExternalSafe(url: string): Promise<boolean> {
  if (!isHttpUrl(url)) return false
  await shell.openExternal(url)
  return true
}
