import { create } from 'zustand'
import type {
  KnowledgeBaseId,
  KnowledgeCard,
  QuotaItem,
  ReadingItem,
  ReadingSource
} from '@shared/types'
import type { ClassifyResult } from '@shared/contracts'
import { db, type VisitRow } from '@/db'
import { dayKey } from '@/lib/activity'
import { earnEnergy } from '@/lib/petEnergy'
import {
  loadPersona as readPersona,
  schedulePersonaRefresh,
  type Persona
} from '@/lib/persona'

type Page = 'discover' | 'library' | 'persona' | 'settings'

interface AppState {
  page: Page
  setPage: (p: Page) => void

  cards: KnowledgeCard[]
  loadCards: () => Promise<void>
  addCard: (c: KnowledgeCard) => Promise<void>
  /** 归类结果回来：把「待归类」的卡片挪到对应知识库 */
  settleCard: (id: string, r: ClassifyResult) => Promise<void>
  /** 用户手动改知识库（收件箱里的卡靠这个归位） */
  moveCard: (id: string, baseId: KnowledgeBaseId) => Promise<void>
  saveNote: (id: string, note: string) => Promise<void>
  /** 保存用户编辑后的知乎直答内容 */
  saveAnswer: (id: string, answer: string) => Promise<void>
  /** 删除一张知识卡（新界面知识卡详情里的删除） */
  deleteCard: (id: string) => Promise<void>

  readingItems: ReadingItem[]
  loadReadingItems: () => Promise<void>
  /** 新增收藏文章；同一 url 已存在时返回 false，不新增 */
  addReadingItem: (input: {
    url: string
    title: string
    author?: string
    summary?: string
    platform?: 'zhihu' | 'web'
    source: ReadingSource
  }) => Promise<boolean>
  /** 标记读完 / 重新加入待读 */
  setReadingItemRead: (id: string, read: boolean) => Promise<void>
  /** 记录由该条目生成的知识卡 */
  setReadingItemCard: (id: string, cardId: string) => Promise<void>
  removeReadingItem: (id: string) => Promise<void>

  visits: VisitRow[]
  loadVisits: () => Promise<void>
  /** 今日打卡；同一天重复调用不增加记录，返回是否为新打卡 */
  checkInToday: () => Promise<boolean>

  persona: Persona | null
  loadPersona: () => Promise<void>
  /** 卡片变化后重算（内部 400ms 防抖） */
  refreshPersona: () => Promise<void>

  quota: QuotaItem[]
  loadQuota: () => Promise<void>

  demoMode: boolean
  hasSecret: boolean
  hasLlmKey: boolean
  loadConfig: () => Promise<void>
  toggleDemo: () => Promise<void>
}

export const useApp = create<AppState>((set, get) => ({
  page: 'discover',
  setPage: (page) => set({ page }),

  cards: [],
  loadCards: async () => {
    const cards = await db.cards.orderBy('createdAt').reverse().toArray()
    set({ cards })
  },
  addCard: async (c) => {
    await db.cards.put(c)
    try {
      const cfg = (await window.api.getConfig()) as { pet?: { energy?: boolean } }
      if (cfg?.pet?.energy !== false) await earnEnergy(1)
    } catch {
      await earnEnergy(1)
    }
    set({ cards: [c, ...get().cards] })
    void get().refreshPersona()
  },

  settleCard: async (id, r) => {
    const cur = get().cards.find((c) => c.id === id)
    if (!cur) return
    // 置信度不足就老实待着收件箱，不硬分
    const baseId: KnowledgeBaseId =
      r.confidence >= 0.5 ? (r.baseId as KnowledgeBaseId) : 'inbox'
    const next: KnowledgeCard = {
      ...cur,
      baseId,
      tags: (r.tags ?? []).slice(0, 5),
      confidence: r.confidence,
      updatedAt: Date.now()
    }
    await db.cards.put(next)
    set({ cards: get().cards.map((c) => (c.id === id ? next : c)) })
    void get().refreshPersona()
  },

  moveCard: async (id, baseId) => {
    const cur = get().cards.find((c) => c.id === id)
    if (!cur) return
    const next: KnowledgeCard = { ...cur, baseId, confidence: 1, updatedAt: Date.now() }
    await db.cards.put(next)
    set({ cards: get().cards.map((c) => (c.id === id ? next : c)) })
    void get().refreshPersona()
  },

  saveNote: async (id, note) => {
    const cur = get().cards.find((c) => c.id === id)
    if (!cur || cur.note === note) return
    const next: KnowledgeCard = { ...cur, note, updatedAt: Date.now() }
    await db.cards.put(next)
    set({ cards: get().cards.map((c) => (c.id === id ? next : c)) })
  },

  saveAnswer: async (id, answer) => {
    const cur = get().cards.find((c) => c.id === id)
    if (!cur || (cur.answer ?? '') === answer) return
    const next: KnowledgeCard = { ...cur, answer, updatedAt: Date.now() }
    await db.cards.put(next)
    set({ cards: get().cards.map((c) => (c.id === id ? next : c)) })
  },

  deleteCard: async (id) => {
    await db.cards.delete(id)
    set({ cards: get().cards.filter((c) => c.id !== id) })
    void get().refreshPersona()
  },

  readingItems: [],
  loadReadingItems: async () => {
    const readingItems = await db.readingItems.orderBy('addedAt').reverse().toArray()
    set({ readingItems })
  },
  addReadingItem: async (input) => {
    const url = input.url.trim()
    if (!url) return false
    const exists = await db.readingItems.where('url').equals(url).first()
    if (exists) return false
    const item: ReadingItem = {
      id: `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
      url,
      title: input.title.trim() || url,
      author: input.author?.trim() || '',
      summary: input.summary?.trim() || '',
      platform: input.platform ?? 'zhihu',
      source: input.source,
      addedAt: Date.now(),
      readAt: null
    }
    await db.readingItems.put(item)
    set({ readingItems: [item, ...get().readingItems] })
    return true
  },
  setReadingItemRead: async (id, read) => {
    const cur = get().readingItems.find((r) => r.id === id)
    if (!cur) return
    const next: ReadingItem = { ...cur, readAt: read ? Date.now() : null }
    await db.readingItems.put(next)
    set({ readingItems: get().readingItems.map((r) => (r.id === id ? next : r)) })
  },
  setReadingItemCard: async (id, cardId) => {
    const cur = get().readingItems.find((r) => r.id === id)
    if (!cur || cur.cardId) return
    const next: ReadingItem = { ...cur, cardId }
    await db.readingItems.put(next)
    set({ readingItems: get().readingItems.map((r) => (r.id === id ? next : r)) })
  },
  removeReadingItem: async (id) => {
    await db.readingItems.delete(id)
    set({ readingItems: get().readingItems.filter((r) => r.id !== id) })
  },

  visits: [],
  loadVisits: async () => {
    const visits = await db.visits.orderBy('day').toArray()
    set({ visits })
  },
  checkInToday: async () => {
    const day = dayKey()
    const existed = await db.visits.get(day)
    if (existed) return false
    const row: VisitRow = { day, at: Date.now() }
    await db.visits.put(row)
    const visits = get().visits.filter((v) => v.day !== day)
    set({ visits: [...visits, row].sort((a, b) => a.day.localeCompare(b.day)) })
    return true
  },

  persona: null,
  loadPersona: async () => {
    set({ persona: await readPersona() })
  },
  refreshPersona: async () => {
    set({ persona: await schedulePersonaRefresh() })
  },

  quota: [],
  loadQuota: async () => {
    try {
      const quota = (await window.api.quota()) as QuotaItem[]
      set({ quota })
    } catch {
      set({ quota: [] })
    }
  },

  demoMode: false,
  hasSecret: false,
  hasLlmKey: false,
  loadConfig: async () => {
    const cfg = await window.api.getConfig()
    set({ demoMode: cfg.demoMode, hasSecret: cfg.hasSecret, hasLlmKey: cfg.hasLlmKey })
  },
  toggleDemo: async () => {
    const next = !get().demoMode
    await window.api.setConfig({ demoMode: next })
    set({ demoMode: next })
  }
}))
