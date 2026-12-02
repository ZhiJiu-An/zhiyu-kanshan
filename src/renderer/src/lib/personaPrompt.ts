/**
 * 人格 → 说话风格提示词。
 *
 * 三档来源：自定义 → 养成人格（样本达到门槛）→ 内置基线。
 * 全部是纯函数：同一份输入必得同一份文本，方便单测与设置页示例复用。
 *
 * 四轴口径与 lib/persona.ts 一致：axes 存每对里第一个字母（E/S/T/J）的占比，
 * 45%–55% 之间视为未定，与人格页的展示规则保持同一套阈值。
 */
import type { Axis, Persona } from '@/lib/persona'
import { AXES, MIN_SAMPLE } from '@/lib/persona'
import type { PersonaVoiceSetting } from '@/lib/personaVoice'

export type VoiceSource = 'custom' | 'cultivated' | 'baseline'

export interface VoiceResolution {
  source: VoiceSource
  /** 供设置页展示的简短原因 */
  reason?: string
}

export interface ComposedVoice {
  source: VoiceSource
  /** 风格描述，不含身份与硬约束 */
  text: string
  /** 三条离线示例句，设置页直接展示 */
  examples: string[]
}

/** 每轴两个方向的语气短句：[第一个字母方向, 第二个字母方向] */
const AXIS_LINES: Record<Axis, [string, string]> = {
  EI: ['想到就说，不端着', '先想清楚再开口'],
  SN: ['讲具体的事，少说空话', '爱往远处联想，但落得回来'],
  TF: ['先把道理讲明白', '先照顾感受，再讲道理'],
  JP: ['喜欢给出下一步', '留点余地，不急着定']
}

type Group = 'NT' | 'NF' | 'SJ' | 'SP'

const GROUP_LINES: Record<Group, string> = {
  NT: '习惯先给结论，再拆结构',
  NF: '说话带点温度，愿意接住情绪',
  SJ: '务实，按步骤来',
  SP: '轻快、具体，愿意试'
}

const BASELINE_TONE = '不急，慢慢说'
const BASELINE_TEXT = '你说话像一位一起读书的朋友：不端着，愿意把复杂的事说简单。'

const SAMPLE_BODIES = [
  '这条我先记下，等你想细看再说。',
  '要动手的话，先从最小的一步开始。',
  '这个我不太确定，先别当成结论。'
]

/** 固定三条行为约束，任何来源都必须带上 */
export const VOICE_CONSTRAINTS = [
  '语气约束一：短句优先，一次只讲一件事，不要长篇罗列。',
  '语气约束二：不要说“作为一个 AI”之类的话，你就是看山。',
  '语气约束三：不确定的事情直接说不确定，不要编造出处或数据。'
] as const

export interface IdentityContext {
  petName: string
  userName: string
}

function groupOf(type: string): Group {
  if (type[1] === 'N') return type[2] === 'F' ? 'NF' : 'NT'
  return type[3] === 'J' ? 'SJ' : 'SP'
}

/** 自定义内容里取第一行作为语气标签，用于示例句开头 */
function firstLine(s: string): string {
  return s.split('\n').find((line) => line.trim())?.trim() ?? ''
}

export function resolveVoice(
  setting: PersonaVoiceSetting | null,
  persona: Persona | null
): VoiceResolution {
  const hasCustom =
    !!setting &&
    setting.source === 'custom' &&
    !!(setting.style.trim() || setting.avoid.trim())
  if (hasCustom) return { source: 'custom', reason: '使用你写的说话风格' }

  const main = persona?.main
  if (main && main.sample >= MIN_SAMPLE) {
    return { source: 'cultivated', reason: main.type ? `跟随养成：${main.type}` : '跟随养成' }
  }

  return { source: 'baseline', reason: '样本还不够，先用基线语气' }
}

function cultivatedTone(persona: Persona): string {
  const main = persona.main
  if (!main) return BASELINE_TONE
  const lines: string[] = []
  for (const a of AXES) {
    if (main.undetermined.includes(a.key)) continue
    const pct = main.axes[a.key]
    lines.push(AXIS_LINES[a.key][pct >= 55 ? 0 : 1])
  }
  const typeLine = main.type ? GROUP_LINES[groupOf(main.type)] : ''
  if (typeLine) lines.push(typeLine)
  return lines.length ? lines.join('；') : BASELINE_TONE
}

function examplesOf(tone: string): string[] {
  return [tone, ...SAMPLE_BODIES.slice(0, 2)]
}

export function composeVoice(
  source: VoiceSource,
  persona: Persona | null,
  setting: PersonaVoiceSetting | null = null
): ComposedVoice {
  if (source === 'custom' && setting) {
    const parts = setting.style ? [`你说话的风格：${setting.style}`] : []
    if (setting.avoid) parts.push(`以下事情不要做：${setting.avoid.replace(/\n/g, '；')}`)
    if (!parts.length) parts.push(BASELINE_TEXT)
    const tone = firstLine(setting.style) || '按你的要求来'
    return { source, text: parts.join('\n'), examples: examplesOf(tone) }
  }

  if (source === 'cultivated' && persona?.main && persona.main.sample >= MIN_SAMPLE) {
    return { source, text: `你的说话风格：${cultivatedTone(persona)}。`, examples: examplesOf(cultivatedTone(persona)) }
  }

  return { source: 'baseline', text: BASELINE_TEXT, examples: examplesOf(BASELINE_TONE) }
}

/** 最终系统提示词：身份 + 风格 + 三条硬约束；identity 缺省时沿用默认名字 */
export function voiceSystemPrompt(
  setting: PersonaVoiceSetting | null,
  persona: Persona | null,
  identity?: IdentityContext | null
): string {
  const { source } = resolveVoice(setting, persona)
  const { text } = composeVoice(source, persona, setting)
  const petName = identity?.petName.trim() || '看山'
  const userName = identity?.userName.trim() || '用户'
  const identityLine = `你是「${petName}」，一只住在用户桌面上的知识宠物，陪${userName}一起探索世界。`
  const constraints = VOICE_CONSTRAINTS.map((line) => line.replaceAll('看山', petName))
  return [identityLine, text, ...constraints].join('\n')
}