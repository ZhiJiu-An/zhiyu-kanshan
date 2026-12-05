/**
 * 主窗口的本地偏好存储（localStorage `kanshan-v1`）与导航常量。
 *
 * 这里只放类型、默认值、迁移与纯常量；所有页面与组件共享同一份定义。
 * 知识卡、收藏文章、打卡记录以 IndexedDB 为准，不在这个 Store 里。
 */

import type { PetState } from '@shared/contracts'
import { DEFAULT_QUIET_HOURS, type PetQuietHours, type PetReminders } from '@shared/petConfig'
import { BookOpen, ChartNoAxesCombined, Compass, Home, MessageCircle, PawPrint, ShieldCheck } from 'lucide-react'
import type { Card } from './data'

export type Page =
  | 'home'
  | 'discover'
  | 'chat'
  | 'library'
  | 'pet'
  | 'history'
  | 'check'
  | 'settings'

export interface Store {
  schemaVersion: number
  links: Card[]
  readLinks: string[]
  linkNotes: Record<string, string>
  name: string
  userName: string
  skin: number
  xp: number
  food: number
  energy: number
  cards: Card[]
  saved: number[]
  read: number[]
  progress: Record<number, number>
  rewards: string[]
  memories: string[]
  notes: Record<number, string>
  quiet: boolean
  muted: boolean
  reduced: boolean
  todoReminder: boolean
  reminders: PetReminders
  quietHours: PetQuietHours
}

export const STORE_KEY = 'kanshan-v1'
export const DEFAULT_READ_GOAL = 3

export const defaults: Store = {
  schemaVersion: 3,
  links: [],
  readLinks: [],
  linkNotes: {},
  name: '看山',
  userName: '好奇的探索者',
  skin: 0,
  xp: 80,
  food: 3,
  energy: 85,
  cards: [],
  saved: [],
  read: [],
  progress: {},
  rewards: [],
  memories: [],
  notes: {},
  quiet: false,
  muted: true,
  reduced: false,
  todoReminder: true,
  reminders: 'low',
  quietHours: { ...DEFAULT_QUIET_HOURS }
}

export function migrate(raw: Partial<Store> & Record<string, unknown>): Store {
  const v = { ...defaults, ...raw }
  const oldLinks = v.cards.filter((c) => c.tag === '链接收藏')
  const links = [...v.links, ...oldLinks.filter((c) => !v.links.some((l) => l.id === c.id))]
  const clean: Record<string, unknown> = {
    ...v,
    schemaVersion: 3,
    links,
    cards: v.cards.filter((c) => c.tag !== '链接收藏'),
    saved: (raw.schemaVersion ?? 1) >= 2 ? v.saved : [...new Set([...v.saved, ...v.read])]
  }
  delete clean.checks
  delete clean.minutes
  delete clean.goal
  return clean as unknown as Store
}

export function load(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
    // cards 不再写入 localStorage，旧数据里有则迁移，没有就由 IndexedDB 补齐
    return s && typeof s === 'object' && !Array.isArray(s) ? migrate(s) : defaults
  } catch {
    return defaults
  }
}

export const nav = [
  { id: 'home', label: '今日工作台', icon: Home },
  { id: 'discover', label: '发现与问答', icon: Compass },
  { id: 'chat', label: '和看山聊天', icon: MessageCircle },
  { id: 'library', label: '我的知识', icon: BookOpen },
  { id: 'pet', label: '看山伙伴', icon: PawPrint },
  { id: 'history', label: '阅读足迹', icon: ChartNoAxesCombined },
  { id: 'check', label: '项目检查', icon: ShieldCheck }
] as const

export const petStateLabel: Record<PetState, string> = {
  idle: '待机',
  thinking: '思考中',
  sharing: '分享中',
  waiting: '等你',
  eating: '进食',
  growing: '开心',
  sleeping: '打盹',
  wave: '招手',
  yawn: '犯困'
}

export const petTabs = ['衣橱', '性格', '共同记忆'] as const
export type PetTab = (typeof petTabs)[number]
