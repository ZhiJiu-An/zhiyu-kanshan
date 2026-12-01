/** 把主进程 / 接口抛出的错误收成一句用户能看懂的话 */
export function prettyError(raw: unknown): string {
  const text = (raw instanceof Error ? raw.message : String(raw ?? '')).trim()
  if (/quota|额度|limit|exceeded/i.test(text)) return `额度不够了：${text.slice(0, 80)}`
  if (/auth|unauthorized|login|401|授权/i.test(text)) return `知乎授权可能失效：${text.slice(0, 80)}`
  if (/timeout|超时/i.test(text)) return `请求超时，稍后再试：${text.slice(0, 80)}`
  return text ? `没拿到结果：${text.slice(0, 120)}` : '没拿到结果，稍后再试一次。'
}
