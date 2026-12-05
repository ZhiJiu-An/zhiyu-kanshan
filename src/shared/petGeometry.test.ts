import { describe, expect, it } from 'vitest'
import { anchorOf, clampToArea, defaultAnchor, placeIn, rawBoundsAt, workAreaAt } from './petGeometry'
import { AVATAR_W, PET_SIZES, SIDE_PAD } from './petLayout'

/** 主屏 + 左侧副屏（Windows 常见布局，副屏坐标为负数） */
const primary = { x: 0, y: 0, width: 1920, height: 1040 }
const leftScreen = { x: -1280, y: 0, width: 1280, height: 984 }

describe('workAreaAt', () => {
  it('按点所在显示器选屏，副屏负坐标同样命中', () => {
    expect(workAreaAt({ x: 200, y: 300 }, [primary, leftScreen])).toBe(primary)
    expect(workAreaAt({ x: -100, y: 300 }, [primary, leftScreen])).toBe(leftScreen)
  })

  it('点不在任何屏内时取最近的一块', () => {
    expect(workAreaAt({ x: 2600, y: 300 }, [primary, leftScreen])).toBe(primary)
    expect(workAreaAt({ x: -2000, y: 300 }, [primary, leftScreen])).toBe(leftScreen)
  })

  it('跨屏边界点归属稳定（命中数组里第一个包含它的工作区）', () => {
    expect(workAreaAt({ x: 0, y: 10 }, [primary, leftScreen])).toBe(primary)
    expect(workAreaAt({ x: 0, y: 10 }, [leftScreen, primary])).toBe(leftScreen)
  })
})

describe('placeIn 与 anchorOf', () => {
  it('右半区贴右边缘，且锚点可无损反算', () => {
    const anchor = { x: 1800, y: 1000 }
    const { bounds, side } = placeIn(anchor, 'idle', primary)
    expect(side).toBe('right')
    expect(anchorOf(bounds, side)).toEqual(anchor)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(primary.x + primary.width)
  })

  it('左半区贴左边缘，且锚点可无损反算', () => {
    const anchor = { x: 200, y: 900 }
    const { bounds, side } = placeIn(anchor, 'idle', primary)
    expect(side).toBe('left')
    expect(anchorOf(bounds, side)).toEqual(anchor)
  })

  it('跨屏后按目标屏重算展开方向', () => {
    const { bounds, side } = placeIn({ x: -1100, y: 900 }, 'idle', leftScreen)
    expect(side).toBe('left')
    expect(bounds.x).toBeGreaterThanOrEqual(leftScreen.x)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(leftScreen.x + leftScreen.width)
  })

  it('顶部装不下时夹回工作区，尺寸与档位保持不变', () => {
    const { bounds } = placeIn({ x: 1800, y: 10 }, 'bubble', primary)
    expect(bounds).toMatchObject({ width: PET_SIZES.bubble.width, height: PET_SIZES.bubble.height })
    expect(bounds.y).toBe(primary.y)
  })

  it('工作区比窗口还小时靠左上，尺寸不缩小', () => {
    const tiny = { x: 100, y: 50, width: 200, height: 200 }
    const bounds = clampToArea(rawBoundsAt({ x: 150, y: 150 }, 'chat', 'left'), tiny)
    expect(bounds).toMatchObject({ x: tiny.x, y: tiny.y, width: PET_SIZES.chat.width, height: PET_SIZES.chat.height })
  })

  it('混合缩放：同一档位在不同 DPI 显示器上按 DIP 保持尺寸并落在工作区内', () => {
    // 2560×1440 @150% → 工作区约 1707×960 DIP
    const hidpi = { x: 1920, y: 0, width: 1707, height: 960 }
    const anchor = { x: 3500, y: 940 }
    const { bounds, side } = placeIn(anchor, 'bubble', hidpi)
    expect(bounds.width).toBe(PET_SIZES.bubble.width)
    expect(bounds.x).toBeGreaterThanOrEqual(hidpi.x)
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(hidpi.x + hidpi.width)
    expect(anchorOf(bounds, side)).toEqual(anchor)
  })
})

describe('defaultAnchor', () => {
  it('落在工作区右下角，形象距右边缘 24px', () => {
    const anchor = defaultAnchor(primary)
    expect(anchor.y).toBe(primary.y + primary.height - 24)
    expect(anchor.x).toBe(primary.x + primary.width - 24 - SIDE_PAD - AVATAR_W / 2)
    expect(placeIn(anchor, 'idle', primary).side).toBe('right')
  })
})