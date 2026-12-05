/**
 * 新界面 ↔ 现有 Electron 后端 的桥接层。
 *
 * 说明：新前端原本是纯 localStorage 原型；这里把「后端已经有的能力」统一适配成
 * 新界面认识的展示结构，避免页面里散落字段转换。
 *
 * [BACKEND] 真后端已有：
 *   热榜 / 知乎搜索 / 全网搜索 / 知乎直答（流式）/ 归类 / 额度 / 收藏 / 配置 / 桌宠窗口
 * [MOCK] 后端暂无，仅前端本地：
 *   预置文章阅读、阅读进度、笔记摘录、打卡、成长值、皮肤、共同记忆、阅读足迹
 */
import { KNOWLEDGE_BASES, type KnowledgeBaseId, type KnowledgeCard } from '@shared/types'
import { dayKey } from '@/lib/activity'
import type { Card } from './data'

/** 后端知识库 id → 中文名 */
export function baseName(id?: string): string {
  return KNOWLEDGE_BASES.find((b) => b.id === id)?.name ?? '其他'
}

/**
 * 发现页的 4 个主题：把后端 8 个知识库聚合成用户更好浏览的粗分类。
 * 映射只影响展示，不改动知识卡本身的 baseId。
 */
export const DISCOVER_THEMES = [
  { id: 'growth', label: '认知成长', bases: ['learning', 'humanities'] },
  { id: 'tech', label: '科技前沿', bases: ['tech', 'product'] },
  { id: 'life', label: '生活方式', bases: ['life', 'emotion'] },
  { id: 'society', label: '社会观察', bases: ['business', 'edu'] }
] as const

export type DiscoverThemeId = (typeof DISCOVER_THEMES)[number]['id']

const TOPIC_TO_THEME: Record<string, DiscoverThemeId> = {
  learning: 'growth',
  humanities: 'growth',
  tech: 'tech',
  product: 'tech',
  life: 'life',
  emotion: 'life',
  business: 'society',
  edu: 'society'
}

/** 后端内容分类 → 4 主题；`other` 与未知分类返回 null（只出现在「全部」里） */
export function themeOf(topic?: string): DiscoverThemeId | null {
  if (!topic) return null
  return TOPIC_TO_THEME[topic] ?? null
}

/** 主题中文名，找不到时给「其他」 */
export function themeName(id?: string | null): string {
  return DISCOVER_THEMES.find((t) => t.id === id)?.label ?? '其他'
}

/** 主题 → 封面配色 class（复用旧样式的 4 套色板） */
export function themeCover(id?: string | null): string {
  switch (id) {
    case 'growth':
      return 'curiosity'
    case 'tech':
      return 'tech'
    case 'life':
      return 'nature'
    case 'society':
      return 'books'
    default:
      return 'space'
  }
}

/** 后端内容分类 → 封面配色 class（纯展示） */
export function coverOf(topic?: string): string {
  return themeCover(themeOf(topic))
}

/** 后端知识卡 → 新界面知识卡（卡片弹窗、知识库列表共用） */
export function toUiCard(c: KnowledgeCard): Card {
  return {
    id: c.id,
    title: c.title,
    summary: c.conclusion || c.points[0] || '（看山还没提炼出结论）',
    excerpt: c.excerpt,
    answer: c.answer ?? '',
    note: c.note,
    tag: baseName(c.baseId),
    date: dayKey(c.createdAt),
    source: c.source.url
  }
}

/** 后端知识库 id 是否合法（用于「移动知识库」下拉） */
export function isBaseId(id: string): id is KnowledgeBaseId {
  return KNOWLEDGE_BASES.some((b) => b.id === id)
}
