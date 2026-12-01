/**
 * 知识人格：把已归类卡片按固定映射换算成 MBTI 风格四轴。
 * 映射与取舍见 openspec/changes/knowledge-personality/design.md。
 *
 * 口径说明：`axes` 里存的是每对字母中**第一个字母**的占比（E / S / T / J），
 * 这样同一份数据不随类型翻转而改变含义，界面上再换算出领先字母的百分比。
 */
import { db } from '@/db'
import type { KnowledgeBaseId, KnowledgeCard } from '@shared/types'

export type Axis = 'EI' | 'SN' | 'TF' | 'JP'
export type Letter = 'E' | 'I' | 'S' | 'N' | 'T' | 'F' | 'J' | 'P'
export type VoteBase = Exclude<KnowledgeBaseId, 'inbox'>

export const AXES: readonly { key: Axis; first: Letter; second: Letter }[] = [
  { key: 'EI', first: 'E', second: 'I' },
  { key: 'SN', first: 'S', second: 'N' },
  { key: 'TF', first: 'T', second: 'F' },
  { key: 'JP', first: 'J', second: 'P' }
] as const

/** 每个知识库在四轴上各投一票；收件箱不参与 */
export const BASE_VOTES: Record<VoteBase, Record<Axis, Letter>> = {
  tech: { EI: 'I', SN: 'S', TF: 'T', JP: 'J' },
  product: { EI: 'I', SN: 'N', TF: 'T', JP: 'P' },
  business: { EI: 'E', SN: 'S', TF: 'T', JP: 'J' },
  emotion: { EI: 'E', SN: 'N', TF: 'F', JP: 'P' },
  humanities: { EI: 'I', SN: 'N', TF: 'F', JP: 'P' },
  life: { EI: 'E', SN: 'S', TF: 'F', JP: 'P' },
  learning: { EI: 'I', SN: 'N', TF: 'T', JP: 'J' },
  edu: { EI: 'E', SN: 'S', TF: 'F', JP: 'J' }
}

/** 少于 8 张已归类卡片不生成正式类型 */
export const MIN_SAMPLE = 8
/** 45%–55% 之间算未定；55% 本身算明确，与切换阈值保持一致 */
export const WEAK_LOW = 45
export const WEAK_HIGH = 55
/** 副人格窗口 */
export const RECENT_DAYS = 30
/** 主人格切换需要的连续天数 */
export const SWITCH_DAYS = 3

export interface PersonaBlock {
  /** 展示用的四字母；未定轴 ≥2 时为 null */
  type: string | null
  /** 四轴百分比：每对里第一个字母的占比 */
  axes: Record<Axis, number>
  sample: number
  undetermined: Axis[]
  /** 副人格专用：因近期样本不足而沿用了主人格 */
  fallback?: boolean
}

export interface Persona {
  main: PersonaBlock | null
  recent: PersonaBlock | null
  /** 主人格待切换的轴：同字母连续不同日期累计 */
  pending: Partial<Record<Axis, { letter: Letter; days: number; lastDay: string }>>
  /** 全部卡片集中在同一个知识库 */
  singleBase: boolean
  updatedAt: number
}

type Tally = Record<Axis, Record<string, number>>

function emptyTally(): Tally {
  return { EI: {}, SN: {}, TF: {}, JP: {} }
}

function tallyAdd(t: Tally, baseId: string): boolean {
  const votes = BASE_VOTES[baseId as VoteBase]
  if (!votes) return false
  for (const a of AXES) t[a.key][votes[a.key]] = (t[a.key][votes[a.key]] ?? 0) + 1
  return true
}

export interface AxesResult {
  /** 每轴第一个字母的占比，0–100 */
  pct: Record<Axis, number>
  /** 每轴领先字母；50:50 时取第二个字母占位 */
  leading: Record<Axis, Letter>
  /** 票数完全相等的轴 */
  ties: Axis[]
  sample: number
  /** 参与计算的卡片落在几个不同知识库 */
  baseCount: number
}

export function computeAxes(cards: Pick<KnowledgeCard, 'baseId'>[]): AxesResult {
  const t = emptyTally()
  const bases = new Set<string>()
  let sample = 0
  for (const c of cards) {
    if (!tallyAdd(t, c.baseId)) continue
    bases.add(c.baseId)
    sample += 1
  }

  const pct = {} as Record<Axis, number>
  const leading = {} as Record<Axis, Letter>
  const ties: Axis[] = []

  for (const a of AXES) {
    const first = t[a.key][a.first] ?? 0
    const second = t[a.key][a.second] ?? 0
    const total = first + second
    pct[a.key] = total ? Math.round((first / total) * 100) : 50
    if (first === second) {
      ties.push(a.key)
      leading[a.key] = a.second
    } else {
      leading[a.key] = first > second ? a.first : a.second
    }
  }

  return { pct, leading, ties, sample, baseCount: bases.size }
}

function undeterminedOf(pct: Record<Axis, number>): Axis[] {
  return AXES.filter((a) => pct[a.key] > WEAK_LOW && pct[a.key] < WEAK_HIGH).map((a) => a.key)
}

/** 某字母在它那一轴上的占比 */
function shareOf(pct: Record<Axis, number>, axis: Axis, letter: Letter): number {
  const a = AXES.find((x) => x.key === axis)
  if (!a) return 0
  return letter === a.first ? pct[axis] : 100 - pct[axis]
}

function lettersOf(
  res: AxesResult,
  tieFallback?: Partial<Record<Axis, Letter>>
): Record<Axis, Letter> {
  const out = {} as Record<Axis, Letter>
  for (const a of AXES) {
    if (res.ties.includes(a.key)) {
      const fb = tieFallback?.[a.key]
      out[a.key] = fb && (fb === a.first || fb === a.second) ? fb : a.second
    } else {
      out[a.key] = res.leading[a.key]
    }
  }
  return out
}

function lettersFromType(type: string): Record<Axis, Letter> {
  const out = {} as Record<Axis, Letter>
  AXES.forEach((a, i) => {
    out[a.key] = type[i] as Letter
  })
  return out
}

function joinLetters(letters: Record<Axis, Letter>): string {
  return AXES.map((a) => letters[a.key]).join('')
}

function blockOf(res: AxesResult, letters: Record<Axis, Letter>): PersonaBlock {
  const undetermined = undeterminedOf(res.pct)
  return {
    type: undetermined.length >= 2 ? null : joinLetters(letters),
    axes: { ...res.pct },
    sample: res.sample,
    undetermined
  }
}

/** 本地日期键，用于「连续 3 个自然日」计数 */
export function dayKey(ts: number): string {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/**
 * 主人格防抖：新字母要在同一轴连续 3 个自然日达到 ≥55% 才切换。
 * 不满足时保留旧字母、只更新百分比；首次生成（没有旧类型）直接落定。
 */
function applyDebounce(
  prev: Persona | null,
  pct: Record<Axis, number>,
  letters: Record<Axis, Letter>,
  now: number
): { letters: Record<Axis, Letter>; pending: Persona['pending'] } {
  const prevType = prev?.main?.type ?? null
  if (!prevType || prevType.length !== 4) return { letters, pending: {} }

  const today = dayKey(now)
  const finalLetters = { ...letters }
  const pending: Persona['pending'] = {}

  AXES.forEach((a, i) => {
    const old = prevType[i] as Letter
    const cand = letters[a.key]
    if (cand === old) return

    if (shareOf(pct, a.key, cand) < WEAK_HIGH) {
      finalLetters[a.key] = old
      return
    }

    const p = prev?.pending?.[a.key]
    const same = p && p.letter === cand
    const days = same ? (p.lastDay === today ? p.days : p.days + 1) : 1

    if (days >= SWITCH_DAYS) return // finalLetters 保持 cand，切换生效
    finalLetters[a.key] = old
    pending[a.key] = { letter: cand, days, lastDay: today }
  })

  return { letters: finalLetters, pending }
}

export interface ComputeInput {
  cards: Pick<KnowledgeCard, 'baseId' | 'createdAt'>[]
  prev?: Persona | null
  now?: number
}

export function computePersona({ cards, prev = null, now = Date.now() }: ComputeInput): Persona {
  const cutoff = now - RECENT_DAYS * 24 * 60 * 60 * 1000
  const all = computeAxes(cards)
  const recent = computeAxes(cards.filter((c) => c.createdAt >= cutoff))

  let main: PersonaBlock | null = null
  let pending: Persona['pending'] = {}
  if (all.sample >= MIN_SAMPLE) {
    const prevLetters = prev?.main?.type ? lettersFromType(prev.main.type) : undefined
    const raw = lettersOf(all, prevLetters)
    const applied = applyDebounce(prev, all.pct, raw, now)
    pending = applied.pending
    main = blockOf(all, applied.letters)
  }

  let recentBlock: PersonaBlock | null = null
  if (recent.sample >= MIN_SAMPLE) {
    const base = main?.type ? lettersFromType(main.type) : undefined
    recentBlock = blockOf(recent, lettersOf(recent, base))
  } else if (main) {
    recentBlock = { ...main, sample: recent.sample, fallback: true }
  }

  return {
    main,
    recent: recentBlock,
    pending,
    singleBase: all.baseCount === 1,
    updatedAt: now
  }
}

const KEY = 'knowledgePersona'

/** 人格页的状态标签，文案见设计文档第 6 节 */
export function statusChips(p: Persona | null): string[] {
  const main = p?.main
  // 观察中的状态由页面的标题句承担，这里不再重复出标签
  if (!main) return []

  const chips: string[] = []
  if (!main.type) chips.push('两轴以上未定')
  else if (main.undetermined.length === 1) chips.push('1 轴未定')
  if (Object.keys(p?.pending ?? {}).length > 0) chips.push('倾向变化中，暂不切换')
  if (p?.singleBase) chips.push('样本单一')

  const recent = p?.recent
  if (recent?.fallback) chips.push('近期样本不足，先沿用主人格')
  else if (recent && main.type && recent.type === main.type) chips.push('近期一致')
  return chips
}

/** 缓存用手动读写：人格按事件失效，不用 cached() 的 TTL */
export async function savePersona(p: Persona): Promise<Persona> {
  await db.kv.put({ key: KEY, value: p, at: Date.now() })
  return p
}

export async function loadPersona(): Promise<Persona> {
  const row = await db.kv.get(KEY)
  if (row?.value) return row.value as Persona
  const cards = await db.cards.toArray()
  return savePersona(computePersona({ cards }))
}

export async function refreshPersona(): Promise<Persona> {
  const [all, row] = await Promise.all([db.cards.toArray(), db.kv.get(KEY)])
  const prev = (row?.value as Persona | undefined) ?? null
  const cards = all
  return savePersona(computePersona({ cards, prev }))
}

let timer: ReturnType<typeof setTimeout> | null = null
let resolvers: ((p: Persona) => void)[] = []

/** 300–500ms 防抖后重算，多个调用共享同一次计算 */
export function schedulePersonaRefresh(ms = 400): Promise<Persona> {
  const task = new Promise<Persona>((res) => resolvers.push(res))
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void refreshPersona().then((p) => {
      const list = resolvers
      resolvers = []
      list.forEach((r) => r(p))
    })
  }, ms)
  return task
}

/** 类型对应的知识库（仅 8 个锚点类型），气泡文案用 */
export function baseOfType(type: string): VoteBase | null {
  for (const [id, votes] of Object.entries(BASE_VOTES)) {
    if (joinLetters(votes as Record<Axis, Letter>) === type) return id as VoteBase
  }
  return null
}
