/**
 * 聊天用的系统提示词与上下文窗口。
 *
 * 系统提示词来自当前生效的说话风格（自定义 / 养成人格 / 基线），
 * 见 lib/personaPrompt.ts；这里只负责组装 messages。
 */
import type { ChatTurn } from '@shared/contracts'
import type { ChatMessage } from '@/db'
import type { Persona } from '@/lib/persona'
import type { PersonaVoiceSetting } from '@/lib/personaVoice'
import type { IdentityContext } from '@/lib/personaPrompt'
import { voiceSystemPrompt } from '@/lib/personaPrompt'

/** 上下文窗口：只带当前会话最近 12 条已完成消息，超出直接丢弃（本期不做摘要） */
export const CONTEXT_LIMIT = 12

export interface VoiceContext {
  setting: PersonaVoiceSetting | null
  persona: Persona | null
  /** 当前桌宠名字与用户称呼，来自身份记忆 */
  identity?: IdentityContext | null
}

export function systemPrompt(
  setting: PersonaVoiceSetting | null = null,
  persona: Persona | null = null,
  identity: IdentityContext | null = null
): string {
  return voiceSystemPrompt(setting, persona, identity)
}

/**
 * 组装一次请求的 messages。
 * - 只取当前会话里已完成或已中断的消息，失败与生成中的都不进上下文
 * - 只保留最近 limit 条，不跨会话
 * - input 为本次输入；重试时省略，由历史里最后一条用户消息充当
 * - memory 为长期记忆块，紧跟在人格之后；augment 为引用卡与全网资料块
 * - 两个附加块都不占 12 条窗口
 */
export function buildContext(
  messages: ChatMessage[],
  input?: string,
  limit = CONTEXT_LIMIT,
  voice: VoiceContext | null = null,
  augment: string | null = null,
  memory: string | null = null
): ChatTurn[] {
  const usable = messages.filter((m) => m.status === 'done' || m.status === 'stopped')
  const turns: ChatTurn[] = [
    {
      role: 'system',
      content: systemPrompt(voice?.setting ?? null, voice?.persona ?? null, voice?.identity ?? null)
    }
  ]
  if (memory) turns.push({ role: 'system', content: memory })
  if (augment) turns.push({ role: 'system', content: augment })
  for (const m of usable.slice(-limit)) turns.push({ role: m.role, content: m.content })
  if (input?.trim()) turns.push({ role: 'user', content: input.trim() })
  return turns
}