/**
 * 阅读足迹。
 * [BACKEND] 由本地到访记录与已读文章推算。
 */

import { KNOWLEDGE_BASES, type ReadingItem } from '@shared/types'
import { BookOpen, CalendarDays, Flame, Leaf, Sparkles } from 'lucide-react'
import { dayKey as dateOf } from '@/lib/activity'
import Heading from '../components/Heading'
import type { Card } from '../data'

interface Props {
  visits: { day: string; at: number }[]
  visitSet: Set<string>
  readDaySet: Set<string>
  readingItems: ReadingItem[]
  cards: Card[]
  storedCardCount: number
  streak: number
  finishedReads: number
  todayKey: string
  notify: (t: string) => void
}

export default function HistoryPage({
  visits,
  visitSet,
  readDaySet,
  readingItems,
  cards,
  storedCardCount,
  streak,
  finishedReads,
  todayKey,
  notify
}: Props) {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth()
  const leading = (new Date(year, month, 1).getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()

  return (
    <>
      <Heading label="每一步小小的探索，都算数" sub="不比较速度，只记录你与世界相遇的时刻。" />
      <div className="stat-row">
        <div>
          <CalendarDays />
          <strong>{visits.length}</strong>
          <span>天来访</span>
        </div>
        <div>
          <Flame />
          <strong>{streak}</strong>
          <span>天连续阅读</span>
        </div>
        <div>
          <BookOpen />
          <strong>{finishedReads}</strong>
          <span>篇完成阅读</span>
        </div>
        <div>
          <Sparkles />
          <strong>{storedCardCount}</strong>
          <span>份知识收获</span>
        </div>
      </div>
      <p className="fine-print">连续阅读按最近一次已读日向前计算，中断后只保留最近一段，不按自然日累积。</p>
      <div className="history-layout">
        <section className="panel calendar-panel">
          <div className="section-heading">
            <h2>
              {year} 年 {month + 1} 月
            </h2>
            <span className="pill">阅读日历</span>
          </div>
          <div className="calendar">
            {'一二三四五六日'.split('').map((x) => (
              <strong key={x}>{x}</strong>
            ))}
            {Array.from({ length: leading }, (_, i) => (
              <span key={`blank${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const d = `${year}-${String(month + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
              const visited = visitSet.has(d)
              const read = readDaySet.has(d)
              const reads = readingItems.filter((r) => r.readAt && dateOf(r.readAt) === d).length
              return (
                <button
                  key={i}
                  className={`${visited ? 'done' : ''} ${read ? 'read' : ''} ${d === todayKey ? 'today' : ''}`}
                  onClick={() =>
                    notify(
                      visited || read
                        ? `${d} · ${visited ? '已打卡到访' : '未打卡'} · 完成阅读 ${reads} 篇`
                        : `${d} 当天没有记录`
                    )
                  }
                >
                  {i + 1}
                  {visited ? (
                    <span className={read ? 'both' : undefined}>✦</span>
                  ) : read ? (
                    <span>✧</span>
                  ) : null}
                </button>
              )
            })}
          </div>
          <p className="fine-print">✦ 到访 · ✧ 阅读 · 同日两种记录显示实心 ✦。</p>
        </section>
        <section className="panel">
          <h2>你探索过的方向</h2>
          {KNOWLEDGE_BASES.filter((b) => b.id !== 'inbox').map((b) => {
            const n = cards.filter((c) => c.tag === b.name).length
            const total = cards.length
            return (
              <div className="trait" key={b.id}>
                <div>
                  <span>{b.name}</span>
                  <span>{n} 张</span>
                </div>
                <div className="progress">
                  <i style={{ width: `${total ? (n / total) * 100 : 0}%` }} />
                </div>
              </div>
            )
          })}
          <div className="soft-box">
            <Leaf />
            <h3>成长没有标准速度</h3>
            <p>今天读一点，明天休息一下。你已经获得的知识和成长，都不会消失。</p>
          </div>
        </section>
      </div>
    </>
  )
}
