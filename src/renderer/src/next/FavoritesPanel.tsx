/**
 * 知乎收藏面板
 * [BACKEND] 走 zhihu-cli 的 me favorites recent；失败或演示模式回落本地快照。
 * 新界面原本没有这个入口，这里按目标界面的 `.knowledge-grid` 样式补上。
 */

import { Bookmark, ExternalLink, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'

export default function FavoritesPanel({ notify }: { notify: (t: string) => void }) {
  const [items, setItems] = useState<any[]>([])
  const [demo, setDemo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // biome-ignore lint/correctness/useExhaustiveDependencies: 进页面拉一次即可，load 每次渲染重建，交换依赖会反复请求
  useEffect(() => {
    void load()
  }, [])

  async function load() {
    setLoading(true)
    setError('')
    try {
      const res = (await window.api.favorites(50)) as {
        items: any[]
        demo: boolean
        reason?: string
      }
      setItems(res.items ?? [])
      setDemo(Boolean(res.demo))
      // 接口降级时带回真实原因，便于区分「没配密钥」和「网络不通」
      if (res.demo && res.reason && !(res.items ?? []).length) setError(res.reason)
    } catch {
      setItems([])
      setDemo(false)
      setError('请求知乎收藏失败：可能是未配置 Access Secret，或网络不可用。')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="panel" style={{ marginBottom: 18 }}>
      <div className="section-heading">
        <h2>
          <Bookmark size={18} />
          知乎收藏
          <span className="mini-tag">真实接口</span>
        </h2>
        <button className="text-button" onClick={() => void load()}>
          <RefreshCw size={14} />
          {loading ? '同步中…' : demo ? '本地快照' : '刷新'}
        </button>
      </div>
      {items.length === 0 ? (
        <div className="empty" style={{ padding: '22px 0' }}>
          <Bookmark />
          <h3>{loading ? '正在同步知乎收藏…' : '没有取到知乎收藏'}</h3>
          <p>
            {loading
              ? '正在同步…'
              : error ||
                (demo
                  ? '演示模式下使用本地快照，快照里目前没有收藏。'
                  : '接口没有返回收藏内容；若未配置 Access Secret，请先在设置里填写。')}
          </p>
        </div>
      ) : (
        <div className="knowledge-grid">
          {items.map((it) => (
            <button
              key={it.Url}
              className="knowledge-card"
              onClick={() => {
                void window.api.openExternal(it.Url)
                notify('已在浏览器打开知乎收藏原文')
              }}
            >
              <span className="knowledge-label">
                <Bookmark size={14} />
                知乎收藏
                <ExternalLink size={16} />
              </span>
              <h3>{it.Title}</h3>
              <p>{String(it.Summary ?? '').slice(0, 120) || '（接口未返回摘要）'}</p>
              <footer>
                <span>{it.Author?.Name ?? '知乎'}</span>
                <span>打开原文</span>
              </footer>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
