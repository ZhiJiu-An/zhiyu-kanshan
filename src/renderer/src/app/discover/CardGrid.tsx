import { Sparkles } from 'lucide-react'
import { useState } from 'react'
import { themeName } from '../bridge'
import type { FeedItem } from './useDiscoverFeed'

function Card({ item, onOpen }: { item: FeedItem; onOpen: () => void }) {
  const [broken, setBroken] = useState(false)
  const showThumb = !!item.thumb && !broken

  return (
    <article className="article-card">
      <div className="article-copy">
        <div className="eyebrow">
          <span className="blue-dot" />
          {themeName(item.theme)} · {item.kind === 'web' ? item.siteName || '全网' : item.author}
        </div>
        <button className="text-title" onClick={onOpen}>
          {item.title}
        </button>
        <p>{item.summary || '接口没返回摘要，点开可查看原文。'}</p>
        <div className="article-meta">
          <span>{item.kind === 'web' ? '外部资料' : '问问看山'}</span>
          <button className="icon-button" onClick={onOpen} title="问问看山" aria-label="问问看山">
            <Sparkles size={16} />
          </button>
        </div>
      </div>
      {showThumb && (
        <button className="article-thumb" onClick={onOpen} aria-label={`打开${item.title}`}>
          <img
            src={item.thumb}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
          />
        </button>
      )}
    </article>
  )
}

export default function CardGrid({
  items,
  onOpen,
  emptyText
}: {
  items: FeedItem[]
  onOpen: (item: FeedItem) => void
  emptyText?: string
}) {
  if (!items.length) {
    return <p className="fine-print">{emptyText ?? '这里还没有内容。'}</p>
  }

  return (
    <div className="article-grid discover-grid">
      {items.map((item, i) => (
        <Card key={`${item.url}-${i}`} item={item} onOpen={() => onOpen(item)} />
      ))}
    </div>
  )
}
