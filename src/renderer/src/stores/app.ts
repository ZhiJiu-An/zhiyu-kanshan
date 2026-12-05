import type { ClassifyResult } from '@shared/contracts'
import type {
  KnowledgeBaseId,
  KnowledgeCard,
  QuotaItem,
  ReadingItem,
  ReadingSource,
  TodoItem
} from '@shared/types'
import { create } from 'zustand'
import { db, type VisitRow } from '@/db'
import { dayKey } from '@/lib/activity'
import { classifyCategory } from '@/lib/category'
import { type Persona, loadPersona as readPersona, schedulePersonaRefresh } from '@/lib/persona'
import { addEventMemory } from '@/lib/memories'
import { earnEnergy } from '@/lib/petEnergy'
import {
  createTodo,
  nextOrder,
  orderBetween,
  historyTodos as pickHistory,
  renumberTodos,
  sortTodos,
  todayKey,
  moveTodoToToday as toToday
} from '@/lib/todo'
import { applyDemoTodos } from '@/lib/todoDemo'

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

  /** 今日待办：全部是用户（或演示模式）写入的真实记录 */
  todos: TodoItem[]
  loadTodos: () => Promise<void>
  /** 新增待办；空标题返回 false */
  addTodo: (title: string) => Promise<boolean>
  toggleTodo: (id: string) => Promise<void>
  removeTodo: (id: string) => Promise<void>
  /** 就地改标题；空标题返回 false */
  editTodo: (id: string, title: string) => Promise<boolean>
  /**
   * 拖动排序：把 movedId 放到 prevId 与 nextId 之间（null 表示落在首尾）。
   * 缝隙压没时自动整表重编号。
   */
  reorderTodos: (movedId: string, prevId: string | null, nextId: string | null) => Promise<void>
  /** 往期未完成待办（今天以前），仅在管理面板打开时加载 */
  historyTodos: TodoItem[]
  loadHistoryTodos: () => Promise<void>
  /** 把一条往期待办挪到今天；提醒时刻一并清空 */
  moveTodoToToday: (id: string) => Promise<void>
  /**
   * 设置或清除提醒时刻（ms，null 为清除）。
   * 早于当前时间的时刻会被拒绝，返回 'past'。
   */
  setTodoRemind: (id: string, remindAt: number | null) => Promise<'ok' | 'past' | 'missing'>
  /** 标记已提醒，保证每条每天只提醒一次 */
  markTodoReminded: (id: string) => Promise<void>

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

/** 后台归类一条收藏文章；条目已删除或已有分类时丢弃结果 */
async function classifyReadingItem(
  id: string,
  get: () => AppState,
  set: (patch: Partial<AppState>) => void
) {
  const cur = get().readingItems.find((r) => r.id === id)
  if (!cur || cur.baseId) return
  const baseId = await classifyCategory(cur.title, cur.summary)
  // 归类请求失败时保留未分类状态，下次加载再补，不写入错误结果
  if (!baseId) return
  const latest = get().readingItems.find((r) => r.id === id)
  if (!latest) return
  const next: ReadingItem = { ...latest, baseId }
  await db.readingItems.put(next)
  set({ readingItems: get().readingItems.map((r) => (r.id === id ? next : r)) })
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
    // 卡片本身先落库并更新内存：能量、配置查询等附加玩法失败不能算作保存失败
    await db.cards.put(c)
    set({ cards: [c, ...get().cards] })
    void get().refreshPersona()
    void addEventMemory('card', c.id, `收下了知识卡《${c.title}》`)
    try {
      const cfg = (await window.api.getConfig()) as { pet?: { energy?: boolean } }
      if (cfg?.pet?.energy !== false) await earnEnergy(1)
    } catch {
      /* 附加玩法失败可忽略，卡片已经保存成功 */
    }
  },

  settleCard: async (id, r) => {
    const cur = get().cards.find((c) => c.id === id)
    if (!cur) return
    // 置信度不足就老实待着收件箱，不硬分
    const baseId: KnowledgeBaseId = r.confidence >= 0.5 ? (r.baseId as KnowledgeBaseId) : 'inbox'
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
    void addEventMemory('card', id, `整理了知识卡《${next.title}》`)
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
    await db.transaction('rw', db.cards, db.readingItems, async () => {
      await db.cards.delete(id)
      // 收藏文章只保留卡片引用，删卡后要解除，否则无法重新生成
      const linked = await db.readingItems.where('cardId').equals(id).toArray()
      for (const row of linked) {
        const next: ReadingItem = { ...row }
        delete next.cardId
        await db.readingItems.put(next)
      }
    })
    set({
      cards: get().cards.filter((c) => c.id !== id),
      readingItems: get().readingItems.map((r) => {
        if (r.cardId !== id) return r
        const next: ReadingItem = { ...r }
        delete next.cardId
        return next
      })
    })
    void get().refreshPersona()
  },

  readingItems: [],
  loadReadingItems: async () => {
    const readingItems = await db.readingItems.orderBy('addedAt').reverse().toArray()
    set({ readingItems })
    // 历史条目只补一次分类；逐条落库，中断后下次只处理仍然缺失的
    void (async () => {
      for (const item of readingItems) {
        if (!item.baseId) await classifyReadingItem(item.id, get, set)
      }
    })()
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
    void classifyReadingItem(item.id, get, set)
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

  todos: [],
  loadTodos: async () => {
    const rows = await db.todos.where('day').equals(todayKey()).toArray()
    set({ todos: sortTodos(rows) })
  },
  addTodo: async (title) => {
    const text = title.trim()
    if (!text) return false
    const item = createTodo(text, Date.now(), nextOrder(get().todos))
    await db.todos.put(item)
    set({ todos: sortTodos([...get().todos, item]) })
    return true
  },
  toggleTodo: async (id) => {
    const cur = get().todos.find((t) => t.id === id)
    if (!cur) return
    const next: TodoItem = { ...cur, done: !cur.done, doneAt: cur.done ? null : Date.now() }
    await db.todos.put(next)
    set({ todos: sortTodos(get().todos.map((t) => (t.id === id ? next : t))) })
    if (next.done) void addEventMemory('todo', id, `完成了待办「${next.title}」`)
  },
  removeTodo: async (id) => {
    await db.todos.delete(id)
    set({
      todos: get().todos.filter((t) => t.id !== id),
      historyTodos: get().historyTodos.filter((t) => t.id !== id)
    })
  },
  editTodo: async (id, title) => {
    const text = title.trim()
    if (!text) return false
    const cur = get().todos.find((t) => t.id === id)
    if (!cur) return false
    const next: TodoItem = { ...cur, title: text }
    await db.todos.put(next)
    set({
      todos: get().todos.map((t) => (t.id === id ? next : t)),
      historyTodos: get().historyTodos.map((t) => (t.id === id ? next : t))
    })
    return true
  },
  reorderTodos: async (movedId, prevId, nextId) => {
    const list = sortTodos(get().todos)
    const moved = list.find((t) => t.id === movedId)
    if (!moved) return
    const prev = prevId ? (list.find((t) => t.id === prevId) ?? null) : null
    const next = nextId ? (list.find((t) => t.id === nextId) ?? null) : null
    const order = orderBetween(prev, next)
    if (order !== null) {
      const updated: TodoItem = { ...moved, order }
      await db.todos.put(updated)
      set({ todos: sortTodos(list.map((t) => (t.id === movedId ? updated : t))) })
      return
    }
    // 缝隙压到小于 1：按拖动后的顺序整表重编号，一次事务写回
    const rest = list.filter((t) => t.id !== movedId)
    const at = next ? rest.findIndex((t) => t.id === next.id) : rest.length
    const inserted = [...rest.slice(0, at), moved, ...rest.slice(at)]
    const renumbered = renumberTodos(inserted)
    await db.todos.bulkPut(renumbered)
    set({ todos: renumbered })
  },
  historyTodos: [],
  loadHistoryTodos: async () => {
    const all = await db.todos.toArray()
    set({ historyTodos: pickHistory(all) })
  },
  moveTodoToToday: async (id) => {
    const row = await db.todos.get(id)
    if (!row) return
    const moved = toToday(row, nextOrder(get().todos))
    await db.todos.put(moved)
    set({
      todos: sortTodos([...get().todos, moved]),
      historyTodos: get().historyTodos.filter((t) => t.id !== id)
    })
  },
  setTodoRemind: async (id, remindAt) => {
    const cur = get().todos.find((t) => t.id === id)
    if (!cur) return 'missing'
    // 已经过去的时刻不接受：今天不会再触发，设了等于没设
    if (remindAt !== null && remindAt <= Date.now()) return 'past'
    // 重设提醒时间等于给它一次新的提醒机会
    const next: TodoItem = { ...cur, remindAt, remindedAt: null }
    await db.todos.put(next)
    set({ todos: get().todos.map((t) => (t.id === id ? next : t)) })
    return 'ok'
  },
  markTodoReminded: async (id) => {
    const cur = await db.todos.get(id)
    if (!cur || cur.remindedAt !== null) return
    const next: TodoItem = { ...cur, remindedAt: Date.now() }
    await db.todos.put(next)
    set({ todos: get().todos.map((t) => (t.id === id ? next : t)) })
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
    // 演示模式下补示例待办，关闭时只清理示例
    await applyDemoTodos(next)
    await get().loadTodos()
  }
}))
