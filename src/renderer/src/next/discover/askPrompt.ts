/**
 * 提问背景的拼装规则（纯函数，方便单测）。
 *
 * 只有知乎检索摘要会进入 prompt；全网结果只作为回答后的「延伸阅读」，
 * 因此这里不接收 `kind: 'web'` 的条目 —— 由调用方保证只传知乎背景。
 */
export interface ReferenceItem {
  title: string
  url: string
  summary: string
  siteName?: string
  kind: 'zhihu' | 'web'
}

/** 单条摘要进入 prompt 的字数上限 */
export const SUMMARY_LIMIT = 120
/** 背景总字数上限（不含标题行号） */
export const BACKGROUND_LIMIT = 1200

/** 压平空白并截断到指定长度 */
export function clipSummary(text: string, limit = SUMMARY_LIMIT): string {
  const s = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  if (s.length <= limit) return s
  return `${s.slice(0, limit)}…`
}

/** 把知乎参考项拼成编号列表；总长超过上限时停止追加 */
export function buildBackground(refs: ReferenceItem[]): string {
  if (!refs.length) return ''

  const lines: string[] = []
  let total = 0

  for (const [i, r] of refs.entries()) {
    const line = `${i + 1}. ${r.title}：${clipSummary(r.summary)}`
    if (total + line.length > BACKGROUND_LIMIT) {
      const remain = BACKGROUND_LIMIT - total
      if (remain > 20) lines.push(`${line.slice(0, remain)}…`)
      break
    }
    lines.push(line)
    total += line.length + 1
  }

  return lines.join('\n')
}

/** 最终发给直答的 query：上一轮对话（可选）+ 知乎背景（可选）+ 问题与回答格式 */
export function buildAskQuery(question: string, refs: ReferenceItem[] = [], context = ''): string {
  const q = question.trim()
  const parts: string[] = []

  if (context.trim()) parts.push(`上一轮对话：\n${context.trim()}`)
  if (refs.length) parts.push(`以下是知乎上的相关资料，仅供参考，不要照抄：\n${buildBackground(refs)}`)
  parts.push(`请用中文回答：${q}。先一句话给结论，再分 3 点讲清楚，不要客套话。`)

  return parts.join('\n\n')
}
