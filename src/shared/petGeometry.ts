/**
 * 浮宠窗口几何：把「形象底部中点 → 窗口矩形」的换算独立成纯函数。
 * 主进程只负责取显示器、写窗口、落盘，多屏与混合缩放的边界可以在单测里覆盖。
 */
import { AVATAR_W, BOTTOM_PAD, PET_SIZES, type PetSide, type PetSizeMode, SIDE_PAD } from './petLayout'

export interface GeoPoint {
  x: number
  y: number
}

export interface GeoRect {
  x: number
  y: number
  width: number
  height: number
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

/** 点到矩形的距离平方，点在矩形内部为 0 */
function distance2ToRect(point: GeoPoint, rect: GeoRect): number {
  const dx = Math.max(rect.x - point.x, 0, point.x - (rect.x + rect.width))
  const dy = Math.max(rect.y - point.y, 0, point.y - (rect.y + rect.height))
  return dx * dx + dy * dy
}

/** 点所在的工作区；不在任何工作区内时取最近的一块（负坐标副屏、跨屏边界都适用） */
export function workAreaAt(point: GeoPoint, areas: GeoRect[]): GeoRect {
  if (areas.length === 0) throw new Error('workAreaAt 需要至少一个工作区')
  let best = areas[0]
  let bestDistance = distance2ToRect(point, best)
  for (const area of areas) {
    const distance = distance2ToRect(point, area)
    if (distance < bestDistance) {
      best = area
      bestDistance = distance
    }
  }
  return best
}

export function isInside(bounds: GeoRect, area: GeoRect): boolean {
  return (
    bounds.x >= area.x &&
    bounds.y >= area.y &&
    bounds.x + bounds.width <= area.x + area.width &&
    bounds.y + bounds.height <= area.y + area.height
  )
}

/** 夹回工作区：尺寸不变，左上角不越界（工作区比窗口还小时靠左上） */
export function clampToArea(bounds: GeoRect, area: GeoRect): GeoRect {
  return {
    width: bounds.width,
    height: bounds.height,
    x: clamp(bounds.x, area.x, area.x + area.width - bounds.width),
    y: clamp(bounds.y, area.y, area.y + area.height - bounds.height)
  }
}

/** 形象底部中点 + 档位 + 展开方向 → 窗口矩形（未夹取） */
export function rawBoundsAt(anchor: GeoPoint, mode: PetSizeMode, side: PetSide): GeoRect {
  const { width, height } = PET_SIZES[mode]
  const x = side === 'right' ? anchor.x - width + SIDE_PAD + AVATAR_W / 2 : anchor.x - SIDE_PAD - AVATAR_W / 2
  const y = anchor.y - height + BOTTOM_PAD
  return { x: Math.round(x), y: Math.round(y), width, height }
}

/** 窗口矩形 → 形象底部中点；与 rawBoundsAt 互为反算 */
export function anchorOf(bounds: GeoRect, side: PetSide): GeoPoint {
  const x =
    side === 'right' ? bounds.x + bounds.width - SIDE_PAD - AVATAR_W / 2 : bounds.x + SIDE_PAD + AVATAR_W / 2
  const y = bounds.y + bounds.height - BOTTOM_PAD
  return { x: Math.round(x), y: Math.round(y) }
}

/** 默认落点：工作区右下角，距右边缘 24px */
export function defaultAnchor(area: GeoRect): GeoPoint {
  return {
    x: area.x + area.width - 24 - SIDE_PAD - AVATAR_W / 2,
    y: area.y + area.height - 24
  }
}

/**
 * 锚点 + 档位 + 工作区 → 最终窗口矩形与展开方向。
 * 先按锚点所在半区选方向；装不下时翻到另一侧，最后才夹回工作区。
 * 两条边都不越界时，anchorOf(bounds, side) 必然回到原锚点。
 */
export function placeIn(anchor: GeoPoint, mode: PetSizeMode, area: GeoRect): { bounds: GeoRect; side: PetSide } {
  const preferred: PetSide = anchor.x >= area.x + area.width / 2 ? 'right' : 'left'
  const primary = rawBoundsAt(anchor, mode, preferred)
  if (isInside(primary, area)) return { bounds: primary, side: preferred }

  const alternate: PetSide = preferred === 'right' ? 'left' : 'right'
  const flipped = rawBoundsAt(anchor, mode, alternate)
  if (isInside(flipped, area)) return { bounds: flipped, side: alternate }

  return { bounds: clampToArea(primary, area), side: preferred }
}