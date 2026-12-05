import { beforeEach, describe, expect, it, vi } from 'vitest'
import { baseNameOf, classifyCategory, isKnowledgeBaseId } from './category'

beforeEach(() => {
  vi.unstubAllGlobals()
})

describe('知识分类', () => {
  it('高置信度返回接口给出的知识库', async () => {
    vi.stubGlobal('window', {
      api: { classify: vi.fn(async () => ({ baseId: 'tech', confidence: 0.9, tags: [] })) }
    })

    await expect(classifyCategory('前端', 'React 组件')).resolves.toBe('tech')
  })

  it('低置信度归入收件箱', async () => {
    vi.stubGlobal('window', {
      api: { classify: vi.fn(async () => ({ baseId: 'tech', confidence: 0.3, tags: [] })) }
    })

    await expect(classifyCategory('杂项', '说不清')).resolves.toBe('inbox')
  })

  it('非法分类归入收件箱', async () => {
    vi.stubGlobal('window', {
      api: { classify: vi.fn(async () => ({ baseId: 'unknown', confidence: 0.99, tags: [] })) }
    })

    await expect(classifyCategory('杂项', '说不清')).resolves.toBe('inbox')
  })

  it('接口异常返回 null，交给调用方重试', async () => {
    vi.stubGlobal('window', {
      api: {
        classify: vi.fn(async () => {
          throw new Error('offline')
        })
      }
    })

    await expect(classifyCategory('前端', 'React')).resolves.toBeNull()
  })

  it('baseNameOf 已知 id 返回名称，未知或缺省回退收件箱', () => {
    expect(baseNameOf('tech')).toBe('技术 / 编程')
    expect(baseNameOf(undefined)).toBe('收件箱')
    expect(baseNameOf('unknown' as never)).toBe('收件箱')
  })

  it('isKnowledgeBaseId 只认合法知识库', () => {
    expect(isKnowledgeBaseId('tech')).toBe(true)
    expect(isKnowledgeBaseId('inbox')).toBe(true)
    expect(isKnowledgeBaseId('random')).toBe(false)
  })
})
