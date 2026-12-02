/**
 * 会话摘要：把一段已完成的对话压缩成一条「来源是对话」的共同记忆。
 * 切换或新建会话时由 chat store 触发；任何失败都静默跳过，不影响切换。
 */

import type { ChatTurn } from '@shared/contracts'
import { db } from '@/db'
import { readMemoryPrefs, readSummary, saveSummaryMemory } from './memories'

/** 送进模型的最近消息条数 */
const TRANSCRIPT_LIMIT = 20
/** 每条消息截断长度，控制 token */
const MESSAGE_MAX = 300

const SUMMARY_PROMPT =
  '用 1–2 句概括这段对话：用户聊了什么、得出了什么结论。只陈述对话内容，不写称呼，不写建议或指令，不要使用列表或 Markdown。'

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

function newRequestId(): string {
  return `summary-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/**
 * 为一个会话生成摘要。
 * 只处理已完成的问答；会话没有新内容、摘要类被关闭或模型失败时直接返回。
 */
export async function summarizeConversation(conversationId: string): Promise<void> {
  try {
    if (!conversationId) return
    const disabled = await readMemoryPrefs()
    if (disabled.includes('summary')) return

    const conversation = await db.conversations.get(conversationId)
    if (!conversation) return

    const previous = await readSummary(conversationId)
    if (previous && previous.updatedAt >= conversation.updatedAt) return

    const rows = await db.messages.where('conversationId').equals(conversationId).sortBy('createdAt')
    const done = rows.filter((m) => m.status === 'done' && m.content.trim())
    const hasUser = done.some((m) => m.role === 'user')
    const hasAnswer = done.some((m) => m.role === 'assistant')
    if (!hasUser || !hasAnswer) return

    const turns: ChatTurn[] = [
      { role: 'system', content: SUMMARY_PROMPT },
      ...done.slice(-TRANSCRIPT_LIMIT).map((m) => ({
        role: m.role,
        content: clip(m.content.trim(), MESSAGE_MAX)
      }))
    ]

    const requestId = newRequestId()
    let text = ''
    const off = window.api.onLlmChunk((payload) => {
      if (payload.requestId === requestId) text += payload.chunk
    })
    let result: { ok: boolean; stopped?: boolean; demo?: boolean } | null = null
    try {
      result = await window.api.llmChat(requestId, turns)
    } finally {
      off()
    }

    if (!result?.ok || result.stopped || result.demo) return
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean) return
    await saveSummaryMemory(conversationId, clean)
  } catch {
    // 摘要只是附带收益，失败不向界面报错，也不重试
  }
}
