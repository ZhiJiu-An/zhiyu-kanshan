/**
 * 推荐挑选的纯逻辑：不碰数据库，输入候选与偏好，输出「挑哪条 + 为什么」。
 * 优先级：人格锚点对应的知识库 > 最近知识卡最集中的知识库 > 随机。
 * 被「不喜欢」的来源冷却 7 天，只做降权：没有更好的候选时仍可回落到它。
 */
import type { HotItem } from '@shared/types'
import { KNOWLEDGE_BASES, type KnowledgeBaseId } from '@shared/types'

const DAY_MS = 24 * 60 * 60_000
export const SOURCE_COOLDOWN_MS = 7 * DAY_MS
const IDS_MAX = 60
const SOURCES_MAX = 20

export interface DislikedSource {
  key: string
  at: number
}

export interface PetPrefs {
  ids: string[]
  sources: DislikedSource[]
}

export function emptyPrefs(): PetPrefs {
  return { ids: [], sources: [] }
}

export function normalizePrefs(value: unknown): PetPrefs {
  if (!value || typeof value !== 'object') return emptyPrefs()
  const v = value as Partial<PetPrefs>
  const ids = Array.isArray(v.ids) ? v.ids.filter((x): x is string => typeof x === 'string') : []
  const sources = Array.isArray(v.sources)
    ? v.sources.filter(
        (x): x is DislikedSource =>
          !!x && typeof x.key === 'string' && typeof x.at === 'number' && Number.isFinite(x.at)
      )
    : []
  return { ids: ids.slice(-IDS_MAX), sources: sources.slice(-SOURCES_MAX) }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

/** 没有站点信息时用内容分类当「来源」，避免整站都被冷却 */
export function sourceKeyOf(item: HotItem): string {
  return item.topic ? `topic:${item.topic}` : `host:${hostOf(item.Url)}`
}

function isBase(id: string | null | undefined): id is KnowledgeBaseId {
  return !!id && KNOWLEDGE_BASES.some((b) => b.id === id)
}

export function baseName(id: string): string {
  return KNOWLEDGE_BASES.find((b) => b.id === id)?.name ?? '收件箱'
}

function isCooling(prefs: PetPrefs, key: string, now: number): boolean {
  const hit = prefs.sources.find((s) => s.key === key)
  return !!hit && now - hit.at < SOURCE_COOLDOWN_MS
}

/** 记一次「不喜欢」：同一条只记一次，同一来源刷新冷却时间 */
export function markDisliked(prefs: PetPrefs, item: HotItem, now: number): PetPrefs {
  const ids = [...prefs.ids.filter((id) => id !== item.Url), item.Url].slice(-IDS_MAX)
  const key = sourceKeyOf(item)
  const sources = [
    ...prefs.sources.filter((s) => s.key !== key),
    { key, at: now }
  ].slice(-SOURCES_MAX)
  return { ids, sources }
}

export interface ChooseInput {
  items: HotItem[]
  seen: string[]
  prefs: PetPrefs
  /** 主人格类型对应的知识库锚点 */
  anchorBase: string | null
  /** 锚点的四字母类型，用于推荐理由文案 */
  anchorType: string | null
  /** 最近知识卡最集中的知识库（排除收件箱） */
  topBase: string | null
  now: number
  random?: () => number
}

export interface Chosen {
  item: HotItem
  reason?: string
}

export function chooseNext(input: ChooseInput): Chosen | null {
  const { items, now } = input
  if (!items.length) return null

  const allowed = items.filter((it) => !input.prefs.ids.includes(it.Url))
  const base = allowed.length ? allowed : items

  let pool = base.filter((it) => !input.seen.includes(it.Url))
  // 一圈都聊完了：清空已读重新来
  if (!pool.length) pool = base

  // 冷却来源只降权，不作为硬过滤
  const fresh = pool.filter((it) => !isCooling(input.prefs, sourceKeyOf(it), now))
  const candidates = fresh.length ? fresh : pool

  const anchor = isBase(input.anchorBase) ? input.anchorBase : null
  const top = isBase(input.topBase) ? input.topBase : null
  const target = anchor ?? top
  const preferred = target ? candidates.filter((it) => it.topic === target) : []
  const list = preferred.length ? preferred : candidates
  if (!list.length) return null

  const rnd = input.random ?? Math.random
  const chosen = list[Math.min(list.length - 1, Math.floor(rnd() * list.length))]
  const name = baseName(chosen.topic ?? '')

  if (anchor && chosen.topic === anchor) {
    return {
      item: chosen,
      reason: input.anchorType
        ? `和你的人格 ${input.anchorType} 常去的「${name}」同路。`
        : `最近你在「${name}」逛得最多。`
    }
  }
  if (top && chosen.topic === top) {
    return { item: chosen, reason: `最近你在「${name}」存得最多，这条也许合口味。` }
  }
  return { item: chosen }
}
