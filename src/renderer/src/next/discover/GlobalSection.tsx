import { ExternalLink } from 'lucide-react'
import type { FeedItem } from './useDiscoverFeed'

function dateText(v?: string): string {
  if (!v) return ''
  const d = new Date(v)
  return Number.isNaN(d.getTime())
    ? ''
    : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function GlobalSection({
  items,
  onOpen
}: {
  items: FeedItem[]
  onOpen: (item: FeedItem) => void
}) {
  if (!items.length) return null

  return (
    <section className="global-section">
      <div className="section-heading">
        <h2>
          全网补充
          <span className="mini-tag">外部资料</span>
        </h2>
        <span className="muted">{items.length} 条 · 仅作延伸阅读，不参与生成</span>
      </div>
      <div className="global-list">
        {items.map((item, i) => (
          <article className="global-item" key={`${item.url}-${i}`}>
            <div className="global-copy">
              <div className="eyebrow">
                <span className="blue-dot" />
                {item.siteName || item.author}
                {dateText(item.publishedAt) ? ` · ${dateText(item.publishedAt)}` : ''}
              </div>
              <button className="text-title" onClick={() => onOpen(item)}>
                {item.title}
              </button>
              <p>{item.summary || '接口没返回摘要，点开可查看原文。'}</p>
            </div>
            <button className="icon-button" onClick={() => onOpen(item)} title="打开原文">
              <ExternalLink size={15} />
            </button>
          </article>
        ))}
      </div>
    </section>
  )
}
