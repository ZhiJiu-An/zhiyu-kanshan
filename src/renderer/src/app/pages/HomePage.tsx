/**
 * 今日工作台。
 * [BACKEND] 阅读进度、打卡与阅读统计来自本地真实记录；热榜/直答在发现页。
 */

import type { PetState } from '@shared/contracts'
import type { ReadingItem, TodoItem } from '@shared/types'
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  Flame,
  Leaf,
  MoreHorizontal,
  PawPrint,
  Quote,
  Search,
  Sparkles,
  Utensils
} from 'lucide-react'
import { useState } from 'react'
import type { Persona } from '@/lib/persona'
import type { PetSnapshot } from '@/lib/petSnapshot'
import { PetAvatar } from '@/pet/PetAvatar'
import GoalCard from '../components/GoalCard'
import Heading from '../components/Heading'
import TodoManagerModal from '../components/TodoManagerModal'
import type { Card } from '../data'
import { type Page, petStateLabel } from '../workspaceStore'

interface Props {
  name: string
  skin: number
  petState: PetState
  view: PetSnapshot
  persona: Persona | null
  readingItems: ReadingItem[]
  cards: Card[]
  visits: { day: string; at: number }[]
  visitSet: Set<string>
  todayKey: string
  pendingCount: number
  readPercent: number
  onGo: (p: Page) => void
  onLibrarySection: (s: string) => void
  onCheckin: () => void
  onOpenCard: (c: Card) => void
  /** 今日待办：真实记录与进度 */
  todos: TodoItem[]
  todoProgress: { done: number; total: number }
  /** 往期未完成，管理面板打开时加载 */
  historyTodos: TodoItem[]
  onLoadHistory: () => void
  onAddTodo: (title: string) => void
  onToggleTodo: (id: string) => void
  onEditTodo: (id: string, title: string) => void
  onRemoveTodo: (id: string) => void
  onRemindTodo: (id: string, clock: string | null) => void
  onReorderTodo: (movedId: string, prevId: string | null, nextId: string | null) => void
  onMoveTodoToToday: (id: string) => void
}

export default function HomePage({
  name,
  skin,
  petState,
  view,
  persona,
  readingItems,
  cards,
  visits,
  visitSet,
  todayKey,
  pendingCount,
  readPercent,
  onGo,
  onLibrarySection,
  onCheckin,
  onOpenCard,
  todos,
  todoProgress,
  historyTodos,
  onLoadHistory,
  onAddTodo,
  onToggleTodo,
  onEditTodo,
  onRemoveTodo,
  onRemindTodo,
  onReorderTodo,
  onMoveTodoToToday
}: Props) {
  const [managerOpen, setManagerOpen] = useState(false)
  const openManager = () => {
    setManagerOpen(true)
    onLoadHistory()
  }

  const openFavorites = () => {
    onGo('library')
    onLibrarySection('收藏文章')
  }

  return (
    <>
      <Heading
        label="今天，也向世界靠近一点"
        sub="不必一次读懂整个世界。和看山一起，从一个好问题开始。"
        action={
          <span className="date-pill">
            <CalendarDays size={15} />
            {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
          </span>
        }
      />
      <div className="home-grid">
        <section className="main-column">
          <div className="hero">
            <div className="hero-copy">
              <span className="pill light">
                <span className="online-dot" />
                一起保持好奇
              </span>
              <h2>
                你的每一次探索，
                <br />
                都是我们的<span>共同成长。</span>
              </h2>
              <p>
                看山为你找到了新的灵感。
                <br />
                读一点，记一点，让知识慢慢成为你的。
              </p>
              <button className="button primary" onClick={openFavorites}>
                继续待读 <ArrowRight size={17} />
              </button>
              <div className="hero-progress">
                <span>
                  {pendingCount ? `收藏文章 · 待读 ${pendingCount} 篇` : '还没有待读，去发现页看看'}
                </span>
                <span>{readPercent}%</span>
              </div>
              <div className="progress">
                <i style={{ width: `${readPercent}%` }} />
              </div>
            </div>
            <div className="hero-art">
              <span className="orbit-ring ring1" />
              <span className="orbit-ring ring2" />
              <span className="star star1">✦</span>
              <span className="star star2">✧</span>
              <div className="hero-bubble">
                今天，想探索什么？ <Sparkles size={13} />
              </div>
              <PetAvatar skin={skin} state="idle" size={255} label={name} animated={false} />
              <div className="pet-caption">
                <span className="online-dot" />
                {name}正在等你一起出发
              </div>
            </div>
          </div>

          <div className="quick-links">
            {[
              { label: '知乎搜索', sub: '寻找一个答案', icon: Search, fn: () => onGo('discover') },
              { label: '知乎热榜', sub: '看看正在发生什么', icon: Flame, fn: () => onGo('discover') },
              { label: '我的收藏', sub: '让好内容留下来', icon: Bookmark, fn: openFavorites },
              { label: '问问看山', sub: '一起把问题想明白', icon: Sparkles, fn: () => onGo('discover') }
            ].map((x, i) => (
              <button key={x.label} onClick={x.fn}>
                <span className={`quick-icon qi${i}`}>
                  <x.icon size={20} />
                </span>
                <span>
                  <strong>
                    {x.label}
                    <ArrowUpRight size={13} />
                  </strong>
                  <small>{x.sub}</small>
                </span>
              </button>
            ))}
          </div>

          <div className="section-heading">
            <h2>
              最近的收藏 <span className="mini-tag">来自你的待读清单</span>
            </h2>
            <button className="text-button" onClick={openFavorites}>
              全部收藏 <ArrowRight size={15} />
            </button>
          </div>
          <div className="article-grid">
            {readingItems.slice(0, 3).map((r) => (
              <article className="article-card compact" key={r.id}>
                <button className="art-cover books" onClick={openFavorites} aria-label={r.title}>
                  <span className="cover-orbit" />
                  <span className="cover-symbol">
                    <BookOpen />
                  </span>
                  <small>{r.readAt ? '已读' : '待读'}</small>
                </button>
                <div className="article-copy">
                  <div className="eyebrow">
                    <span className="blue-dot" />
                    {r.platform === 'zhihu' ? '知乎' : '网页'} ·{' '}
                    {new Date(r.addedAt).toLocaleDateString('zh-CN')}
                  </div>
                  <button className="text-title" onClick={openFavorites}>
                    {r.title}
                  </button>
                  <p>{r.summary || '还没有摘要，点进原文读一读。'}</p>
                  <div className="article-meta">
                    <span>{r.author || '未知作者'}</span>
                  </div>
                </div>
              </article>
            ))}
            {!readingItems.length && (
              <div className="empty">还没有收藏文章，去发现页把想读的内容留下来。</div>
            )}
          </div>

          <div className="review-card">
            <div className="review-icon">
              <Quote size={22} />
            </div>
            <div>
              <span className="overline">值得再看的一句话</span>
              <h3>{cards[0]?.summary || '每一次认真提问，都是探索的开始。'}</h3>
              <p>让收藏不止于收藏，让知识再次与你相遇。</p>
            </div>
            <button
              className="round-button"
              aria-label="回顾知识卡"
              onClick={() => {
                if (cards[0]) onOpenCard(cards[0])
                else onGo('library')
              }}
            >
              <ArrowUpRight size={20} />
            </button>
          </div>
        </section>

        <aside className="right-column">
          <section className="panel companion-card">
            <div className="panel-heading">
              <h3>我的阅读伙伴</h3>
              <button className="icon-button" title="查看伙伴" onClick={() => onGo('pet')}>
                <MoreHorizontal size={19} />
              </button>
            </div>
            <div className="companion-head">
              <div className="pet-avatar">
                <PetAvatar skin={skin} state={petState} size={52} label={name} />
              </div>
              <div>
                <h3>
                  {name} <span className="level">Lv.{view.level}</span>
                </h3>
                <span className="personality">
                  <Sparkles size={12} />
                  {persona?.main?.type ?? '观察中'} · {petStateLabel[petState]}
                </span>
              </div>
            </div>
            <div className="progress-label">
              <span>成长进度</span>
              <strong>
                {view.progress} <small>/ {view.levelSize}</small>
              </strong>
            </div>
            <div className="progress">
              <i style={{ width: `${Math.round((view.progress / view.levelSize) * 100)}%` }} />
            </div>
            <div className="pet-stats">
              <span>
                <Utensils size={15} />
                饱食度{' '}
                <b>
                  {view.satiety}/{view.satietyMax}
                </b>
              </span>
              <span>
                <BookOpen size={15} />
                知识卡 <b>{view.cardCount}</b>
              </span>
            </div>
            <div className="pet-quote">
              “{readingItems.length ? '你读过的每一页，我都想陪你记住。' : '世界那么大，我们一起慢慢看。'}”
            </div>
            <button className="button full subtle" onClick={() => onGo('pet')}>
              去看看我的伙伴 <ChevronRight size={15} />
            </button>
          </section>

          <section className="panel checkin-card">
            <div className="panel-heading">
              <h3>
                <CalendarDays size={17} />
                今日打卡
              </h3>
              <span className="muted">慢慢来，也很好</span>
            </div>
            <div className="week-days">
              {Array.from({ length: 7 }, (_, i) => {
                const d = new Date()
                d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i)
                const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
                  d.getDate()
                ).padStart(2, '0')}`
                return (
                  <div key={i}>
                    <small>{'一二三四五六日'[i]}</small>
                    <span className={visitSet.has(key) ? 'done' : key === todayKey ? 'today' : ''}>
                      {visitSet.has(key) ? <Check size={15} /> : d.getDate()}
                    </span>
                  </div>
                )
              })}
            </div>
            <button
              className={`button full ${visitSet.has(todayKey) ? 'subtle' : 'primary'}`}
              onClick={onCheckin}
              disabled={visitSet.has(todayKey)}
            >
              {visitSet.has(todayKey) ? (
                <>
                  <CheckCheck size={16} />
                  今天也一起进步了
                </>
              ) : (
                <>
                  <PawPrint size={16} />
                  和看山打个招呼
                </>
              )}
            </button>
            <p className="fine-print">累计到访 {visits.length} 天 · 休息也不会失去成长</p>
          </section>

          <GoalCard
            items={todos}
            progress={todoProgress}
            onAdd={onAddTodo}
            onToggle={onToggleTodo}
            onEdit={onEditTodo}
            onRemove={onRemoveTodo}
            onRemind={onRemindTodo}
            onReorder={onReorderTodo}
            onOpenManager={openManager}
          />
          <div className="quiet-note">
            <Leaf size={15} />
            不催促，不打扰。按你的节奏来。
          </div>
        </aside>
      </div>

      {managerOpen && (
        <TodoManagerModal
          today={todos}
          history={historyTodos}
          onAdd={onAddTodo}
          onToggle={onToggleTodo}
          onEdit={onEditTodo}
          onRemove={onRemoveTodo}
          onReorder={onReorderTodo}
          onMoveToToday={onMoveTodoToToday}
          onClose={() => setManagerOpen(false)}
        />
      )}
    </>
  )
}
