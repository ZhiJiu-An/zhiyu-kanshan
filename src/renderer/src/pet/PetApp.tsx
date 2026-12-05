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
import type { GlobalSearchItem, KnowledgeBaseId, SearchItem, SearchScope, TodoItem } from '@shared/types'
import { useCallback, useEffect, useRef, useState } from 'react'
import { db } from '@/db'
import { buildCard } from '@/lib/card'
import { baseOfType, loadPersona, schedulePersonaRefresh } from '@/lib/persona'
import { loadCelebratedLevel, saveCelebratedLevel, shouldCelebrate } from '@/lib/petCelebrate'
import { type Energy, earnEnergy, energyLeft, feedOnce, loadEnergy, SATIETY_MAX } from '@/lib/petEnergy'
import { isSaved, markDisliked, pickNext, readHot } from '@/lib/petFeed'
import { clickLine } from '@/lib/petGreeting'
import { prefetchGreeting, takeGreeting } from '@/lib/petGreetingLlm'
import { canSurface, inQuietHours, loadRhythm, recordSurface, waitForNext } from '@/lib/petRhythm'
import { levelFromEarned } from '@/lib/petSnapshot'
import { dueTodos, snoozeTodo, timestampToClock, todayKey } from '@/lib/todo'
import { usePausableTimeout } from '@/lib/usePausableTimeout'
import { PetAvatar } from './PetAvatar'
import { Btn, Head, Title } from './PetBubbleParts'
import { CardBubble, ListBubble, SearchBubble } from './PetBubbles'
import PetChatPanel from './PetChatPanel'
import { PetMenu, type PetMenuActions } from './PetMenu'
import {
  baseName,
  type From,
  fromGlobal,
  fromHot,
  fromSearch,
  modeOf,
  type Pick,
  type Stage,
  shorten,
  shuffle
} from './petModel'
import { PET_STYLE } from './petStyle'

/** 待办闹钟「稍后再说」的顺延时长 */
const SNOOZE_MS = 5 * 60_000
/** 连续无操作多久打哈欠 / 进入睡眠 */
const YAWN_AFTER_MS = 30 * 60_000
const SLEEP_AFTER_MS = 60 * 60_000

export function PetApp({ staticPet = false }: { staticPet?: boolean } = {}) {
  const [pose, setPose] = useState<PetState>('idle')
  const [stage, setStage] = useState<Stage>('idle')
  const [item, setItem] = useState<Pick | null>(null)
  const [items, setItems] = useState<Pick[]>([])
  const [listKind, setListKind] = useState<'discover' | 'search'>('discover')
  const [answer, setAnswer] = useState('')
  const [line, setLine] = useState('')
  /** 名句出处；普通句子为空 */
  const [lineNote, setLineNote] = useState('')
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
    reduced: false,
    todoReminder: true
  })
  const [side, setSide] = useState<'left' | 'right'>('right')
  const [reason, setReason] = useState('')
  const [dragging, setDragging] = useState(false)
  const [landing, setLanding] = useState(false)
  const [micro, setMicro] = useState<'' | 'sway' | 'look' | 'hop'>('')
  const [celebrating, setCelebrating] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  /** 当前正在提醒的待办 */
  const [todoItem, setTodoItem] = useState<TodoItem | null>(null)

  const stageRef = useRef<Stage>('idle')
  const closeMenuRef = useRef<() => void>(() => {})
  const closeChatRef = useRef<() => void>(() => {})
  /** 进聊天面板前停在哪个 stage，关闭时原样回去 */
  const chatReturn = useRef<Stage>('idle')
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
  /** 最近一次鼠标操作时间，30 / 60 分钟无操作据此判断 */
  const lastActiveAt = useRef(Date.now())
  /** 本次无操作周期里是否已经打过哈欠 */
  const lastYawnAt = useRef(0)
  /** 点击叫醒时记下对应的静音截止时间，同一次静音不再把浮宠拉回睡眠 */
  const wakeMuteAt = useRef<number | null>(null)
  /** 上一轮轮询时是否处于静音期，用来捕捉到期瞬间 */
  const wasMuted = useRef(false)
  const poseRef = useRef<PetState>('idle')
  poseRef.current = pose
  const petCfgRef = useRef(petCfg)
  petCfgRef.current = petCfg

  const mood: 'normal' | 'hungry' = energy && energy.satiety <= 2 ? 'hungry' : 'normal'
  const level = energy ? levelFromEarned(energy.earned).level : 1

  /** 静音未到期且未被点击叫醒，或已连续 60 分钟无操作，就该处于睡眠 */
  const shouldSleep = () => {
    const now = Date.now()
    const mutedUntil = petCfgRef.current.mutedUntil
    if (mutedUntil !== null && now < mutedUntil && wakeMuteAt.current !== mutedUntil) return true
    return now - lastActiveAt.current >= SLEEP_AFTER_MS
  }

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
    setLineNote('')
    setSavedTo('')
    setStarred(false)
    setQuery('')
    setReason('')
    setMicro('')
    setTodoItem(null)
    setStageSafe('idle')
    setPose(celebratingRef.current ? 'growing' : shouldSleep() ? 'sleeping' : 'idle')
  }

  /** 小小的反应，不打断内容 */
  const say = (text: string, ms = 3400) => {
    clearTimers()
    setLine(text)
    setLineNote('')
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

  /**
   * 待办提醒：30 秒轮询当天到期的待办。
   *
   * 与内容推荐的区别（见 design 决策 4）：
   * - 不占用 petRhythm 配额，也不调用 recordSurface()：待办是用户自己定的约定，
   *   不该因为「今天热榜已经冒过 3 次」而收不到；
   * - 专注模式 / 降低打扰 / 安静时段是给「主动冒泡」用的闸，这里一律不过：
   *   用户既然给一条待办定了闹钟，就是希望到点被叫到，与推送内容无关；
   * - 唯一的开关是设置里的「待办提醒」；关掉后不再冒泡，也不消账；
   * - 超过 MISS_MS 的直接标记 remindedAt 跳过，避免开机被一串旧提醒淹没。
   *
   * 用轮询而非 setTimeout：桌宠可能在设定提醒之后才启动，系统也可能休眠，
   * 轮询对这些情况天然免疫，30 秒精度对「提醒做事」足够。
   */
  useEffect(() => {
    if (!petCfg.todoReminder) return
    let alive = true

    const tick = async () => {
      if (!alive) return
      // 桌宠被收起时窗口不可见，气泡没有落点；不消账，唤出后仍在有效期内会重新判断
      if (document.visibilityState === 'hidden') return
      const now = Date.now()
      const all = await db.todos.where('day').equals(todayKey(now)).toArray()
      if (!alive) return
      const { due, expired } = dueTodos(all, now)

      // 错过太久的不补发，直接消账
      for (const t of expired) {
        await db.todos.put({ ...t, remindedAt: now })
      }
      if (!alive || !due.length) return

      // 正在聊别的就等下一轮，不打断当前气泡；这条留着下次再提醒
      if (stageRef.current !== 'idle') return

      const next = due[0]
      // 先消账再冒泡，保证桌宠重启也不会重复提醒同一条
      await db.todos.put({ ...next, remindedAt: Date.now() })
      if (!alive) return
      clearTimers()
      setTodoItem(next)
      setStageSafe('todo')
      setPose('waiting')
      hold.start(45_000, () => {
        if (stageRef.current === 'todo') reset()
      })
    }

    const id = window.setInterval(() => void tick(), 30_000)
    void tick()
    // 唤出窗口后立刻判断一次，不用等下一个 30 秒
    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive = false
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
    // biome-ignore lint/correctness/useExhaustiveDependencies: clearTimers / reset / setStageSafe 每次渲染都会重建，放进依赖会无限重建
  }, [hold, petCfg])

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
          reduced: p.reduced === true,
          todoReminder: p.todoReminder !== false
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
        ...(typeof p.reduced === 'boolean' ? { reduced: p.reduced } : {}),
        ...(typeof p.todoReminder === 'boolean' ? { todoReminder: p.todoReminder } : {})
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

  /** 无操作计时：30 秒轮询比较 lastActiveAt，避免系统休眠后长定时器失真 */
  useEffect(() => {
    const onDown = () => {
      lastActiveAt.current = Date.now()
      lastYawnAt.current = 0
    }
    window.addEventListener('mousedown', onDown)
    const id = window.setInterval(() => {
      // 展示气泡期间不打断，回到待机后的下一轮再判断
      if (stageRef.current !== 'idle') return
      const now = Date.now()
      const mutedUntil = petCfgRef.current.mutedUntil
      const muteActive = mutedUntil !== null && now < mutedUntil
      const muted = muteActive && wakeMuteAt.current !== mutedUntil
      const idleFor = now - lastActiveAt.current
      // 静音刚到期：自动回到待机并重置计时，避免立刻又被 60 分钟规则拉回睡眠
      if (wasMuted.current && !muteActive) {
        wasMuted.current = false
        lastActiveAt.current = now
        lastYawnAt.current = 0
        if (poseRef.current === 'sleeping') setPose('idle')
        return
      }
      wasMuted.current = muteActive
      if (muted || idleFor >= SLEEP_AFTER_MS) {
        if (poseRef.current !== 'sleeping') setPose('sleeping')
        return
      }
      // 静音到期或点击叫醒后回到待机
      if (poseRef.current === 'sleeping') {
        setPose('idle')
        return
      }
      // 一个无操作周期只打一次哈欠
      if (poseRef.current === 'idle' && idleFor >= YAWN_AFTER_MS && lastYawnAt.current < lastActiveAt.current) {
        lastYawnAt.current = now
        setPose('yawn')
      }
    }, 30_000)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.clearInterval(id)
    }
  }, [])

  /** 浮宠右键「安静 30 分钟」：主进程已落盘 mutedUntil，这里同步状态并立即入睡 */
  // biome-ignore lint/correctness/useExhaustiveDependencies: 订阅只需挂载一次，reset 每次渲染重建，放进依赖会重复订阅
  useEffect(() => {
    const off = window.api.onPetMute(() => {
      wakeMuteAt.current = null
      setPetCfg((v) => ({ ...v, mutedUntil: Date.now() + 30 * 60_000 }))
      reset()
      setPose('sleeping')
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
    // 每次按下都重置「是否拖动过」：聊天态不走拖拽，但点形象收起仍要靠它判断，
    // 否则上一次拖拽留下的 true 会让点击一直被吞掉
    moved.current = false
    // 聊天面板里要选中文字、点输入框，不做窗口拖拽
    if (stageRef.current === 'chat') return
    // 菜单展开时，按在菜单外（形象上）先收起菜单，不触发拖拽 / 打招呼
    if (menuOpenRef.current) {
      // 这次点击已经被菜单消费，交给后续 click 判断时不要再当成空白收起
      moved.current = true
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
    setPose('thinking')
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
      // 发现期间保持思考循环，收起列表才回待机
      setPose('thinking')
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
    setPose('thinking')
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
        setPose('thinking')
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
      setPose('thinking')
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
    setPose('thinking')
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
    // 先出提示再切进食：say() 会把形象改成 sharing，必须放在后面覆盖
    say(`谢谢！饱食度 ${r.energy.satiety}/${SATIETY_MAX} · 还能喂 ${energyLeft(r.energy)} 次`, 4200)
    setPose('eating')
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
    if (stageRef.current === 'chat') {
      closeChatRef.current()
      return
    }
    // 发现列表与搜索态点形象也收起，和聊天的关闭手势保持一致
    if (stageRef.current === 'list' || stageRef.current === 'search') {
      reset()
      return
    }
    // 睡眠时点击优先叫醒：回待机并重置 30 / 60 分钟计时
    if (poseRef.current === 'sleeping') {
      lastActiveAt.current = Date.now()
      lastYawnAt.current = 0
      wakeMuteAt.current = petCfgRef.current.mutedUntil
      setPose('idle')
      return
    }
    // 问候气泡显示期间再点一次直接换下一句，其他气泡阶段不打断
    if (stageRef.current !== 'idle' && stageRef.current !== 'msg') return
    // 有预取好的个性化句子就优先用；没有则本地句子立即顶上，不等模型
    const personal = takeGreeting()
    if (personal) {
      say(personal, 6500)
      void prefetchGreeting(personal)
    } else {
      const greeting = clickLine()
      say(greeting.text, greeting.note ? 7000 : 6500)
      if (greeting.note) setLineNote(`—— ${greeting.note}`)
      void prefetchGreeting(greeting.text)
    }
    // say() 会把形象切到 sharing，这里放在最后覆盖成挥手，播完由 PetAvatar 通知回 idle
    setPose('wave')
  }

  /** 一次性动画（挥手 / 打哈欠）播完回待机 */
  const onAvatarStateDone = useCallback((s: PetState) => {
    setPose((p) => (p === s ? 'idle' : p))
  }, [])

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

  /** 打开桌宠聊天：收起菜单与定时器，窗口切到 chat 档 */
  const openChat = () => {
    chatReturn.current = stageRef.current === 'chat' ? 'idle' : stageRef.current
    setMenu(false)
    clearTimers()
    setStageSafe('chat')
    // 进入闲聊先挥一次手，播完由 PetAvatar 通知回到待机
    setPose('wave')
  }

  /** 收起聊天：回到进入前的阶段，窗口随之缩回 */
  const closeChat = () => {
    if (stageRef.current !== 'chat') return
    setStageSafe(chatReturn.current === 'chat' ? 'idle' : chatReturn.current)
    setPose('idle')
  }
  closeChatRef.current = closeChat

  const patchPetCfg = (patch: { reduced?: boolean; reminders?: PetReminders }) => {
    setPetCfg((v) => ({ ...v, ...patch }))
    void window.api.setConfig({ pet: patch }).catch(() => {})
  }

  const menuQuiet = () => {
    const until = Date.now() + 30 * 60_000
    wakeMuteAt.current = null
    setPetCfg((v) => ({ ...v, mutedUntil: until }))
    void window.api.setConfig({ pet: { mutedUntil: until } }).catch(() => {})
    setMenu(false)
    reset()
    // 静音立即入睡；到期由 30 秒轮询唤醒
    setPose('sleeping')
  }

  /** 菜单只负责展示，动作统一在这里注入，便于集中处理关菜单与窗口尺寸 */
  const menuActions: PetMenuActions = {
    chat: () => openChat(),
    discover: () => {
      setMenu(false)
      void openDiscover()
    },
    search: () => {
      setMenu(false)
      openSearch()
    },
    feed: () => {
      setMenu(false)
      void feed()
    },
    toggleReduced: () => patchPetCfg({ reduced: !petCfg.reduced }),
    setReminders: (value) => patchPetCfg({ reminders: value }),
    showMain: () => {
      setMenu(false)
      restoreSize()
      window.api.showMain()
    },
    settings: () => {
      setMenu(false)
      restoreSize()
      void window.api.petSettings()
    },
    quiet: menuQuiet,
    hide: () => {
      setMenu(false)
      window.api.hidePet()
    },
    quit: () => {
      setMenu(false)
      void window.api.petQuit()
    }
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

  // 聊天态点面板外的空白收起。用窗口级监听而不是根节点 mouseup：
  // 卡片 padding、根节点留白、甚至 #root 都可能是点击目标，逐层判断容易漏
  useEffect(() => {
    if (stage !== 'chat') return
    const onUp = (e: MouseEvent) => {
      if (moved.current) return
      const el = e.target as Element | null
      if (
        el?.closest('[data-pet-chat]') ||
        el?.closest('.pet-avatar-slot') ||
        el?.closest('.pet-menu')
      ) {
        return
      }
      closeChatRef.current()
    }
    window.addEventListener('mouseup', onUp)
    return () => window.removeEventListener('mouseup', onUp)
  }, [stage])

  // 聊天、发现列表、搜索结果都按 ESC 收起，和菜单的关闭手势保持一致
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset 每次渲染重建，放进依赖会反复挂载监听；只需随 stage 切换
  useEffect(() => {
    if (stage !== 'chat' && stage !== 'list' && stage !== 'search') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (stageRef.current === 'chat') closeChatRef.current()
      else reset()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stage])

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
          cursor: stage === 'chat' ? 'default' : dragging ? 'grabbing' : 'grab',
          userSelect: stage === 'chat' ? 'text' : 'none',
          WebkitUserSelect: stage === 'chat' ? 'text' : 'none',
          fontFamily:
            '"Noto Sans SC", -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", sans-serif',
          fontSize: 12
        } as React.CSSProperties
      }
      onMouseDown={dragStart}
      onMouseUp={(e) => {
        stopDrag()
        // 点在气泡与形象之外的空白处收起；拖动过窗口就不算点击
        if (e.target !== e.currentTarget || moved.current) return
        if (stageRef.current === 'list' || stageRef.current === 'search') reset()
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        // 聊天面板里右键不弹菜单，避免打断输入
        if (stageRef.current === 'chat') return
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
          width: stage === 'chat' ? '100%' : 348,
          maxWidth: '100%',
          flex: stage === 'chat' ? 1 : undefined,
          minHeight: 0,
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

        {/* 待办到点：用户自己定的约定，不占内容推荐配额 */}
        {stage === 'todo' && todoItem && (
          <>
            <Head text="待办提醒" extra={timestampToClock(todoItem.remindAt ?? Date.now())} />
            <Title>{todoItem.title}</Title>
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Btn
                primary
                onClick={() => {
                  void (async () => {
                    const cur = await db.todos.get(todoItem.id)
                    if (cur) await db.todos.put({ ...cur, done: true, doneAt: Date.now() })
                    // 复用「本地库变了，请重读」通道，让主窗口同步勾选状态
                    await window.api.notifySaved().catch(() => {})
                    setPose('growing')
                    say('完成啦，真棒！')
                  })()
                }}
              >
                完成
              </Btn>
              <Btn
                ghost
                onClick={() => {
                  void (async () => {
                    const cur = await db.todos.get(todoItem.id)
                    if (cur) await db.todos.put(snoozeTodo(cur, SNOOZE_MS))
                    say('好，5 分钟后再叫你')
                  })()
                }}
              >
                5 分钟后再说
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
          <ListBubble
            items={items}
            kind={listKind}
            onOpen={(p) => openCard(p, listKind)}
            onRefresh={() => (listKind === 'search' ? openSearch() : void openDiscover())}
            onCollapse={reset}
          />
        )}

        {/* 搜索输入 */}
        {stage === 'search' && (
          <SearchBubble
            scope={scope}
            query={query}
            busy={busy}
            inputRef={inputRef}
            onScope={setScope}
            onQuery={setQuery}
            onSearch={() => void runSearch()}
            onCancel={reset}
          />
        )}

        {/* 单条卡片 */}
        {stage === 'card' && item && (
          <CardBubble
            item={item}
            from={fromRef.current}
            onDetail={() => void window.api.petDetail(item.url)}
            onCollect={(star) => void collect(item, star)}
            onNext={nextOne}
            onBack={backToList}
          />
        )}

        {/* 收下了 */}
        {stage === 'saved' && (
          <div style={{ color: '#3d4a68' }}>
            {starred ? '收好了，已收藏 · ' : '收下了，我记住了 · '}
            归到「{savedTo}」{petCfg.energy ? '' : '（能量已关）'}
          </div>
        )}

        {/* 一句话反应 */}
        {stage === 'msg' && (
          <div style={{ whiteSpace: 'pre-wrap' }}>
            {line}
            {lineNote && (
              <div style={{ marginTop: 4, fontSize: 11, lineHeight: 1.5, color: '#8a96a8' }}>
                {lineNote}
              </div>
            )}
          </div>
        )}

        {/* 桌宠内聊天 */}
        {stage === 'chat' && <PetChatPanel onClose={closeChatRef.current} />}
      </div>

      {menuOpen && (
        <PetMenu
          side={side}
          feedEnabled={petCfg.feed}
          reduced={petCfg.reduced}
          reminders={petCfg.reminders}
          actions={menuActions}
        />
      )}

      <div className="pet-avatar-slot">
        <PetAvatar
          skin={petCfg.skin}
          state={pose}
          size={AVATAR_W}
          label="看山"
          onClick={onPetClick}
          animated={!staticPet}
          onStateDone={onAvatarStateDone}
        />
        {petCfg.reduced && celebrating && <span className="pet-lv">Lv.{level}</span>}
      </div>
    </div>
  )
}
