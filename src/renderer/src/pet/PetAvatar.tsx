import type { PetState } from '@shared/contracts'
import { useEffect, useRef, useState } from 'react'

type Props = {
  /** 当前皮肤序号，对应 public/pets/{skin}.webp */
  skin: number
  state?: PetState
  /** 宽度，省略时铺满父容器；高度按图片比例计算 */
  size?: number
  label?: string
  onClick?: () => void
  /** 是否允许皮肤 0 的状态视频；主窗口里放大展示时关掉，避免视频放大发虚 */
  animated?: boolean
  /** 一次性状态（wave / yawn）播完后通知外部回到 idle */
  onStateDone?: (state: PetState) => void
}

/** 状态 → 视频源；sharing / waiting / growing 继续用待机视频加叠加图标 */
const VIDEO_SRC: Record<PetState, string> = {
  idle: './pets/0-idle.webm',
  thinking: './pets/0-think.webm',
  eating: './pets/0-eat.webm',
  sleeping: './pets/0-sleep.webm',
  wave: './pets/0-wave.webm',
  yawn: './pets/0-yawn.webm',
  sharing: './pets/0-idle.webm',
  waiting: './pets/0-idle.webm',
  growing: './pets/0-idle.webm'
}

/** 只播一次的状态 */
const ONE_SHOT: ReadonlySet<PetState> = new Set(['wave', 'yawn'])

/** 有专属视频、不需要叠加图标的状态 */
const OWN_VIDEO: ReadonlySet<PetState> = new Set(['thinking', 'eating', 'sleeping'])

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

export function PetAvatar({
  skin,
  state = 'idle',
  size,
  label = '看山',
  onClick,
  animated = true,
  onStateDone
}: Props) {
  const safeSkin = Number.isFinite(skin) ? Math.max(0, Math.min(7, Math.floor(skin))) : 0
  const videoSrc = VIDEO_SRC[state]
  const oneShot = ONE_SHOT.has(state)
  // 减少动效由根节点 class 控制，监听变化以便实时停掉视频解码
  const [reduced, setReduced] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('reduce-motion')
  )
  // 失败与透明通道探测都按视频源记录，切换状态时自然重新探测，一个源失败不影响其他状态
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const [alphaSrc, setAlphaSrc] = useState<string | null>(null)
  const [alphaValue, setAlphaValue] = useState<'pending' | 'ok' | 'lost'>('pending')
  const [stillAnimFailedSrc, setStillAnimFailedSrc] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const root = document.documentElement
    const sync = () => setReduced(root.classList.contains('reduce-motion'))
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  const videoFailed = failedSrc === videoSrc
  const alpha = alphaSrc === videoSrc ? alphaValue : 'pending'
  const stillAnimFailed = stillAnimFailedSrc === videoSrc

  // 只有皮肤 0 播放状态视频；其他皮肤与「减少动效」继续用静态立绘 + 叠加
  const allowAnim = animated && safeSkin === 0 && !reduced
  const showVideo = allowAnim && !videoFailed && alpha !== 'lost'
  // 待机类状态在视频不可用时改用同款透明动图，其余状态回退静态立绘 + 叠加图标
  const useStillAnim =
    allowAnim && !showVideo && videoSrc === VIDEO_SRC.idle && !stillAnimFailed
  // 有专属视频的状态由视频表达，不再叠加图标
  const overlay = showVideo && OWN_VIDEO.has(state) ? undefined : OVERLAY[state]

  // 一次性动画：ended 或 1.2 倍时长兜底后通知外部回 idle；视频不可用时立即回退，避免卡住
  useEffect(() => {
    if (!oneShot) return
    // 非皮肤 0、关闭动效或减少动效时没有视频可播，直接回待机，避免卡在一次性状态
    if (!allowAnim) {
      onStateDone?.(state)
      return
    }
    if (!showVideo) {
      if (videoFailed || alpha === 'lost') onStateDone?.(state)
      return
    }
    const video = videoRef.current
    if (!video) return
    let timer = 0
    // 重复通知无副作用：外部只在仍处于该一次性状态时才切回 idle
    const done = () => onStateDone?.(state)
    const arm = () => {
      window.clearTimeout(timer)
      const seconds = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4
      timer = window.setTimeout(done, seconds * 1200)
    }
    if (video.readyState >= 1) arm()
    video.addEventListener('loadedmetadata', arm)
    video.addEventListener('ended', done)
    return () => {
      window.clearTimeout(timer)
      video.removeEventListener('loadedmetadata', arm)
      video.removeEventListener('ended', done)
    }
  }, [oneShot, allowAnim, showVideo, videoFailed, alpha, onStateDone, state])

  // 视频解码出首帧后抽一帧到画布，读左上角像素的透明度：
  // 透明说明 alpha 正常；不透明说明浏览器丢掉了透明通道，改用动图兜底
  useEffect(() => {
    if (!showVideo || alpha !== 'pending') return
    const video = videoRef.current
    if (!video) return
    let cancelled = false
    const probe = () => {
      if (cancelled || video.videoWidth === 0) return
      try {
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(video, 0, 0)
        const corner = ctx.getImageData(0, 0, 2, 2).data
        setAlphaSrc(videoSrc)
        setAlphaValue(corner[3] > 16 ? 'lost' : 'ok')
      } catch {
        // 读不到像素（例如 file:// 协议下画布被污染）时按支持透明通道处理
        setAlphaSrc(videoSrc)
        setAlphaValue('ok')
      }
    }
    if (video.readyState >= 2) probe()
    video.addEventListener('loadeddata', probe)
    return () => {
      cancelled = true
      video.removeEventListener('loadeddata', probe)
    }
  }, [showVideo, alpha, videoSrc])

  const content = (
    <>
      {showVideo && (
        <span className="pa-video" aria-hidden="true">
          <video
            key={videoSrc}
            ref={videoRef}
            className="pa-img"
            src={videoSrc}
            autoPlay
            muted
            loop={!oneShot}
            playsInline
            preload="auto"
            style={{ opacity: alpha === 'ok' ? 1 : 0 }}
            onError={() => setFailedSrc(videoSrc)}
          />
        </span>
      )}
      <img
        className={`pa-img${state === 'idle' ? ' pa-bob' : ''}`}
        src={useStillAnim ? './pets/0-idle.webp' : `./pets/${safeSkin}.webp`}
        alt={`${label} · 看山形象`}
        draggable={false}
        style={showVideo && alpha === 'ok' ? { opacity: 0 } : undefined}
        onError={() => {
          if (useStillAnim) setStillAnimFailedSrc(videoSrc)
        }}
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
