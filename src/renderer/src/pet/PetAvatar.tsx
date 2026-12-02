import type { PetState } from '@shared/contracts'
import { useEffect, useState } from 'react'

type Props = {
  /** 当前皮肤序号，对应 public/pets/{skin}.webp */
  skin: number
  state?: PetState
  /** 宽度，省略时铺满父容器；高度按图片比例计算 */
  size?: number
  label?: string
  onClick?: () => void
  /** 是否允许皮肤 0 的待机呼吸视频；主窗口里放大展示时关掉，避免视频放大发虚 */
  animated?: boolean
}

const OVERLAY: Partial<Record<PetState, string>> = {
  thinking: 'thinking',
  eating: 'eating',
  sleeping: 'sleeping',
  growing: 'happy',
  sharing: 'happy'
}

const STYLE = `
.pa-wrap{position:relative;display:block;line-height:0;flex-shrink:0;background:none;border:0;padding:0;font:inherit}
.pa-wrap.pa-interactive{cursor:pointer}
.pa-wrap:focus-visible{outline:2px solid #4269dc;outline-offset:4px;border-radius:16px}
.pa-img{display:block;width:100%;height:100%;object-fit:contain;user-select:none;-webkit-user-drag:none}
.pa-video{position:absolute;inset:0;pointer-events:none}
.pa-bob{animation:pa-bob 6s ease-in-out infinite}
.pa-overlay{position:absolute;pointer-events:none;display:flex}
.pa-thinking{top:4%;right:6%;gap:3px;align-items:flex-end}
.pa-thinking i{width:5px;height:5px;border-radius:50%;background:#8ba2d0;animation:pa-dot 1.3s ease-in-out infinite}
.pa-thinking i:nth-child(2){animation-delay:.18s}
.pa-thinking i:nth-child(3){animation-delay:.36s}
.pa-sleeping{top:6%;right:4%;color:#8ba2d0;font-size:12px;font-weight:600;letter-spacing:1px;line-height:1;animation:pa-zzz 2.6s ease-in-out infinite}
.pa-eating{bottom:6%;left:2%;width:26%;height:26%;color:#8ba2d0;animation:pa-fish 1.6s ease-in-out infinite}
.pa-happy{bottom:8%;right:4%;width:22%;height:22%;color:#e2a33c;animation:pa-spark 1.8s ease-in-out infinite}
@keyframes pa-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}
@keyframes pa-dot{0%,80%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-4px);opacity:1}}
@keyframes pa-zzz{0%,100%{transform:translateY(0);opacity:.55}50%{transform:translateY(-5px);opacity:1}}
@keyframes pa-fish{0%,100%{transform:translate(0,0) rotate(0)}50%{transform:translate(3px,-3px) rotate(-8deg)}}
@keyframes pa-spark{0%,100%{transform:scale(.9);opacity:.6}50%{transform:scale(1.08);opacity:1}}
html.reduce-motion .pa-bob,
html.reduce-motion .pa-thinking i,
html.reduce-motion .pa-sleeping,
html.reduce-motion .pa-eating,
html.reduce-motion .pa-happy{animation:none !important}
`

export function PetAvatar({ skin, state = 'idle', size, label = '看山', onClick, animated = true }: Props) {
  const overlay = OVERLAY[state]
  const safeSkin = Number.isFinite(skin) ? Math.max(0, Math.min(7, Math.floor(skin))) : 0
  // 减少动效由根节点 class 控制，监听变化以便实时停掉视频解码
  const [reduced, setReduced] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('reduce-motion')
  )
  const [videoFailed, setVideoFailed] = useState(false)

  useEffect(() => {
    const root = document.documentElement
    const sync = () => setReduced(root.classList.contains('reduce-motion'))
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  // 只有皮肤 0 的待机有呼吸动画；其他皮肤与状态继续用静态立绘
  const showVideo = animated && state === 'idle' && safeSkin === 0 && !reduced && !videoFailed
  const content = (
    <>
      {showVideo && (
        <span className="pa-video" aria-hidden="true">
          <video
            className="pa-img"
            src="./pets/0-idle.webm"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            onError={() => setVideoFailed(true)}
          />
        </span>
      )}
      <img
        className={`pa-img${state === 'idle' ? ' pa-bob' : ''}`}
        src={`./pets/${safeSkin}.webp`}
        alt={`${label} · 看山形象`}
        draggable={false}
        style={showVideo ? { opacity: 0 } : undefined}
      />
      {overlay === 'thinking' && (
        <span className="pa-overlay pa-thinking" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
      {overlay === 'sleeping' && (
        <span className="pa-overlay pa-sleeping" aria-hidden="true">
          Zzz
        </span>
      )}
      {overlay === 'eating' && (
        <svg className="pa-overlay pa-eating" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 12c4-5 10-5 14 0-4 5-10 5-14 0Zm14 0 4-3v6l-4-3Z" fill="currentColor" opacity=".85" />
          <circle cx="8" cy="11.4" r="1" fill="#fff" />
        </svg>
      )}
      {overlay === 'happy' && (
        <svg className="pa-overlay pa-happy" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 2 2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4L12 2Z" fill="currentColor" />
        </svg>
      )}
    </>
  )

  const style = { width: size ? `${size}px` : '100%', aspectRatio: '600 / 680' }

  return (
    <>
      <style>{STYLE}</style>
      {onClick ? (
        <button
          type="button"
          className="pa-wrap pa-interactive"
          style={style}
          onClick={onClick}
          aria-label={`和${label}互动`}
        >
          {content}
        </button>
      ) : (
        <span className="pa-wrap" style={style}>
          {content}
        </span>
      )}
    </>
  )
}
