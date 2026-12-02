import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@/db'
import { buildContext, CONTEXT_LIMIT, systemPrompt } from './petPrompt'

const msg = (
  i: number,
  role: 'user' | 'assistant' = 'user',
  status: ChatMessage['status'] = 'done'
): ChatMessage => ({
  id: `m${i}`,
  conversationId: 'c1',
  role,
  content: `第 ${i} 条`,
  createdAt: i,
  status
})

describe('systemPrompt', () => {
  it('包含三条语气约束', () => {
    const text = systemPrompt()
    expect(text).toContain('短句优先')
    expect(text).toContain('作为一个 AI')
    expect(text).toContain('不确定')
  })
})

describe('buildContext', () => {
  it('按「系统提示 → 历史 → 本次输入」组装', () => {
    const turns = buildContext([msg(1), msg(2, 'assistant')], '现在呢')
    expect(turns[0].role).toBe('system')
    expect(turns.slice(1).map((t) => t.content)).toEqual(['第 1 条', '第 2 条', '现在呢'])
    expect(turns.at(-1)).toEqual({ role: 'user', content: '现在呢' })
  })

  it('超出窗口只保留最近 12 条历史', () => {
    const history = Array.from({ length: 30 }, (_, i) => msg(i + 1))
    const turns = buildContext(history, '继续')
    expect(turns).toHaveLength(1 + CONTEXT_LIMIT + 1)
    expect(turns[1].content).toBe('第 19 条')
    expect(turns.at(-1)).toEqual({ role: 'user', content: '继续' })
  })

  it('失败与生成中的消息不进上下文', () => {
    const turns = buildContext(
      [msg(1), msg(2, 'assistant', 'failed'), msg(3, 'assistant', 'streaming'), msg(4, 'assistant', 'stopped')],
      '再试一次'
    )
    expect(turns.map((t) => t.content)).toEqual([systemPrompt(), '第 1 条', '第 4 条', '再试一次'])
  })

  it('重试时不追加输入，历史最后一条用户消息即本次提问', () => {
    const turns = buildContext([msg(1), msg(2, 'assistant', 'stopped')])
    expect(turns.at(-1)).toEqual({ role: 'assistant', content: '第 2 条' })
    expect(turns).toHaveLength(3)
  })
})

describe('记忆段与身份', () => {
  it('记忆段在人格之后、引用块之前，且不占 12 条窗口', () => {
    const history = Array.from({ length: 30 }, (_, i) => msg(i + 1))
    const turns = buildContext(history, '继续', CONTEXT_LIMIT, null, '【知识卡】', '- 偏好：咖啡')

    expect(turns[0].role).toBe('system')
    expect(turns[1]).toEqual({ role: 'system', content: '- 偏好：咖啡' })
    expect(turns[2]).toEqual({ role: 'system', content: '【知识卡】' })
    expect(turns[3].content).toBe('第 19 条')
    expect(turns).toHaveLength(2 + 1 + CONTEXT_LIMIT + 1)
  })

  it('身份记忆中的名字替换硬编码的看山', () => {
    const turns = buildContext([msg(1)], '继续', CONTEXT_LIMIT, {
      setting: null,
      persona: null,
      identity: { petName: '小山', userName: '阿哲' }
    })
    expect(turns[0].content).toContain('小山')
    expect(turns[0].content).toContain('阿哲')
    expect(turns[0].content).not.toContain('看山')
  })
})

describe('引用块', () => {
  it('引用块紧跟人格之后，且不占 12 条窗口', () => {
    const history = Array.from({ length: 30 }, (_, i) => msg(i + 1))
    const turns = buildContext(history, '继续', CONTEXT_LIMIT, null, '【知识卡】\n- 标题：注意力机制')

    expect(turns[0].role).toBe('system')
    expect(turns[1]).toEqual({ role: 'system', content: '【知识卡】\n- 标题：注意力机制' })
    expect(turns[2].content).toBe('第 19 条')
    expect(turns).toHaveLength(1 + 1 + CONTEXT_LIMIT + 1)
  })

  it('没有引用块时保持原来的三段结构', () => {
    const turns = buildContext([msg(1)], '继续', CONTEXT_LIMIT, null, null)
    expect(turns.map((t) => t.role)).toEqual(['system', 'user', 'user'])
    expect(turns[1].content).toBe('第 1 条')
  })
})