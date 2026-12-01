/**
 * 页面内浮宠演示（仅浏览器预览用，不是系统常驻窗口）。
 * 拖拽用 pointer capture，位置以右下角为原点。
 */
import { useRef, useState } from 'react'
import { BookOpen, EyeOff, Search, Volume2, VolumeX } from 'lucide-react'
import { PetAvatar } from '@/pet/PetAvatar'

interface Props {
  skin: number
  name: string
  quiet: boolean
  muted: boolean
  onDiscover: () => void
  onLibrary: () => void
  onToggleMute: () => void
  onHide: () => void
}

export default function FloatingPet({
  skin,
  name,
  quiet,
  muted,
  onDiscover,
  onLibrary,
  onToggleMute,
  onHide
}: Props) {
  const [menu, setMenu] = useState(false)
  const [pos, setPos] = useState({ x: 80, y: 100 })
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null)

  return (
    <div className="floating-pet" style={{ right: pos.x, bottom: pos.y }}>
      <div
        className="float-handle"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current)
            setPos({
              x: Math.max(0, Math.min(window.innerWidth - 160, drag.current.px + drag.current.x - e.clientX)),
              y: Math.max(0, Math.min(window.innerHeight - 210, drag.current.py + drag.current.y - e.clientY))
            })
        }}
        onPointerUp={() => {
          drag.current = null
        }}
      >
        拖动看山 · 浏览器演示
      </div>
      <button className="float-body" onClick={() => setMenu(!menu)}>
        <PetAvatar skin={skin} state="idle" size={120} label={name} />
      </button>
      {menu && (
        <div className="float-menu">
          <strong>{quiet ? '安静陪着你' : '今天想一起探索什么？'}</strong>
          <button onClick={onDiscover}>
            <Search size={14} />
            提个问题
          </button>
          <button onClick={onLibrary}>
            <BookOpen size={14} />
            看看知识卡
          </button>
          <button onClick={onToggleMute}>
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            切换静音偏好
          </button>
          <button onClick={onHide}>
            <EyeOff size={14} />
            隐藏看山
          </button>
        </div>
      )}
    </div>
  )
}
