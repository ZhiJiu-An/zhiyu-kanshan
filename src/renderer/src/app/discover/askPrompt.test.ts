import { describe, expect, it } from 'vitest'
import {
  BACKGROUND_LIMIT,
  buildAskQuery,
  buildBackground,
  clipSummary,
  CONTEXT_LIMIT,
  type ReferenceItem,
  SUMMARY_LIMIT
} from './askPrompt'

function ref(i: number, summary = `第 ${i} 条摘要`): ReferenceItem {
  return { title: `参考 ${i}`, url: `https://www.zhihu.com/question/${i}`, summary, kind: 'zhihu' }
}

describe('提问背景拼装', () => {
  it('0 条参考时不产生背景段', () => {
    const q = buildAskQuery('为什么天空是蓝色的？')
    expect(q).not.toContain('相关资料')
    expect(q).toBe('请用中文回答：为什么天空是蓝色的？。先一句话给结论，再分 3 点讲清楚，不要客套话。')
  })

  it('3 条参考全部进入背景，并带编号', () => {
    const bg = buildBackground([ref(1), ref(2), ref(3)])
    expect(bg.split('\n')).toHaveLength(3)
    expect(bg).toContain('1. 参考 1')
    expect(bg).toContain('3. 参考 3')
    expect(buildAskQuery('测试问题', [ref(1), ref(2), ref(3)])).toContain('以下是知乎上的相关资料')
  })

  it('单条摘要超过 120 字会被截断', () => {
    const long = '好'.repeat(300)
    const clipped = clipSummary(long)
    expect(clipped.length).toBeLessThanOrEqual(SUMMARY_LIMIT + 1)
    expect(clipped.endsWith('…')).toBe(true)
  })

  it('6 条参考的总长不超过背景上限', () => {
    const refs = Array.from({ length: 6 }, (_, i) => ref(i, '长'.repeat(200)))
    const bg = buildBackground(refs)
    expect(bg.length).toBeLessThanOrEqual(BACKGROUND_LIMIT + 1)
  })

  it('上一轮对话会带入 prompt，且全网条目不会出现', () => {
    const q = buildAskQuery('接着问', [ref(1)], '上一问：什么是视差？\n上一答：一种测距方法。')
    expect(q).toContain('上一轮对话')
    expect(q).toContain('什么是视差')
    expect(q).not.toContain('bing.com')
  })

  it('上一轮问答压成单行并限制长度，避免 Windows 命令行传参变形', () => {
    const context = `问：${'问'.repeat(60)}\n答：${'答'.repeat(900)}`
    const q = buildAskQuery('接着说', [], context)
    const first = q.split('\n')[0]
    expect(first.startsWith('上一轮对话：')).toBe(true)
    // 单行长度 = 前缀 + 上限 + 省略号
    expect(first.length).toBeLessThanOrEqual('上一轮对话：'.length + CONTEXT_LIMIT + 1)
    // 换行被压平：前缀后直接跟内容，长文以省略号收尾
    expect(q).not.toContain('上一轮对话：\n')
    expect(first.endsWith('…')).toBe(true)
  })
})
