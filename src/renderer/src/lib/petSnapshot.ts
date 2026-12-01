import type { KnowledgeBaseId, KnowledgeCard } from '@shared/types'
import { KNOWLEDGE_BASES } from '@shared/types'
import { db } from '@/db'
import { energyLeft, loadEnergy, SATIETY_MAX } from './petEnergy'

/** 每收 5 张知识卡升一级 */
export const LEVEL_SIZE = 5
/** 共同记忆只展示最近几张 */
export const MEMORY_LIMIT = 5

export interface PetMemory {
  id: string
  title: string
  /** 收录时间 */
  at: number
  baseId: KnowledgeBaseId
  baseName: string
}

export interface PetSnapshot {
  satiety: number
  satietyMax: number
  energyLeft: number
  /** 累计收下的卡数，删除知识卡不会回退 */
  earned: number
  /** 当前知识卡数量 */
  cardCount: number
  level: number
  progress: number
  levelSize: number
  memories: PetMemory[]
}

export function levelFromEarned(earned: number): { level: number; progress: number } {
  const n = Math.max(0, Math.floor(earned || 0))
  return { level: 1 + Math.floor(n / LEVEL_SIZE), progress: n % LEVEL_SIZE }
}

function baseName(id: string): string {
  return KNOWLEDGE_BASES.find((b) => b.id === (id as KnowledgeBaseId))?.name ?? '收件箱'
}

export function memoryFromCard(card: KnowledgeCard): PetMemory {
  return {
    id: card.id,
    title: card.title,
    at: card.createdAt,
    baseId: card.baseId,
    baseName: baseName(card.baseId)
  }
}

/** 成长、等级与共同记忆的唯一派生入口 */
export async function loadPetSnapshot(): Promise<PetSnapshot> {
  const [energy, cardCount, recent] = await Promise.all([
    loadEnergy(),
    db.cards.count(),
    db.cards.orderBy('createdAt').reverse().limit(MEMORY_LIMIT).toArray()
  ])
  const { level, progress } = levelFromEarned(energy.earned)
  return {
    satiety: energy.satiety,
    satietyMax: SATIETY_MAX,
    energyLeft: energyLeft(energy),
    earned: energy.earned,
    cardCount,
    level,
    progress,
    levelSize: LEVEL_SIZE,
    memories: recent.map(memoryFromCard)
  }
}
