import { KNOWLEDGE_BASES, type KnowledgeBaseId } from '@shared/types'

export const isKnowledgeBaseId = (id: string): id is KnowledgeBaseId =>
  KNOWLEDGE_BASES.some((b) => b.id === id)

/** 自动归类一条内容：低置信度、非法分类或请求失败一律归入收件箱 */
export async function classifyCategory(title: string, text: string): Promise<KnowledgeBaseId> {
  try {
    const res = await window.api.classify(title, text)
    return res && res.confidence >= 0.5 && isKnowledgeBaseId(res.baseId) ? res.baseId : 'inbox'
  } catch {
    return 'inbox'
  }
}

/** 分类 id → 展示名；缺失时按收件箱处理 */
export const baseNameOf = (id?: KnowledgeBaseId): string =>
  KNOWLEDGE_BASES.find((b) => b.id === (id ?? 'inbox'))?.name ?? '收件箱'
