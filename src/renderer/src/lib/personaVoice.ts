/**
 * 说话风格设置：来源开关 + 自定义文本。
 *
 * 存在 Dexie `kv` 而不是 config.json：备份的 kv 白名单能直接带走它，
 * Web 预览与桌面端走同一条读写路径，不需要再过一层 IPC。
 */
import { db } from '@/db'

export const VOICE_KEY = 'personaVoice'
export const STYLE_MAX = 200
export const AVOID_MAX = 120

export type VoiceSource = 'custom' | 'cultivated'

export interface PersonaVoiceSetting {
  source: VoiceSource
  /** 一句话风格描述 */
  style: string
  /** 「不要做」清单，可空 */
  avoid: string
  updatedAt: number
}

/** 折叠空行与多余空格，只留下真正的内容行 */
function tidy(v: string): string {
  return v
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

function clip(s: string, max: number): string {
  return Array.from(s).slice(0, max).join('')
}

export interface NormalizedCustom {
  style: string
  avoid: string
  /** 是否因超长被截断，设置页据此提示 */
  truncated: boolean
}

export function normalizeCustom(style: string, avoid: string): NormalizedCustom {
  const s = tidy(style)
  const a = tidy(avoid)
  return {
    style: clip(s, STYLE_MAX),
    avoid: clip(a, AVOID_MAX),
    truncated: Array.from(s).length > STYLE_MAX || Array.from(a).length > AVOID_MAX
  }
}

function isValid(v: unknown): v is PersonaVoiceSetting {
  if (!v || typeof v !== 'object') return false
  const o = v as Record<string, unknown>
  return (
    (o.source === 'custom' || o.source === 'cultivated') &&
    typeof o.style === 'string' &&
    typeof o.avoid === 'string' &&
    typeof o.updatedAt === 'number'
  )
}

export async function loadPersonaVoice(): Promise<PersonaVoiceSetting | null> {
  const row = await db.kv.get(VOICE_KEY)
  return isValid(row?.value) ? row.value : null
}

export interface SaveVoiceInput {
  source: VoiceSource
  style: string
  avoid: string
}

export interface SaveVoiceResult {
  setting: PersonaVoiceSetting | null
  truncated: boolean
}

/**
 * 保存设置。自定义内容全是空白时删除记录并回落到养成人格，
 * 避免把空风格写进提示词让模型自由发挥。
 */
export async function savePersonaVoice(input: SaveVoiceInput): Promise<SaveVoiceResult> {
  const { style, avoid, truncated } = normalizeCustom(input.style, input.avoid)
  if (input.source === 'custom' && !style && !avoid) {
    await db.kv.delete(VOICE_KEY)
    return { setting: null, truncated: false }
  }
  const setting: PersonaVoiceSetting = {
    source: input.source,
    style,
    avoid,
    updatedAt: Date.now()
  }
  await db.kv.put({ key: VOICE_KEY, value: setting, at: setting.updatedAt })
  return { setting, truncated }
}