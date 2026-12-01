/**
 * 桌宠配置的共享契约与归一化逻辑。
 * 主进程读写 config.json、渲染层设置页与浮宠都按这里的形状理解字段。
 */

export type PetReminders = 'high' | 'low' | 'off'

export interface PetQuietHours {
  enabled: boolean
  /** HH:mm */
  start: string
  /** HH:mm */
  end: string
}

export interface PetConfig {
  /** 喂食互动：关掉后右键菜单里不出现「喂食」 */
  feed: boolean
  /** 饱食度与能量：关掉后保留喂食动画，但不计能量、不掉饱食度 */
  energy: boolean
  /** 当前穿着的皮肤序号（public/pets/{skin}.webp） */
  skin: number
  /** 专注模式：不主动冒泡 */
  quiet: boolean
  /** 静音：长期降低打扰 */
  muted: boolean
  /** 临时静音到期时间（ms），null 表示没有临时静音 */
  mutedUntil: number | null
  /** 安静时段：只拦截主动冒泡，不影响点击互动 */
  quietHours: PetQuietHours
  /** 主动提醒频率：24 小时内不超过 3 次 / 1 次，或关闭 */
  reminders: PetReminders
  /** 减少动效：主窗口与浮宠都关闭动画 */
  reduced: boolean
  /** 待办提醒：与内容推荐的 reminders 配额相互独立，可单独关闭 */
  todoReminder: boolean
}

export const DEFAULT_QUIET_HOURS: PetQuietHours = {
  enabled: false,
  start: '23:00',
  end: '08:00'
}

export const DEFAULT_PET_CONFIG: PetConfig = {
  feed: true,
  energy: true,
  skin: 0,
  quiet: false,
  muted: false,
  mutedUntil: null,
  quietHours: { ...DEFAULT_QUIET_HOURS },
  reminders: 'low',
  reduced: false,
  todoReminder: true
}

/** 旧版本的文案值也接受，统一归一成新枚举 */
const REMINDER_ALIASES: Record<string, PetReminders> = {
  每天三次: 'high',
  每天一次: 'low',
  关闭主动提醒: 'off',
  high: 'high',
  low: 'low',
  off: 'off'
}

export function normalizeReminders(value: unknown): PetReminders {
  return typeof value === 'string' && REMINDER_ALIASES[value] ? REMINDER_ALIASES[value] : 'low'
}

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

function isTimeText(value: unknown): value is string {
  return typeof value === 'string' && HHMM.test(value)
}

export function normalizeQuietHours(value: unknown): PetQuietHours {
  const v = (value ?? {}) as Partial<PetQuietHours>
  return {
    enabled: v.enabled === true,
    start: isTimeText(v.start) ? v.start : DEFAULT_QUIET_HOURS.start,
    end: isTimeText(v.end) ? v.end : DEFAULT_QUIET_HOURS.end
  }
}

/** 把磁盘上的旧配置补全成当前形状；不抛错，坏值一律回退默认 */
export function normalizePetConfig(value: unknown): PetConfig {
  const v = (value ?? {}) as Partial<PetConfig>
  return {
    feed: v.feed !== false,
    energy: v.energy !== false,
    skin:
      typeof v.skin === 'number' && Number.isInteger(v.skin)
        ? Math.min(7, Math.max(0, v.skin))
        : DEFAULT_PET_CONFIG.skin,
    quiet: v.quiet === true,
    muted: v.muted === true,
    mutedUntil: typeof v.mutedUntil === 'number' && Number.isFinite(v.mutedUntil) ? v.mutedUntil : null,
    quietHours: normalizeQuietHours(v.quietHours),
    reminders: normalizeReminders(v.reminders),
    reduced: v.reduced === true,
    // 老 config.json 没有这个字段，缺省视为开启
    todoReminder: v.todoReminder !== false
  }
}

/** 当前是否处于有效静音：长期静音，或临时静音尚未到期 */
export function isMutedNow(pet: Pick<PetConfig, 'muted' | 'mutedUntil'>, now = Date.now()): boolean {
  return pet.muted || (pet.mutedUntil !== null && now < pet.mutedUntil)
}
