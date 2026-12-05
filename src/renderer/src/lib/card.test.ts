import { describe, expect, it } from 'vitest'
import { buildCard, toPoints } from './card'

const base = {
  title: '如何理解组件化',
  url: 'https://www.zhihu.com/question/1',
  author: '看山',
  summary: '原文摘要',
  answer: ''
}

describe('直答要点提炼', () => {
  it('去掉 Markdown 记号，保留可读短句', () => {
    const points = toPoints(
      ['## 小结', '- **组件化** 把界面拆成可复用单元', '- 状态随组件一起收敛', '- 组合优于继承'].join('\n')
    )

    expect(points).toEqual(['组件化 把界面拆成可复用单元', '状态随组件一起收敛', '组合优于继承'])
  })

  it('过滤过短的行，不产生空条目', () => {
    expect(toPoints('短\n太短了\n还行吧')).toEqual([])
  })
})

describe('知识卡生成', () => {
  it('正文为空时要点为空数组，不生成空字符串', () => {
    const card = buildCard({ ...base, answer: '   ' })

    expect(card.points).toEqual([])
    expect(card.points).not.toContain('')
  })

  it('从正文首句生成结论，并去掉演示前缀', () => {
    const card = buildCard({
      ...base,
      answer: '【演示模式】本地演示\n结论：坚持比技巧更重要。\n第二条内容足够长。'
    })

    expect(card.answer ?? '').not.toContain('【演示模式】')
    expect(card.conclusion).toContain('坚持比技巧更重要')
  })

  it('网页来源使用站点名作为作者', () => {
    const card = buildCard({
      ...base,
      platform: 'web',
      siteName: 'example.com',
      answer: '这是一段足够长的网页摘要正文。'
    })

    expect(card.source.author).toBe('example.com')
    expect(card.source.siteName).toBe('example.com')
    expect(card.source.platform).toBe('web')
  })
})
