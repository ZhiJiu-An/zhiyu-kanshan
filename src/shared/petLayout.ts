/**
 * 桌宠窗口与形象的几何常量。
 * 主进程用它定位窗口，渲染层用它排版形象，两边必须读同一份，避免漂移。
 */

/** 形象宽度（窗口内的实际像素宽度） */
export const AVATAR_W = 168

/** 形象与窗口左右边缘的留白 */
export const SIDE_PAD = 23

/** 形象底部与窗口底部的留白 */
export const BOTTOM_PAD = 0

/** 四档窗口尺寸：待机 / 紧凑消息 / 完整气泡 / 聊天面板 */
export const PET_SIZES = {
  idle: { width: 214, height: 244 },
  compact: { width: 380, height: 330 },
  bubble: { width: 380, height: 486 },
  /** 聊天面板：消息区 + 输入区，比气泡更高 */
  chat: { width: 400, height: 560 }
} as const

export type PetSizeMode = keyof typeof PET_SIZES

/** 窗口展开方向：右半区固定右边缘，左半区固定左边缘 */
export type PetSide = 'left' | 'right'

export function isPetSizeMode(value: unknown): value is PetSizeMode {
  return value === 'idle' || value === 'compact' || value === 'bubble' || value === 'chat'
}
