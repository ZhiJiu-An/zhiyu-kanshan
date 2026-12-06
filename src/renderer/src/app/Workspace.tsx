/**
 * 主窗口外壳：路由、跨页状态、全局副作用与布局骨架。
 *
 * 页面正文拆到 `pages/`，通用部件拆到 `components/`，
 * 本地偏好 Store 与导航常量在 `workspaceStore.ts`。
 * 这里只负责把它们接起来，不承载页面细节。
 */

import { Plus } from 'lucide-react'
import type React from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import './styles/style.css'
import type { PetState } from '@shared/contracts'
import { normalizePetConfig } from '@shared/petConfig'
import { dayKey as dateOf, readDays, readingStreak, visitDays } from '@/lib/activity'
import { migrateLegacyKnowledge } from '@/lib/migrate'
import { upsertIdentityMemory } from '@/lib/memories'
import { feedOnce } from '@/lib/petEnergy'
import { LEVEL_SIZE, loadPetSnapshot, type PetSnapshot } from '@/lib/petSnapshot'
import { applySeedBackup } from '@/lib/seed'
import { clockToTimestamp, todoProgress } from '@/lib/todo'
import { useApp } from '@/stores/app'
import { useChat } from '@/stores/chat'
import { toUiCard } from './bridge'
import AddModal from './components/AddModal'
import CardModal from './components/CardModal'
import FloatingPet from './components/FloatingPet'
import Heading from './components/Heading'
import Sidebar from './components/Sidebar'
import Toast from './components/Toast'
import Topbar from './components/Topbar'
import DiscoverPage from './DiscoverPage'
import type { Card } from './data'
import KnowledgeLibrary from './KnowledgeLibrary'
import HistoryPage from './pages/HistoryPage'
import HomePage from './pages/HomePage'
import ChatPage from './pages/ChatPage'
import CheckPage from './pages/CheckPage'
import PetPage from './pages/PetPage'
import SettingsPage from './SettingsPage'
import type { TabId } from './settings/types'
import {
  defaults,
  load,
  migrate,
  type Page,
  type PetTab,
  petTabs,
  STORE_KEY,
  type Store
} from './workspaceStore'
import ZhihuToolbox from './ZhihuToolbox'

export default function Workspace() {
  const [librarySection, setLibrarySection] = useState('收藏文章')
  const [toolbox, setToolbox] = useState(false)
  const [s, setS] = useState<Store>(load)
  // 浏览器演示版（mock 后端）：没有真实桌宠窗口，改用页面内浮宠
  const browserDemo = (window as unknown as { __mock?: unknown }).__mock !== undefined
  const [page, setPage] = useState<Page>('home')
  const [settingsTab, setSettingsTab] = useState<TabId | undefined>(undefined)
  const [toast, setToast] = useState('')
  /** 提示条上的可点击动作，例如保存知识卡后「点击修改」 */
  const [toastAction, setToastAction] = useState<{ run: () => void } | null>(null)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState({ q: '', n: 0 })
  const [focusTarget, setFocusTarget] = useState<{ url: string; n: number } | null>(null)
  const [modal, setModal] = useState<'add' | 'card' | null>(null)
  const [selectedCard, setSelectedCard] = useState<Card | null>(null)
  const [petTab, setPetTab] = useState<PetTab>('衣橱')
  const [preview, setPreview] = useState<number | null>(null)
  const [petState, setPetState] = useState<PetState>('idle')
  const [mobile, setMobile] = useState(false)
  const [petVisible, setPetVisible] = useState(true)
  const [snap, setSnap] = useState<PetSnapshot | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const {
    cards: storedCards,
    loadCards,
    saveNote,
    saveAnswer,
    moveCard,
    deleteCard,
    readingItems,
    addReadingItem,
    loadReadingItems,
    persona,
    loadPersona,
    visits,
    loadVisits,
    checkInToday,
    todos,
    loadTodos,
    addTodo,
    toggleTodo,
    editTodo,
    removeTodo,
    reorderTodos,
    historyTodos,
    loadHistoryTodos,
    moveTodoToToday,
    setTodoRemind
  } = useApp()

  const todayKey = dateOf()
  const visitSet = new Set(visitDays(visits))
  const readDaySet = new Set(readDays(readingItems))
  const streak = readingStreak([...readDaySet], new Date())
  const finishedReads = readingItems.filter((r) => r.readAt).length
  const pendingCount = readingItems.filter((r) => !r.readAt).length
  const readPercent = readingItems.length
    ? Math.round(((readingItems.length - pendingCount) / readingItems.length) * 100)
    : 0
  // 待办只统计真实记录，进度与列表同源
  const todoStat = todoProgress(todos)

  const refreshSnap = useCallback(async () => {
    try {
      setSnap(await loadPetSnapshot())
    } catch {
      /* 快照读失败时保留上一次的值 */
    }
  }, [])
  const refreshPetVisible = useCallback(async () => {
    // 浏览器演示版没有真实窗口，显隐只由页面内浮宠自己维护
    if (browserDemo) return
    try {
      setPetVisible(await window.api.petVisible())
    } catch {
      /* 浏览器预览下没有真实浮宠窗口 */
    }
  }, [browserDemo])

  const view: PetSnapshot = snap ?? {
    satiety: 0,
    satietyMax: 10,
    energyLeft: 0,
    earned: 0,
    cardCount: 0,
    level: 1,
    progress: 0,
    levelSize: LEVEL_SIZE,
    memories: []
  }

  /** 引用稳定的提示函数：向下传递时不让子组件因父级渲染而失效 */
  const notify = useCallback((text: string) => {
    setToast(text)
    setToastAction(null)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setToast(''), 3500)
  }, [])

  /** 保存知识卡后显示归类结果；点击整条提示直接打开卡片，可改知识库 */
  const notifyCardSettled = (cardId: string, baseName: string) => {
    setToast(`已归类到「${baseName}」 · 点击修改`)
    setToastAction({
      run: () => {
        const card = useApp.getState().cards.find((c) => c.id === cardId)
        if (!card) {
          notify('知识卡还没同步好，请到「我的知识」里修改')
          return
        }
        setSelectedCard(toUiCard(card))
        setModal('card')
        setToast('')
        setToastAction(null)
      }
    })
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setToast('')
      setToastAction(null)
    }, 6000)
  }
  const patch = (p: Partial<Store>) => setS((v) => ({ ...v, ...p }))
  const go = (p: Page) => {
    setPage(p)
    setMobile(false)
    setQuery('')
    // 从侧边栏进设置时回到默认标签，避免上次的跳转目标残留
    if (p === 'settings') setSettingsTab(undefined)
  }
  /** 跳到设置页的指定标签；检查页的修复入口也走这里 */
  const goSettings = (tab: TabId) => {
    setSettingsTab(tab)
    setPage('settings')
    setMobile(false)
    setQuery('')
  }
  /** 聊天页的配置引导：直接落到设置页的模型标签 */
  const openModelSettings = () => goSettings('model')
  /** 导入 / 重置后把 IndexedDB 派生的状态全部重新拉一遍 */
  const reloadAll = () =>
    void Promise.all([loadCards(), loadReadingItems(), loadVisits(), loadTodos()])
      .then(refreshSnap)
      .then(() => loadPersona())

  useEffect(() => {
    void refreshSnap()
  }, [refreshSnap])
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') void refreshSnap()
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [refreshSnap])
  useEffect(() => {
    void refreshPetVisible()
    window.addEventListener('focus', refreshPetVisible)
    return () => window.removeEventListener('focus', refreshPetVisible)
  }, [refreshPetVisible])

  // [PET] 皮肤与偏好由主进程配置持有，浮宠与主窗口共享同一份
  // biome-ignore lint/correctness/useExhaustiveDependencies: 启动时读一次主进程配置；patch 每次渲染重建，放进依赖会重复读取
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const cfg = (await window.api.getConfig()) as { pet?: unknown }
        const pet = normalizePetConfig(cfg?.pet)
        if (!alive) return
        patch({
          skin: pet.skin,
          quiet: pet.quiet,
          muted: pet.muted,
          reduced: pet.reduced,
          reminders: pet.reminders,
          quietHours: pet.quietHours,
          todoReminder: pet.todoReminder
        })
        await window.api.setConfig({
          pet: {
            skin: pet.skin,
            quiet: pet.quiet,
            muted: pet.muted,
            reduced: pet.reduced,
            reminders: pet.reminders,
            quietHours: pet.quietHours,
            todoReminder: pet.todoReminder
          }
        })
      } catch {
        /* 取不到配置就用本地默认值 */
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    const off = window.api.onConfigChanged((p) => {
      setS((v) => {
        const n = normalizePetConfig({ ...v, ...p })
        return {
          ...v,
          skin: n.skin,
          quiet: n.quiet,
          muted: n.muted,
          reduced: n.reduced,
          reminders: n.reminders,
          quietHours: n.quietHours,
          todoReminder: n.todoReminder
        }
      })
    })
    return () => off()
  }, [])

  useEffect(() => {
    // test 包首次启动先导入内置种子（正式包无种子文件，等价空操作），
    // 拿到 prefs 时按导入备份同样的方式合并，再执行原有迁移与列表加载。
    void (async () => {
      const prefs = await applySeedBackup()
      if (prefs && typeof prefs === 'object') setS(migrate(prefs as Partial<Store>))
      await migrateLegacyKnowledge()
      await Promise.all([loadCards(), loadReadingItems(), loadVisits(), loadTodos()])
    })()
  }, [loadCards, loadReadingItems, loadVisits, loadTodos])

  // [BACKEND] 知识卡与归档状态都以 IndexedDB 为准
  useEffect(() => {
    setS((v) => ({ ...v, cards: storedCards.map((c) => toUiCard(c)) }))
    void refreshSnap()
  }, [storedCards, refreshSnap])

  // [BACKEND] 桌宠右键菜单「桌宠设置」→ 主窗口切页；桌宠收卡 → 主窗口重新读库
  useEffect(() => {
    const offNav = window.api.onMainNav((p) => {
      if (p === 'discover' || p === 'library' || p === 'settings') setPage(p as Page)
      else if (p === 'persona') {
        setPage('pet')
        setPetTab('性格')
      }
    })
    const offDirty = window.api.onStoreDirty(() => {
      void loadCards()
      void loadTodos()
      void refreshSnap()
      void useChat.getState().refresh()
    })
    const offFocus = window.api.onFocusItem((url) => {
      if (!url) return
      setPage('discover')
      setMobile(false)
      setFocusTarget((f) => ({ url, n: (f?.n ?? 0) + 1 }))
    })
    return () => {
      offNav()
      offDirty()
      offFocus()
    }
  }, [loadCards, loadTodos, refreshSnap])

  useEffect(() => {
    try {
      // 知识卡以 IndexedDB 为准，localStorage 只存偏好，避免整份卡片重复占空间
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify(s, (key, value) => (key === 'cards' ? undefined : value))
      )
    } catch {
      setToast('本地存储失败，请导出数据备份。')
    }
  }, [s])
  // 名字与用户称呼变了就同步身份记忆，聊天系统提示随后生效
  useEffect(() => {
    // 顺序执行：改名时要顺带改写其他记忆里的旧称呼，避免两次写入互相覆盖
    void (async () => {
      await upsertIdentityMemory('petName', s.name)
      await upsertIdentityMemory('userName', s.userName)
    })()
  }, [s.name, s.userName])
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', s.reduced)
  }, [s.reduced])
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModal(null)
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])

  const checkin = async () => {
    if (visitSet.has(todayKey)) return
    const added = await checkInToday()
    notify(added ? '今日打卡成功。很高兴今天也见到你！' : '今天已经打过卡啦，休息也很重要。')
  }

  const feedPet = async () => {
    try {
      const r = await feedOnce()
      await refreshSnap()
      if (!r.ok) {
        notify(
          r.reason === 'full'
            ? `看山已经吃饱啦（${r.energy.satiety}/${view.satietyMax}）`
            : '还没攒够能量，先去发现页收一张知识卡吧'
        )
        return
      }
      setPetState('eating')
      notify(`看山吃得很开心 · 饱食度 ${r.energy.satiety}/${view.satietyMax}`)
      setTimeout(() => setPetState('idle'), 2200)
    } catch {
      notify('喂食失败，请稍后再试')
    }
  }

  const applySkin = async () => {
    if (preview === null) return
    // 只有第一套默认装扮可用，其余装扮暂未满足解锁条件
    if (preview !== 0) {
      notify('当前看山属性不满足解锁条件，无法解锁')
      return
    }
    patch({ skin: preview })
    try {
      await window.api.setConfig({ pet: { skin: preview } })
    } catch {
      notify('桌面看山暂时没有响应，装扮已保存在本机')
    }
    setPreview(null)
    notify('新装扮已应用到桌面看山')
  }

  const petTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = petTabs.indexOf(petTab)
    const next = petTabs[(i + (e.key === 'ArrowRight' ? 1 : petTabs.length - 1)) % petTabs.length]
    setPetTab(next)
    document.getElementById(`pet-tab-${next}`)?.focus()
  }

  // 性格卡 → 性格详情：切到「性格」Tab 并把详情面板滚进视口
  useEffect(() => {
    void loadPersona()
  }, [loadPersona])
  const personaScroll = useRef(false)
  const scrollToPersona = () =>
    document
      .getElementById('pet-panel-性格')
      ?.scrollIntoView({ block: 'start', behavior: s.reduced ? 'auto' : 'smooth' })
  const openPersonality = () => {
    if (petTab === '性格') {
      requestAnimationFrame(scrollToPersona)
      return
    }
    personaScroll.current = true
    setPetTab('性格')
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrollToPersona 每次渲染重建；这里只按页签切换触发滚动
  useEffect(() => {
    if (petTab !== '性格' || !personaScroll.current) return
    personaScroll.current = false
    requestAnimationFrame(scrollToPersona)
  }, [petTab, s.reduced])

  return (
    <div className={browserDemo ? 'app app-web' : 'app'}>
      <Sidebar
        page={page}
        mobile={mobile}
        cardCount={s.cards.length}
        userName={s.userName}
        petVisible={petVisible}
        toolbox={toolbox}
        onGo={go}
        onOpenToolbox={() => {
          setToolbox(true)
          setMobile(false)
        }}
        onTogglePet={async () => {
          // 浏览器演示版没有独立窗口，直接控制页面内浮宠的显示
          if (browserDemo) {
            const next = !petVisible
            setPetVisible(next)
            notify(next ? '已唤出看山' : '已收起看山')
            return
          }
          try {
            if (petVisible) {
              await window.api.hidePet()
              notify('已收起桌面看山')
            } else {
              await window.api.showPet()
              notify('已唤出桌面看山')
            }
            await refreshPetVisible()
          } catch {
            notify('桌宠窗口不可用')
            await refreshPetVisible()
          }
        }}
      />

      <div className="shell">
        <Topbar
          page={page}
          query={query}
          onQuery={setQuery}
          onToggleMobile={() => setMobile(!mobile)}
          onSubmitSearch={() => {
            if (!query.trim()) return
            setPage('discover')
            setSearch((v) => ({ q: query, n: v.n + 1 }))
          }}
          onSettings={() => go('settings')}
          onAdd={() => setModal('add')}
        />
        <main>
          {page === 'discover' && (
            <DiscoverPage
              notify={notify}
              onCardSettled={notifyCardSettled}
              initialSearch={search}
              focusTarget={focusTarget}
            />
          )}
          {page === 'chat' && <ChatPage notify={notify} onConfigure={openModelSettings} />}
          {page === 'settings' && (
            <SettingsPage
              s={s}
              patch={patch}
              notify={notify}
              snapshot={s}
              initialTab={settingsTab}
              onImport={(v) => {
                if (v && typeof v === 'object') setS(migrate(v as Partial<Store>))
                reloadAll()
              }}
              onReset={() => {
                setS(defaults)
                reloadAll()
              }}
            />
          )}
          {page === 'home' && (
            <HomePage
              name={s.name}
              skin={s.skin}
              petState={petState}
              view={view}
              persona={persona}
              readingItems={readingItems}
              cards={s.cards}
              visits={visits}
              visitSet={visitSet}
              todayKey={todayKey}
              pendingCount={pendingCount}
              readPercent={readPercent}
              onGo={go}
              onLibrarySection={setLibrarySection}
              onCheckin={checkin}
              onOpenCard={(c) => {
                setSelectedCard(c)
                setModal('card')
              }}
              todos={todos}
              todoProgress={todoStat}
              historyTodos={historyTodos}
              onLoadHistory={() => void loadHistoryTodos()}
              onAddTodo={(title) => void addTodo(title)}
              onToggleTodo={(id) => void toggleTodo(id)}
              onEditTodo={(id, title) => void editTodo(id, title)}
              onRemoveTodo={(id) => void removeTodo(id)}
              onReorderTodo={(movedId, prevId, nextId) => void reorderTodos(movedId, prevId, nextId)}
              onMoveTodoToToday={(id) => void moveTodoToToday(id)}
              onRemindTodo={(id, clock) => {
                void (async () => {
                  const at = clock ? clockToTimestamp(clock) : null
                  if (clock && at === null) return notify('提醒时间格式不正确')
                  const r = await setTodoRemind(id, at)
                  if (r === 'past') notify('这个时间已经过了，换一个晚一点的吧')
                  else if (r === 'ok') notify(at ? '提醒已设置，到点看山会来叫你' : '已取消提醒')
                })()
              }}
            />
          )}
          {page === 'library' && (
            <div className="library-page">
              <Heading
                label="把读过的，变成自己的"
                sub="收藏管理阅读，知识卡留下收获。两条线，清清楚楚。"
                action={
                  <button className="button" onClick={() => setModal('add')}>
                    <Plus size={16} />
                    添加内容
                  </button>
                }
              />
              <KnowledgeLibrary
                section={librarySection}
                onSection={setLibrarySection}
                query={query}
                onQuery={setQuery}
                onOpen={(c) => {
                  setSelectedCard(c)
                  setModal('card')
                }}
                notify={notify}
              />
            </div>
          )}
          {page === 'pet' && (
            <PetPage
              name={s.name}
              skin={s.skin}
              preview={preview}
              petState={petState}
              petTab={petTab}
              view={view}
              persona={persona}
              onPreview={setPreview}
              onApplySkin={applySkin}
              onPetTab={setPetTab}
              onPetTabKey={petTabKey}
              onFeed={feedPet}
              onPet={() => {
                setPetState('growing')
                notify('看山：能一起探索世界，真好！')
                setTimeout(() => setPetState('idle'), 1800)
              }}
              onOpenPersonality={openPersonality}
              onGo={go}
            />
          )}
          {page === 'history' && (
            <HistoryPage
              visits={visits}
              visitSet={visitSet}
              readDaySet={readDaySet}
              readingItems={readingItems}
              cards={s.cards}
              storedCardCount={storedCards.length}
              streak={streak}
              finishedReads={finishedReads}
              todayKey={todayKey}
              notify={notify}
            />
          )}
          {page === 'check' && (
            <CheckPage notify={notify} prefs={s} onGoSettings={goSettings} />
          )}
          <footer className="page-footer">
            <span>看山 · 知隅</span> 知识有出处，好奇有归处。
            <span className="push">
              <span className="online-dot" />
              本地前端体验 · 无后台连接
            </span>
          </footer>
        </main>
      </div>

      {modal && (
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setModal(null)
          }}
        >
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={modal === 'add' ? '添加内容' : '知识卡详情'}
          >
            {modal === 'add' && (
              <AddModal
                onClose={() => setModal(null)}
                onSubmit={(input) => addReadingItem({ url: input.url, title: input.title, source: 'manual' })}
                onDone={(added) => {
                  setModal(null)
                  go('library')
                  setLibrarySection('收藏文章')
                  notify(added ? '已加入收藏文章 · 待读' : '这条链接已收藏，不重复添加')
                }}
              />
            )}
            {modal === 'card' && selectedCard && (
              <CardModal
                card={selectedCard}
                onClose={() => setModal(null)}
                onChange={setSelectedCard}
                onSaveAnswer={(id, answer) => void saveAnswer(id, answer)}
                onSaveNote={(id, note) => void saveNote(id, note)}
                onMove={(id, baseId) => void moveCard(id, baseId)}
                onDelete={(id) => void deleteCard(id)}
                notify={notify}
              />
            )}
          </section>
        </div>
      )}

      {toolbox && (
        <ZhihuToolbox
          onClose={() => setToolbox(false)}
          onNavigate={(target, question) => {
            setToolbox(false)
            go(target)
            if (target === 'discover' && question) {
              setQuery(question)
              setSearch((v) => ({ q: question, n: v.n + 1 }))
            }
          }}
        />
      )}
      {toast && (
        <Toast
          text={toast}
          onClose={() => {
            setToast('')
            setToastAction(null)
          }}
          onClick={toastAction?.run}
        />
      )}
      {browserDemo && petVisible && <FloatingPet />}
    </div>
  )
}
