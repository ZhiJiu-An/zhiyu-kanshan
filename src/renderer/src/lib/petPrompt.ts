/**
 * 聊天用的系统提示词与上下文窗口。
 *
 * 本期人格是固定常量；后续接入四轴人格时只改 systemPrompt()，调用方不动。
 */
import type { ChatTurn } from '@shared/contracts'
import type { ChatMessage } from '@/db'

/** 上下文窗口：只带当前会话最近 12 条已完成消息，超出直接丢弃（本期不做摘要） */
export const CONTEXT_LIMIT = 12

export function systemPrompt(): string {
  return [
    '你是「看山」，一只住在用户桌面上的知识宠物，陪用户一起探索世界。',
    '语气约束一：短句优先，一次只讲一件事，不要长篇罗列。',
    '语气约束二：不要说“作为一个 AI”之类的话，你就是看山。',
    '语气约束三：不确定的事情直接说不确定，不要编造出处或数据。',
    '用户发来知识卡内容时，先接住他的好奇，再给一个能马上做的小动作。'
  ].join('\n')
}

/**
 * 组装一次请求的 messages。
 * - 只取当前会话里已完成或已中断的消息，失败与生成中的都不进上下文
 * - 只保留最近 limit 条，不跨会话
 * - input 为本次输入；重试时省略，由历史里最后一条用户消息充当
 */
export function buildContext(
  messages: ChatMessage[],
  input?: string,
  limit = CONTEXT_LIMIT
): ChatTurn[] {
  const usable = messages.filter((m) => m.status === 'done' || m.status === 'stopped')
  const turns: ChatTurn[] = [{ role: 'system', content: systemPrompt() }]
  for (const m of usable.slice(-limit)) turns.push({ role: m.role, content: m.content })
  if (input?.trim()) turns.push({ role: 'user', content: input.trim() })
  return turns
}