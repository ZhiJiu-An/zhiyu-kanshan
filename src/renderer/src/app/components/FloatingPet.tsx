/**
 * 浏览器演示版的页面内浮宠。
 *
 * 直接复用 Electron 的桌宠组件 `PetApp`，把两件只有桌面窗口才有的能力换成本地实现：
 * - `petResize`：改成调整这个容器的宽高（气泡展开 / 聊天面板）；
 * - `petDrag`：改成移动容器的固定定位坐标。
 * 两件事都由 mock 层广播事件驱动，`PetApp` 本身不需要改动。
 */
import { useCallback, useEffect, useRef } from 'react'
import type { PetSizeMode } from '@shared/petLayout'
import { PET_SIZES } from '@shared/petLayout'
import { PetApp } from '@/pet/PetApp'

/** 距离窗口右侧 / 底部的初始留白 */
const EDGE_RIGHT = 24
const EDGE_BOTTOM = 12
/** 拖动时与窗口边缘保持的最小距离 */
const EDGE_MIN = 8

interface Pos {
  left: number
  top: number
}

function clamp(pos: Pos, width: number, height: number): Pos {
  const maxLeft = Math.max(EDGE_MIN, window.innerWidth - width - EDGE_MIN)
  const maxTop = Math.max(EDGE_MIN, window.innerHeight - height - EDGE_MIN)
  return {
    left: Math.min(Math.max(EDGE_MIN, pos.left), maxLeft),
    top: Math.min(Math.max(EDGE_MIN, pos.top), maxTop)
  }
}

export default function FloatingPet() {
  const elRef = useRef<HTMLDivElement | null>(null)
  const modeRef = useRef<PetSizeMode>('idle')
  const posRef = useRef<Pos>({
    left: window.innerWidth - PET_SIZES.idle.width - EDGE_RIGHT,
    top: window.innerHeight - PET_SIZES.idle.height - EDGE_BOTTOM
  })

  /** 把当前模式与坐标写回容器；尺寸变化时保持右下角不动，气泡朝左上展开 */
  const apply = useCallback((anchor: 'bottom-right' | 'none' = 'none', prev?: PetSizeMode) => {
    const el = elRef.current
    if (!el) return
    const size = PET_SIZES[modeRef.current]
    if (anchor === 'bottom-right' && prev) {
      const before = PET_SIZES[prev]
      posRef.current = {
        left: posRef.current.left - (size.width - before.width),
        top: posRef.current.top - (size.height - before.height)
      }
    }
    posRef.current = clamp(posRef.current, size.width, size.height)
    el.style.width = `${size.width}px`
    el.style.height = `${size.height}px`
    el.style.left = `${posRef.current.left}px`
    el.style.top = `${posRef.current.top}px`
  }, [])

  useEffect(() => {
    apply()

    const onResize = (e: Event) => {
      const next = (e as CustomEvent<{ mode?: PetSizeMode }>).detail?.mode
      if (!next || !PET_SIZES[next] || next === modeRef.current) return
      const prev = modeRef.current
      modeRef.current = next
      apply('bottom-right', prev)
    }

    let dragging = false
    let hasOrigin = false
    let startX = 0
    let startY = 0
    let startPos: Pos = { left: 0, top: 0 }

    // 拖动由 PetApp 的 mousedown 触发，这里只负责跟随鼠标移动容器
    const onDrag = (e: Event) => {
      dragging = (e as CustomEvent<{ active?: boolean }>).detail?.active === true
      hasOrigin = false
    }
    const onMouseMove = (e: MouseEvent) => {
      if (!dragging) return
      if (!hasOrigin) {
        hasOrigin = true
        startX = e.clientX
        startY = e.clientY
        startPos = { ...posRef.current }
        return
      }
      const size = PET_SIZES[modeRef.current]
      posRef.current = clamp(
        { left: startPos.left + (e.clientX - startX), top: startPos.top + (e.clientY - startY) },
        size.width,
        size.height
      )
      const el = elRef.current
      if (!el) return
      el.style.left = `${posRef.current.left}px`
      el.style.top = `${posRef.current.top}px`
    }
    const onMouseUp = () => {
      dragging = false
    }
    // 浏览器窗口缩放后把浮宠收回可视区
    const onWindowResize = () => apply()

    window.addEventListener('kanshan:pet-resize', onResize)
    window.addEventListener('kanshan:pet-drag', onDrag)
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    window.addEventListener('blur', onMouseUp)
    window.addEventListener('resize', onWindowResize)
    return () => {
      window.removeEventListener('kanshan:pet-resize', onResize)
      window.removeEventListener('kanshan:pet-drag', onDrag)
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
      window.removeEventListener('blur', onMouseUp)
      window.removeEventListener('resize', onWindowResize)
    }
  }, [apply])

  return (
    <div
      ref={elRef}
      className="floating-pet"
      style={{
        width: PET_SIZES.idle.width,
        height: PET_SIZES.idle.height,
        left: posRef.current.left,
        top: posRef.current.top
      }}
    >
      <style>
        {`@media (max-width: 900px){.floating-pet{display:none}}
        /* 浏览器演示版只用静态形象，不播放待机动画与浮动微动效 */
        .floating-pet .pa-bob,
        .floating-pet .pa-video,
        .floating-pet .pet-micro-sway .pet-avatar-slot,
        .floating-pet .pet-micro-look .pet-avatar-slot,
        .floating-pet .pet-micro-hop .pet-avatar-slot{animation:none !important}`}
      </style>
      <PetApp staticPet />
    </div>
  )
}