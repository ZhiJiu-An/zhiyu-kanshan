/**
 * 助手消息下方的参考来源：知识卡只显示标题，网页可点开外部链接。
 * 搜索失败时同一位置给出一句提示，避免用户以为引用没生效。
 */
import type { ChatReference } from '@/db'

interface Props {
  references?: ChatReference[]
  note?: string
}

export default function ReferenceList({ references, note }: Props) {
  const cards = (references ?? []).filter((r) => r.kind === 'card')
  const web = (references ?? []).filter((r) => r.kind === 'web')
  if (!note && cards.length === 0 && web.length === 0) return null

  return (
    <div className="chat-refs">
      {note && <p className="chat-refs-note">{note}</p>}
      {cards.length > 0 && (
        <div className="chat-refs-group">
          <span className="chat-refs-label">知识卡</span>
          {cards.map((r) => (
            <span className="chat-ref-card" key={r.id ?? r.title} title={r.title}>
              {r.title}
            </span>
          ))}
        </div>
      )}
      {web.length > 0 && (
        <div className="chat-refs-group">
          <span className="chat-refs-label">全网资料</span>
          {web.map((r, i) =>
            r.url ? (
              <button
                type="button"
                className="chat-ref-link"
                key={`${r.url}-${i}`}
                onClick={() => void window.api.openExternal(r.url as string)}
                title={r.title}
              >
                {r.site ? `${r.site} · ` : ''}
                {r.title}
              </button>
            ) : (
              <span className="chat-ref-card" key={`${r.title}-${i}`}>
                {r.title}
              </span>
            )
          )}
        </div>
      )}
    </div>
  )
}
