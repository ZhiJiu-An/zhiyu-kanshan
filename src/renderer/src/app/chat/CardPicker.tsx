/**
 * 知识卡选择器：从本地库里挑最多 3 张，作为本轮提问的引用。
 * 只负责选择，落库交给父级的 setCardRefs。
 */
import type { KnowledgeCard } from '@shared/types'
import { Search, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { db } from '@/db'
import { MAX_CARDS, toggleCardRef } from '@/lib/chatAugment'

interface Props {
  selected: string[]
  onToggle: (id: string) => void
  onClose: () => void
}

const MAX_SHOW = 50

export default function CardPicker({ selected, onToggle, onClose }: Props) {
  const [cards, setCards] = useState<KnowledgeCard[]>([])
  const [query, setQuery] = useState('')
  const [warn, setWarn] = useState('')

  useEffect(() => {
    let live = true
    void db.cards.toArray().then((rows) => {
      if (live) setCards([...rows].sort((a, b) => b.createdAt - a.createdAt))
    })
    return () => {
      live = false
    }
  }, [])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    const hit = q
      ? cards.filter((c) => c.title.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase().includes(q)))
      : cards
    return hit.slice(0, MAX_SHOW)
  }, [cards, query])

  const toggle = (id: string) => {
    if (!toggleCardRef(selected, id)) {
      setWarn(`最多引用 ${MAX_CARDS} 张，先取消一张再选`)
      return
    }
    setWarn('')
    onToggle(id)
  }

  return (
    <div className="card-picker" role="dialog" aria-label="选择要引用的知识卡">
      <div className="card-picker-head">
        <div className="card-picker-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="按标题或标签筛选"
            aria-label="筛选知识卡"
          />
        </div>
        <span className="card-picker-count">
          已选 {selected.length}/{MAX_CARDS}
        </span>
        <button type="button" className="icon-button" onClick={onClose} aria-label="关闭选择器">
          <X size={16} />
        </button>
      </div>

      {warn && <p className="card-picker-warn">{warn}</p>}

      {shown.length === 0 ? (
        <p className="card-picker-empty">
          {cards.length === 0 ? '知识库还是空的，先去发现页收几张卡。' : '没有匹配的卡片。'}
        </p>
      ) : (
        <div className="card-picker-list">
          {shown.map((c) => {
            const on = selected.includes(c.id)
            return (
              <button
                type="button"
                key={c.id}
                className={`card-picker-item ${on ? 'on' : ''}`}
                onClick={() => toggle(c.id)}
                aria-pressed={on}
              >
                <span className="card-picker-title">{c.title}</span>
                {c.conclusion && <span className="card-picker-desc">{c.conclusion}</span>}
                {on && <span className="card-picker-badge">已引用</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
