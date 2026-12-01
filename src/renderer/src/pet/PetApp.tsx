import type { PetState } from '@shared/contracts'
import {
  DEFAULT_QUIET_HOURS,
  isMutedNow,
  normalizeQuietHours,
  normalizeReminders,
  type PetQuietHours,
  type PetReminders
} from '@shared/petConfig'
import { AVATAR_W, BOTTOM_PAD, SIDE_PAD } from '@shared/petLayout'
import {
  type GlobalSearchItem,
  type HotItem,
  KNOWLEDGE_BASES,
  type KnowledgeBaseId,
  type SearchItem,
  type SearchScope
} from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '@/db'
import { buildCard } from '@/lib/card'
import { baseOfType, loadPersona, schedulePersonaRefresh } from '@/lib/persona'
import { personaLine } from '@/lib/personaCopy'
import { loadCelebratedLevel, saveCelebratedLevel, shouldCelebrate } from '@/lib/petCelebrate'
import { type Energy, earnEnergy, energyLeft, feedOnce, loadEnergy, SATIETY_MAX } from '@/lib/petEnergy'
import { isSaved, markDisliked, pickNext, readHot } from '@/lib/petFeed'
import { canSurface, inQuietHours, loadRhythm, recordSurface, waitForNext } from '@/lib/petRhythm'
import { levelFromEarned } from '@/lib/petSnapshot'
import { usePausableTimeout } from '@/lib/usePausableTimeout'
import { PetAvatar } from './PetAvatar'
import { Btn, Head, MenuRow, Title } from './PetBubbleParts'
import { PET_STYLE } from './petStyle'

/**
 * 桌宠的气泡有几个形态：
 * idle 无气泡 / teaser 主动冒一条 / asking 正在讲 /
 * saved 收下了 / list 发现或搜索结果 / search 输入框 / card 单条详情 / msg 一句话
 */
type Stage = 'idle' | 'teaser' | 'asking' | 'saved' | 'list' | 'search' | 'card' | 'msg'

/** 热榜和搜索结果字段不一样，这里统一成气泡里够用的四个字段 */
interface Pick {
  title: string
  url: string
  summary: string
  author: string
  sourceKind?: 'zhihu' | 'web'
  siteName?: string
  publishedAt?: string
  authority?: number
  /** 热榜条目的本地内容分类，用于推荐理由与「不喜欢」的来源冷却 */
  topic?: string
}

type From = 'discover' | 'search' | 'teaser'

/** 三种窗口尺寸：idle 只包住形象，compact 放一句话，bubble 放列表/详情 */
function modeOf(s: Stage): 'idle' | 'compact' | 'bubble' {
  if (s === 'idle') return 'idle'
  if (s === 'teaser' || s === 'msg' || s === 'saved') return 'compact'
  return 'bubble'
}

const baseName = (id: string) =>
  KNOWLEDGE_BASES.find((b) => b.id === (id as KnowledgeBaseId))?.name ?? '收件箱'

function clean(text: string): string {
  return text
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*/g, '')
    .replace(/^\s*[-*+]\s+/gm, '· ')
    .replace(/\n{2,}/g, '\n')
    .trim()
}

/** 气泡里只留开头几句，够看又不会撑爆窗口 */
function shorten(text: string, n = 150): string {
  const t = clean(text)
  return t.length > n ? `${t.slice(0, n)}…` : t
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const fromHot = (it: HotItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.Summary ?? '',
  author: '知乎',
  sourceKind: 'zhihu',
  topic: it.topic
})

const fromSearch = (it: SearchItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.ContentText || it.Headline || '',
  author: it.AuthorName || '知乎',
  sourceKind: 'zhihu'
})

const fromGlobal = (it: GlobalSearchItem): Pick => ({
  title: it.Title,
  url: it.Url,
  summary: it.Summary,
  author: it.SiteName || '网页',
  sourceKind: 'web',
  siteName: it.SiteName,
  publishedAt: it.PublishTime,
  authority: it.Authority
})

export function PetApp() {
  const [pose, setPose] = useState<PetState>('idle')
  const [stage, setStage] = useState<Stage>('idle')
  const [item, setItem] = useState<Pick | null>(null)
  const [items, setItems] = useState<Pick[]>([])
  const [listKind, setListKind] = useState<'discover' | 'search'>('discover')
  const [answer, setAnswer] = useState('')
  const [line, setLine] = useState('')
  const [savedTo, setSavedTo] = useState('')
  const [starred, setStarred] = useState(false)
  const [query, setQuery] = useState('')
  const [scope, setScope] = useState<SearchScope>('zhihu')
  const [busy, setBusy] = useState(false)
  const [energy, setEnergy] = useState<Energy | null>(null)
  const [petCfg, setPetCfg] = useState({
    feed: true,
    energy: true,
    skin: 0,
    quiet: false,
    muted: false,
    mutedUntil: null as number | null,
    quietHours: { ...DEFAULT_QUIET_HOURS } as PetQuietHours,
    reminders: 'low' as PetReminders,
    reduced: false
  })
  const [side, setSide] = useState<'left' | 'right'>('right')
  const [reason, setReason] = useState('')
  const [dragging, setDragging] = useState(false)
  const [landing, setLanding] = useState(false)
  const [micro, setMicro] = useState<'' | 'sway' | 'look' | 'hop'>('')
  const [celebrating, setCelebrating] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const stageRef = useRef<Stage>('idle')
  const closeMenuRef = useRef<() => void>(() => {})
  /** 打开菜单期间先等窗口切到 bubble 档，避免菜单被旧窗口高度裁掉 */
  const menuOpening = useRef(false)
  /** 菜单展开时窗口必须保持 bubble 档，其他阶段切换不能再改窗口尺寸 */
  const menuOpenRef = useRef(false)
  const fromRef = useRef<From>('discover')
  const moved = useRef(false)
  const timers = useRef<number[]>([])
  const offs = useRef<Array<() => void>>([])
  const inputRef = useRef<HTMLInputElement | null>(null)
  const hold = usePausableTimeout()
  const celebratingRef = useRef(false)
  const growTimer = useRef<number | null>(null)
  const dragRaf = useRef<number | null>(null)
  const dragWatch = useRef<number | null>(null)
  const dragStarted = useRef(false)
  const dragOrigin = useRef<{ x: number; y: number } | null>(null)
  const stopDragRef = useRef<() => void>(() => {})

  const mood: 'normal' | 'hungry' = energy && energy.satiety <= 2 ? 'hungry' : 'normal'
  const level = energy ? levelFromEarned(energy.earned).level : 1

  const setStageSafe = (s: Stage) => {
    const prev = stageRef.current
    stageRef.current = s
    setStage(s)
    document.documentElement.dataset.stage = s
    // 先扩窗口再渲染：气泡列表比 idle 窗口宽，晚一步就会在窄窗口里被压扁/裁边
    // 菜单展开时由菜单自己控制尺寸，避免到期收起等定时器把窗口缩回去、把菜单裁掉
    if (modeOf(s) !== modeOf(prev) && !menuOpenRef.current) {
      void window.api
        .petResize(modeOf(s))
        .then((r) => {
          if (r?.side) setSide(r.side)
        })
        .catch(() => {})
    }
  }

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
    return id
  }, [])

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t))
    timers.current = []
    hold.cancel()
  }

  const reset = () => {
    clearTimers()
    setAnswer('')
    setItem(null)
    setItems([])
    setLine('')
    setSavedTo('')
    setStarred(false)
    setQuery('')
    setReason('')
    setMicro('')
    setStageSafe('idle')
    setPose(celebratingRef.current ? 'growing' : 'idle')
  }

  /** 小小的反应，不打断内容 */
  const say = (text: string, ms = 3400) => {
    clearTimers()
    setLine(text)
    setStageSafe('msg')
    setPose('sharing')
    hold.start(ms, () => {
      if (stageRef.current === 'msg') reset()
    })
  }

  /** 某个气泡形态下的自动收起；悬停时会暂停 */
  const holdFor = (ms: number, s: Stage) => {
    hold.start(ms, () => {
      if (stageRef.current === s) reset()
    })
  }

  /**
   * 主动冒一条没聊过的热榜。
   * 返回是否真的冒出来了：只有真的展示了才算用掉一次配额。
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: 内部用的 clearTimers / reset / setStageSafe 每次渲染都会重建，放进依赖会无限重建；这里只依赖配置与评分
  const surface = useCallback(async (): Promise<boolean> => {
    if (stageRef.current !== 'idle' && stageRef.current !== 'teaser') return false
    const now = Date.now()
    if (petCfg.quiet || isMutedNow(petCfg, now)) return false
    if (inQuietHours(petCfg.quietHours, now)) return false
    const persona = await loadPersona().catch(() => null)
    const anchorType = persona?.main?.type ?? null
    const next = await pickNext({
      base: anchorType ? baseOfType(anchorType) : null,
      type: anchorType
    })
    if (!next) return false
    if (await isSaved(next.item.Url)) return false
    clearTimers()
    setItem(fromHot(next.item))
    setReason(next.reason ?? '')
    setAnswer('')
    fromRef.current = 'teaser'
    setStageSafe('teaser')
    setPose('sharing')
    hold.start(30_000, () => {
      if (stageRef.current === 'teaser') reset()
    })
    return true
  }, [hold, petCfg])

  /**
   * 主动提醒：按「高频 3 次/24h、低频 1 次/24h」的配额调度，
   * 安静时段、静音与配置变化都会重新走一遍判断。
   */
  useEffect(() => {
    if (petCfg.reminders === 'off') return
    let alive = true
    let timer = 0

    const wait = (ms: number) => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void step(), Math.max(1_000, ms))
    }

    const step = async () => {
      if (!alive) return
      const now = Date.now()
      if (petCfg.quiet || isMutedNow(petCfg, now) || inQuietHours(petCfg.quietHours, now)) {
        wait(60_000)
        return
      }
      const state = await loadRhythm(now)
      if (!alive) return
      if (!canSurface(petCfg.reminders, state, now)) {
        wait(Math.min(waitForNext(petCfg.reminders, state, now), 6 * 60 * 60_000))
        return
      }
      const shown = await surface()
      if (!alive) return
      if (!shown) {
        // 正在聊别的，或这条已经存过：过几分钟再看
        wait(5 * 60_000)
        return
      }
      await recordSurface()
      if (!alive) return
      const next = await loadRhythm()
      if (!alive) return
      wait(Math.min(waitForNext(petCfg.reminders, next, Date.now()), 6 * 60 * 60_000))
    }

    void (async () => {
      const state = await loadRhythm()
      if (!alive) return
      // 刚启动陪伴：15 秒后冒第一条，并计入当天配额
      wait(state.count === 0 && !state.lastAt ? 15_000 : 0)
    })()

    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [surface, petCfg])

  /** 气泡出现就放大窗口，收起就缩回只包住桌宠；同时拿回形象该靠哪一边 */
  useEffect(() => {
    let alive = true
    void window.api
      .petResize(modeOf(stage))
      .then((r) => {
        if (alive && r?.side) setSide(r.side)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [stage])

  /** 配置（皮肤 / 喂食开关 / 偏好）只在挂载时读一次，之后靠 onConfigChanged 同步 */
  useEffect(() => {
    let alive = true
    void (async () => {
      const cfg = (await window.api.getConfig()) as { pet?: Record<string, unknown> }
      if (alive && cfg?.pet) {
        const p = cfg.pet
        setPetCfg((v) => ({
          ...v,
          feed: p.feed !== false,
          energy: p.energy !== false,
          skin: typeof p.skin === 'number' ? p.skin : v.skin,
          quiet: p.quiet === true,
          muted: p.muted === true,
          mutedUntil: typeof p.mutedUntil === 'number' ? p.mutedUntil : null,
          quietHours: normalizeQuietHours(p.quietHours),
          reminders: normalizeReminders(p.reminders),
          reduced: p.reduced === true
        }))
      }
      const e = await loadEnergy()
      if (alive) setEnergy(e)
    })()
    return () => {
      alive = false
    }
  }, [])

  /** 每次回到 idle 刷新一次能量，喂食 / 收集后立刻反映 */
  useEffect(() => {
    if (stage !== 'idle') return
    let alive = true
    void loadEnergy().then((e) => {
      if (alive) setEnergy(e)
    })
    return () => {
      alive = false
    }
  }, [stage])

  /** 主窗口改皮肤或设置时，浮宠立即跟上 */
  useEffect(() => {
    const off = window.api.onConfigChanged((p) => {
      setPetCfg((v) => ({
        ...v,
        ...(typeof p.skin === 'number' ? { skin: p.skin } : {}),
        ...(typeof p.quiet === 'boolean' ? { quiet: p.quiet } : {}),
        ...(typeof p.muted === 'boolean' ? { muted: p.muted } : {}),
        ...(typeof p.mutedUntil === 'number'
          ? { mutedUntil: p.mutedUntil }
          : p.mutedUntil === null
            ? { mutedUntil: null }
            : {}),
        ...(p.quietHours ? { quietHours: normalizeQuietHours(p.quietHours) } : {}),
        ...(typeof p.reminders === 'string' ? { reminders: normalizeReminders(p.reminders) } : {}),
        ...(typeof p.reduced === 'boolean' ? { reduced: p.reduced } : {})
      }))
    })
    return () => off()
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', petCfg.reduced)
  }, [petCfg.reduced])

  /** 主进程推来的状态（主窗口点「学到了」时桌宠会有反应） */
  useEffect(() => {
    const off = window.api.onPetState((s) => {
      const next = s as PetState
      if (stageRef.current === 'asking') return
      setPose(next)
    })
    return () => off()
  }, [])

  /** 没人理它 8 分钟就打瞌睡，点一下就叫醒 */
  useEffect(() => {
    let id = 0
    const arm = () => {
      window.clearTimeout(id)
      id = window.setTimeout(() => {
        if (stageRef.current === 'idle') setPose('sleeping')
      }, 8 * 60_000)
    }
    window.addEventListener('mousedown', arm)
    arm()
    return () => {
      window.removeEventListener('mousedown', arm)
      window.clearTimeout(id)
    }
  }, [])

  /** 浮宠右键「安静 30 分钟」：主进程已落盘 mutedUntil，这里只同步本地状态 */
  // biome-ignore lint/correctness/useExhaustiveDependencies: 订阅只需挂载一次，reset 每次渲染重建，放进依赖会重复订阅
  useEffect(() => {
    const off = window.api.onPetMute(() => {
      setPetCfg((v) => ({ ...v, mutedUntil: Date.now() + 30 * 60_000 }))
      reset()
    })
    return () => off()
  }, [])

  /** 记录「这张卡还没落地」的拖拽视觉，每个动画帧向主进程要一次位移 */
  const stopDragLoop = () => {
    if (dragRaf.current != null) window.cancelAnimationFrame(dragRaf.current)
    dragRaf.current = null
    if (dragWatch.current != null) window.clearTimeout(dragWatch.current)
    dragWatch.current = null
  }

  const stopDrag = () => {
    const wasDragging = dragStarted.current
    dragStarted.current = false
    dragOrigin.current = null
    stopDragLoop()
    if (!wasDragging) return
    window.api.petDrag(false)
    setDragging(false)
    if (!petCfg.reduced) {
      setLanding(true)
      window.setTimeout(() => setLanding(false), 520)
    }
    // 松开后补一次尺寸同步，避免拖拽期间挂起的 resize 丢失
    void window.api
      .petResize(modeOf(stageRef.current))
      .then((r) => {
        if (r?.side) setSide(r.side)
      })
      .catch(() => {})
  }
  stopDragRef.current = stopDrag

  /** 真正进入拖拽：启动跟手循环，窗口才会跟着光标走 */
  const activateDrag = () => {
    if (dragStarted.current) return
    dragStarted.current = true
    setDragging(true)
    window.api.petDrag(true)
    const tick = () => {
      if (dragRaf.current == null) return
      window.api.petDragTick()
      dragRaf.current = window.requestAnimationFrame(tick)
    }
    dragRaf.current = window.requestAnimationFrame(tick)
    // 跟手超过 30 秒自动松手，避免异常状态下窗口一直粘着光标
    dragWatch.current = window.setTimeout(() => stopDragRef.current(), 30_000)
  }

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return
    // 菜单展开时，按在菜单外（形象上）先收起菜单，不触发拖拽 / 打招呼
    if (menuOpenRef.current) {
      closeMenuRef.current()
      return
    }
    const target = e.target as HTMLElement
    // 气泡里的按钮、输入框与标记了 data-nodrag 的区域不参与拖拽
    if (target.closest('a,input,textarea,select,[data-nodrag]')) return
    if (target.closest('button') && !target.closest('.pet-avatar-slot')) return
    moved.current = false
    setMicro('')
    // 先记住按下时的屏幕坐标，移动超过阈值才真正开始拖，避免单击被当成拖拽
    dragOrigin.current = { x: e.screenX, y: e.screenY }
  }

  /** 兜底：在窗口外松手 / 窗口失焦时停止跟手 */
  // biome-ignore lint/correctness/useExhaustiveDependencies: 全局拖拽监听只注册一次，内部函数通过 ref 读取最新状态
  useEffect(() => {
    const onStop = () => stopDragRef.current()
    const onMove = (e: MouseEvent) => {
      const origin = dragOrigin.current
      if (!origin) return
      if (!dragStarted.current) {
        if (e.buttons !== 1) return
        const dx = e.screenX - origin.x
        const dy = e.screenY - origin.y
        if (dx * dx + dy * dy < 16) return
        moved.current = true
        activateDrag()
        return
      }
      moved.current = true
    }
    window.addEventListener('mouseup', onStop)
    window.addEventListener('blur', onStop)
    window.addEventListener('mousemove', onMove)
    return () => {
      window.removeEventListener('mouseup', onStop)
      window.removeEventListener('blur', onStop)
      window.removeEventListener('mousemove', onMove)
      stopDragRef.current()
    }
  }, [])

  /** 收集 / 保存后检查等级，真的涨了才播一次升级反馈 */
  const checkGrowth = useCallback(async () => {
    const e = await loadEnergy()
    setEnergy(e)
    const current = levelFromEarned(e.earned).level
    if (celebratingRef.current) return
    const prev = await loadCelebratedLevel()
    if (prev === null) {
      // 首次运行只记不播
      await saveCelebratedLevel(current)
      return
    }
    if (!shouldCelebrate(prev, current)) return
    await saveCelebratedLevel(current)
    celebratingRef.current = true
    setCelebrating(true)
    setPose('growing')
    if (growTimer.current != null) window.clearTimeout(growTimer.current)
    growTimer.current = window.setTimeout(() => {
      celebratingRef.current = false
      setCelebrating(false)
      setPose((p) => (p === 'growing' ? 'idle' : p))
      growTimer.current = null
    }, 2400)
  }, [])

  useEffect(() => {
    void checkGrowth()
    const offDirty = window.api.onStoreDirty(() => void checkGrowth())
    const onVisible = () => {
      if (document.visibilityState === 'visible') void checkGrowth()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      offDirty()
      document.removeEventListener('visibilitychange', onVisible)
      if (growTimer.current != null) window.clearTimeout(growTimer.current)
    }
  }, [checkGrowth])

  /** 待机时的小动作：歪头 / 张望 / 轻跳，各播一次就停一会儿 */
  useEffect(() => {
    if (petCfg.reduced || dragging || celebrating) return
    if (stage !== 'idle' || pose !== 'idle') return
    let alive = true
    let timer = 0
    const schedule = () => {
      timer = window.setTimeout(
        () => {
          if (!alive) return
          const kinds = ['sway', 'look', 'hop'] as const
          setMicro(kinds[Math.floor(Math.random() * kinds.length)])
          timer = window.setTimeout(() => {
            if (!alive) return
            setMicro('')
            schedule()
          }, 2400)
        },
        7_000 + Math.random() * 6_000
      )
    }
    schedule()
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [petCfg.reduced, dragging, celebrating, stage, pose])

  useEffect(() => () => offs.current.forEach((f) => f()), [])

  // ---------- 内容流 ----------

  /** 发现：从热榜缓存里挑 4 条没存过的 */
  async function openDiscover() {
    if (busy) return
    setBusy(true)
    try {
      const hot = await readHot()
      const picks: Pick[] = []
      for (const it of shuffle(hot)) {
        if (picks.length >= 4) break
        if (await isSaved(it.Url)) continue
        picks.push(fromHot(it))
      }
      if (!picks.length) {
        say('手头没有新内容了，去主窗口发现页看看？')
        return
      }
      clearTimers()
      setListKind('discover')
      setItems(picks)
      setStageSafe('list')
      setPose('sharing')
      holdFor(90_000, 'list')
    } catch {
      say('内容没拿到，等会儿再试')
    } finally {
      setBusy(false)
    }
  }

  function openSearch() {
    clearTimers()
    setQuery('')
    setScope('zhihu')
    setItems([])
    setStageSafe('search')
    setPose('waiting')
    later(() => inputRef.current?.focus(), 60)
  }

  async function runSearch() {
    const q = query.trim()
    if (!q || busy) return
    setBusy(true)
    setPose('thinking')
    try {
      if (scope === 'global') {
        const res = (await window.api.search(q, 8, 'global')) as { items: GlobalSearchItem[] }
        const picks = (res.items ?? []).map(fromGlobal).filter((p) => !!p.url)
        if (!picks.length) {
          say('全网没搜到，换个词试试')
          setStageSafe('search')
          return
        }
        clearTimers()
        setListKind('search')
        setItems(picks.slice(0, 8))
        setStageSafe('list')
        setPose('sharing')
        holdFor(90_000, 'list')
        return
      }
      const res = (await window.api.search(q, 8)) as { items: SearchItem[] }
      const picks = (res.items ?? []).map(fromSearch).filter((p) => !!p.url)
      if (!picks.length) {
        say('没搜到，换个词试试')
        setStageSafe('search')
        return
      }
      clearTimers()
      setListKind('search')
      setItems(picks.slice(0, 8))
      setStageSafe('list')
      setPose('sharing')
      holdFor(90_000, 'list')
    } catch (e) {
      say(`搜索没成功：${String(e).slice(0, 40)}`)
      setStageSafe('search')
    } finally {
      setBusy(false)
    }
  }

  function openCard(p: Pick, from: From) {
    clearTimers()
    setItem(p)
    setAnswer('')
    setStarred(false)
    fromRef.current = from
    setStageSafe('card')
    setPose('idle')
  }

  function backToList() {
    if (!items.length) {
      reset()
      return
    }
    clearTimers()
    setItem(null)
    setAnswer('')
    setStageSafe('list')
    setPose('sharing')
    holdFor(90_000, 'list')
  }

  /** 换一条：在当前列表里往后翻 */
  function nextOne() {
    if (!item || items.length < 2) {
      void openDiscover()
      return
    }
    const i = items.findIndex((x) => x.url === item.url)
    const next = items[(i + 1) % items.length]
    openCard(next, fromRef.current)
  }

  /** 流式问一句，讲完返回全文 */
  function askPick(p: Pick): Promise<string> {
    setStageSafe('asking')
    setPose('thinking')
    setAnswer('')
    return new Promise((resolve) => {
      let buf = ''
      const { requestId, done } = window.api.answer(`用三句话说清楚：${p.title}`, 'zhida-fast-1p5')
      const offChunk = window.api.onAnswerChunk((x) => {
        if (x.requestId !== requestId) return
        buf += x.chunk
        setAnswer((a) => a + x.chunk)
      })
      const offDone = window.api.onAnswerDone((x) => {
        if (x.requestId !== requestId) return
        cleanup()
        if (x.error) {
          setAnswer(`这条我答不上来：${x.error}`)
          setPose('waiting')
          setStageSafe('card')
          resolve('')
          return
        }
        setPose('sharing')
        resolve(buf)
      })
      const cleanup = () => {
        offChunk()
        offDone()
        offs.current = offs.current.filter((f) => f !== offChunk && f !== offDone)
      }
      offs.current.push(offChunk, offDone)
      void done.catch(() => {
        cleanup()
        resolve(buf)
      })
    })
  }

  /**
   * 收下 / 收藏：如果这条还没让看山讲过，先讲一遍再存（方案 A），
   * 这样卡片里才有「看山整理」，不会是一张空壳。
   */
  async function collect(p: Pick, star = false) {
    if (busy) return
    setBusy(true)
    try {
      let text = answer
      if (!text.trim()) {
        text = await askPick(p)
        if (!text.trim()) {
          say('这条没整理出来，先不存了')
          return
        }
      }

      setPose('eating')
      const web = p.sourceKind === 'web'
      const card = buildCard({
        title: p.title,
        url: p.url,
        author: p.author,
        summary: p.summary,
        answer: text,
        ...(web
          ? {
              platform: 'web' as const,
              siteName: p.siteName,
              publishedAt: p.publishedAt,
              authority: p.authority
            }
          : { platform: 'zhihu' as const })
      })
      const row = star ? { ...card, starred: true } : card
      await db.cards.put(row)
      // 收下一张卡 = 攒 1 点能量（设置里关掉就不算）
      if (petCfg.energy) setEnergy(await earnEnergy(1))
      window.api.notifySaved()
      setSavedTo(baseName(card.baseId))
      setStarred(star)
      setStageSafe('saved')

      const res = await window.api.classify(p.title, `${p.summary}\n${text}`).catch(() => null)
      if (res) {
        const baseId = res.confidence >= 0.5 ? res.baseId : 'inbox'
        await db.cards.put({
          ...row,
          baseId: baseId as KnowledgeBaseId,
          tags: (res.tags ?? []).slice(0, 5),
          confidence: res.confidence,
          updatedAt: Date.now()
        })
        setSavedTo(baseName(baseId))
        window.api.notifySaved()
        // 卡片归类变了，人格缓存跟着重算（桌宠窗口自己也能算）
        void schedulePersonaRefresh()
      }

      holdFor(5_200, 'saved')
    } finally {
      setBusy(false)
    }
  }

  /** 喂食：1 能量换 1 点饱食度 */
  async function feed() {
    if (!petCfg.feed) {
      say('喂食功能关掉了，去设置里打开')
      return
    }
    const r = await feedOnce()
    setEnergy(r.energy)
    if (r.reason === 'full') {
      setPose('waiting')
      say(`已经吃饱啦（${r.energy.satiety}/${SATIETY_MAX}）`)
      return
    }
    if (r.reason === 'empty') {
      setPose('waiting')
      say(`还没攒够能量。每收下一张知识卡 +1 点，现在 ${energyLeft(r.energy)} 点`)
      return
    }
    setPose('eating')
    say(`谢谢！饱食度 ${r.energy.satiety}/${SATIETY_MAX} · 还能喂 ${energyLeft(r.energy)} 次`, 4200)
  }

  // 菜单命令走 ref，避免闭包拿到旧的 state
  const cmdRef = useRef<(c: string) => void>(() => {})
  cmdRef.current = (c) => {
    if (c === 'discover') void openDiscover()
    if (c === 'search') openSearch()
    if (c === 'feed') void feed()
  }
  useEffect(() => {
    const off = window.api.onPetCmd((c) => cmdRef.current(c))
    return () => off()
  }, [])

  /** 开发期调试入口：只在 dev 服务器加载时挂（file:// 的打包版没有） */
  useEffect(() => {
    if (!location.protocol.startsWith('http')) return
    ;(window as unknown as Record<string, unknown>).__pet = {
      discover: () => void openDiscover(),
      search: openSearch,
      feed: () => void feed(),
      reset
    }
  })

  // ---------- 交互 ----------

  const dragStart = (e: React.MouseEvent) => {
    startDrag(e)
  }

  /** 记下「不喜欢」：气泡立即收起，之后同类来源 7 天降权 */
  const dislikeCurrent = async () => {
    if (!item) return
    await markDisliked({
      Title: item.title,
      Url: item.url,
      ThumbnailUrl: '',
      Summary: item.summary,
      topic: item.topic ?? 'other'
    })
    say('好，这类我少提一点')
  }

  const onPetClick = () => {
    if (moved.current) return
    if (stageRef.current !== 'idle') return
    setPose('growing')
    void loadPersona().then((p) => say(personaLine(p), 3000))
    later(() => {
      setPose((p) => (p === 'growing' ? 'idle' : p))
    }, 1200)
  }

  const restoreSize = () => {
    void window.api
      .petResize(modeOf(stageRef.current))
      .then((r) => {
        if (r?.side) setSide(r.side)
      })
      .catch(() => {})
  }

  /** 菜单开关同时更新 ref，尺寸判断要同步拿到最新状态 */
  const setMenu = (open: boolean) => {
    menuOpenRef.current = open
    setMenuOpen(open)
  }

  /** 右键菜单先等窗口切到 bubble 档再显示，避免在 idle/compact 的矮窗里被裁成只剩前几项 */
  const openMenu = async () => {
    if (menuOpening.current) return
    menuOpening.current = true
    // 从这一刻起锁住窗口尺寸，避免等待 resize 期间定时器把窗口缩回矮档
    menuOpenRef.current = true
    stopDrag()
    moved.current = true
    try {
      const r = await window.api.petResize('bubble')
      if (r?.side) setSide(r.side)
    } catch {
      /* 窗口不在线时忽略，菜单仍按当前尺寸显示 */
    }
    // 等两帧，确保新窗口尺寸下的布局已经生效再显示菜单
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    })
    setMenu(true)
    menuOpening.current = false
  }

  const closeMenu = () => {
    setMenu(false)
    restoreSize()
  }
  closeMenuRef.current = closeMenu

  const patchPetCfg = (patch: { reduced?: boolean; reminders?: PetReminders }) => {
    setPetCfg((v) => ({ ...v, ...patch }))
    void window.api.setConfig({ pet: patch }).catch(() => {})
  }

  const menuQuiet = () => {
    const until = Date.now() + 30 * 60_000
    setPetCfg((v) => ({ ...v, mutedUntil: until }))
    void window.api.setConfig({ pet: { mutedUntil: until } }).catch(() => {})
    setMenu(false)
    say('好，我安静 30 分钟')
  }

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenuRef.current()
    }
    const onBlur = () => closeMenuRef.current()
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', onBlur)
    }
  }, [menuOpen])

  return (
    <div
      className={[
        'pet-root',
        side === 'right' ? 'pet-side-right' : 'pet-side-left',
        mood === 'hungry' ? 'pet-hungry' : '',
        dragging ? 'pet-dragging' : '',
        landing ? 'pet-landing' : '',
        celebrating ? 'pet-celebrate' : '',
        micro ? `pet-micro-${micro}` : ''
      ]
        .filter(Boolean)
        .join(' ')}
      data-side={side}
      data-mood={mood}
      style={
        {
          '--pet-avatar-w': `${AVATAR_W}px`,
          '--pet-side-pad': `${SIDE_PAD}px`,
          '--pet-bottom-pad': `${BOTTOM_PAD}px`,
          paddingBottom: BOTTOM_PAD,
          cursor: dragging ? 'grabbing' : 'grab',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          fontFamily:
            '"Noto Sans SC", -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif',
          fontSize: 12
        } as React.CSSProperties
      }
      onMouseDown={dragStart}
      onMouseUp={() => stopDrag()}
      onDoubleClick={() => window.api.showMain()}
      onContextMenu={(e) => {
        e.preventDefault()
        if (menuOpen) closeMenu()
        else void openMenu()
      }}
    >
      <style>{PET_STYLE}</style>
      <span className="pet-sr" aria-live="polite">
        {celebrating ? `看山升到 Lv.${level}` : ''}
      </span>
      <div
        data-nodrag={stage === 'idle' ? undefined : '1'}
        aria-live="polite"
        role="status"
        onPointerEnter={hold.pause}
        onPointerLeave={hold.resume}
        style={{
          width: 348,
          maxWidth: '100%',
          marginBottom: 6,
          padding: '10px 12px 10px',
          borderRadius: 14,
          background: 'rgba(255,255,255,.97)',
          boxShadow: '0 6px 20px rgba(38,63,140,.14)',
          border: '1px solid rgba(66,105,220,.14)',
          fontSize: 12,
          lineHeight: 1.6,
          color: '#3d4a68',
          opacity: stage === 'idle' || menuOpen ? 0 : 1,
          transform: stage === 'idle' ? 'translateY(6px)' : 'translateY(0)',
          transition: 'opacity .18s ease, transform .18s ease',
          pointerEvents: stage === 'idle' || menuOpen ? 'none' : 'auto',
          cursor: 'default'
        }}
      >
        {/* 主动冒出来的一条 */}
        {stage === 'teaser' && item && (
          <>
            <Head text="今日发现" />
            <Title>{item.title}</Title>
            {reason && <div style={{ fontSize: 11, color: '#7a86a0', marginTop: 2 }}>{reason}</div>}
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn primary onClick={() => openCard(item, 'teaser')}>
                听听
              </Btn>
              <Btn onClick={() => void surface()}>换一条</Btn>
              <Btn ghost onClick={() => void dislikeCurrent()}>
                不喜欢
              </Btn>
            </div>
          </>
        )}

        {/* 正在讲 */}
        {stage === 'asking' && (
          <>
            <Head text="看山在想…" />
            <div style={{ maxHeight: 132, overflowY: 'auto', whiteSpace: 'pre-wrap' }}>
              {shorten(answer) || '…'}
            </div>
          </>
        )}

        {/* 列表：发现结果 / 搜索结果 */}
        {stage === 'list' && (
          <>
            <Head text={listKind === 'search' ? '搜到的' : '发现'} extra={`${items.length} 条`} />
            <div
              style={{
                maxHeight: 214,
                overflowY: 'auto',
                margin: '2px 0 0',
                display: 'flex',
                flexDirection: 'column',
                gap: 1
              }}
            >
              {items.map((p) => (
                <button
                  key={p.url}
                  data-nodrag="1"
                  onClick={() => openCard(p, listKind)}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    font: 'inherit',
                    padding: '6px 7px',
                    borderRadius: 8,
                    border: '1px solid transparent',
                    background: 'transparent',
                    cursor: 'pointer',
                    color: '#3d4a68',
                    transition: 'background .12s ease, border-color .12s ease, color .12s ease'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = '#f2f6ff'
                    e.currentTarget.style.borderColor = 'rgba(66,105,220,.14)'
                    e.currentTarget.style.color = '#2f56c8'
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent'
                    e.currentTarget.style.borderColor = 'transparent'
                    e.currentTarget.style.color = '#3d4a68'
                  }}
                >
                  <span
                    style={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      lineHeight: 1.45
                    }}
                  >
                    {p.title}
                  </span>
                  {p.sourceKind === 'web' && p.siteName && (
                    <span style={{ display: 'block', fontSize: 10, color: '#9aa5b8', marginTop: 2 }}>
                      {p.siteName}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn onClick={() => (listKind === 'search' ? openSearch() : void openDiscover())}>换一批</Btn>
              <Btn ghost onClick={reset}>
                收起
              </Btn>
            </div>
          </>
        )}

        {/* 搜索输入 */}
        {stage === 'search' && (
          <>
            <Head text="搜点什么" />
            <div style={{ display: 'flex', gap: 6, marginBottom: 7 }}>
              {(['zhihu', 'global'] as const).map((s) => (
                <button
                  key={s}
                  data-nodrag="1"
                  onClick={() => setScope(s)}
                  style={{
                    font: 'inherit',
                    fontSize: 11,
                    padding: '3px 10px',
                    borderRadius: 999,
                    cursor: 'pointer',
                    transition: 'background .12s ease, border-color .12s ease, color .12s ease',
                    border: `1px solid ${scope === s ? '#4269dc' : 'rgba(66,105,220,.18)'}`,
                    background: scope === s ? '#4269dc' : '#f6f9ff',
                    color: scope === s ? '#fff' : '#7a86a0'
                  }}
                >
                  {s === 'zhihu' ? '知乎' : '全网'}
                </button>
              ))}
            </div>
            <input
              ref={inputRef}
              data-nodrag="1"
              className="pet-input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void runSearch()
                if (e.key === 'Escape') reset()
              }}
              placeholder={scope === 'global' ? '在全网里搜' : '在知乎里搜'}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                font: 'inherit',
                fontSize: 12,
                padding: '6px 9px',
                borderRadius: 8,
                border: '1px solid rgba(66,105,220,.18)',
                background: '#f7f9ff',
                outline: 'none',
                color: '#3d4a68'
              }}
            />
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn primary onClick={() => void runSearch()}>
                {busy ? '搜索中…' : '搜索'}
              </Btn>
              <Btn ghost onClick={reset}>
                取消
              </Btn>
            </div>
          </>
        )}

        {/* 单条卡片 */}
        {stage === 'card' && item && (
          <>
            <Head
              text={
                fromRef.current === 'search'
                  ? item.sourceKind === 'web'
                    ? `全网 · ${item.siteName || '网页'}`
                    : '搜索结果'
                  : '发现'
              }
            />
            <Title>{item.title}</Title>
            <div style={{ maxHeight: 92, overflowY: 'auto', color: '#7a86a0', marginBottom: 8 }}>
              {shorten(item.summary, 140) || '这条没有摘要，点开原文看看。'}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              <Btn onClick={() => void window.api.petDetail(item.url)}>详情</Btn>
              <Btn primary onClick={() => void collect(item, false)}>
                学会了
              </Btn>
              {fromRef.current === 'search' && <Btn onClick={() => void collect(item, true)}>收藏</Btn>}
              <Btn onClick={nextOne}>换一条</Btn>
              <Btn ghost onClick={backToList}>
                返回
              </Btn>
            </div>
          </>
        )}

        {/* 收下了 */}
        {stage === 'saved' && (
          <div style={{ color: '#3d4a68' }}>
            {starred ? '收好了，已收藏 · ' : '收下了，我记住了 · '}
            归到「{savedTo}」{petCfg.energy ? '' : '（能量已关）'}
          </div>
        )}

        {/* 一句话反应 */}
        {stage === 'msg' && <div>{line}</div>}
      </div>

      {menuOpen && (
        <div
          className="pet-menu"
          role="menu"
          aria-label="看山菜单"
          data-nodrag="1"
          style={side === 'right' ? { right: SIDE_PAD } : { left: SIDE_PAD }}
          onMouseDown={(e) => e.stopPropagation()}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <MenuRow
            onClick={() => {
              setMenu(false)
              void openDiscover()
            }}
          >
            发现
          </MenuRow>
          <MenuRow
            onClick={() => {
              setMenu(false)
              openSearch()
            }}
          >
            搜索…
          </MenuRow>
          {petCfg.feed && (
            <MenuRow
              onClick={() => {
                setMenu(false)
                void feed()
              }}
            >
              喂食
            </MenuRow>
          )}
          <div className="pet-menu-sep" />
          <MenuRow onClick={() => patchPetCfg({ reduced: !petCfg.reduced })}>
            减少动效
            <span className={`pet-menu-switch${petCfg.reduced ? ' on' : ''}`} />
          </MenuRow>
          <div className="pet-menu-row pet-menu-static">
            <span className="grow">提醒频率</span>
            <span className="pet-menu-seg">
              {(
                [
                  ['high', '高'],
                  ['low', '低'],
                  ['off', '关']
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={petCfg.reminders === value ? 'on' : ''}
                  onClick={(e) => {
                    e.stopPropagation()
                    patchPetCfg({ reminders: value })
                  }}
                >
                  {label}
                </button>
              ))}
            </span>
          </div>
          <div className="pet-menu-sep" />
          <MenuRow
            onClick={() => {
              setMenu(false)
              restoreSize()
              window.api.showMain()
            }}
          >
            打开看山
          </MenuRow>
          <MenuRow
            onClick={() => {
              setMenu(false)
              restoreSize()
              void window.api.petSettings()
            }}
          >
            桌宠设置
          </MenuRow>
          <div className="pet-menu-sep" />
          <MenuRow onClick={menuQuiet}>安静 30 分钟</MenuRow>
          <MenuRow
            onClick={() => {
              setMenu(false)
              window.api.hidePet()
            }}
          >
            先躲起来
          </MenuRow>
          <MenuRow
            danger
            onClick={() => {
              setMenu(false)
              void window.api.petQuit()
            }}
          >
            退出
          </MenuRow>
        </div>
      )}

      <div className="pet-avatar-slot">
        <PetAvatar skin={petCfg.skin} state={pose} size={AVATAR_W} label="看山" onClick={onPetClick} />
        {petCfg.reduced && celebrating && <span className="pet-lv">Lv.{level}</span>}
      </div>
    </div>
  )
}
