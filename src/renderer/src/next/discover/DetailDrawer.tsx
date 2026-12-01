import { useEffect } from 'react'
import { Bookmark, ExternalLink, RefreshCw, Sparkles, X } from 'lucide-react'
import { themeName } from '../bridge'
import { AnswerBody } from './AnswerPanel'
import type { AskState } from './useAsk'
import type { DiscoverThemeId } from '../bridge'

/** 发现项与收藏文章共用的抽屉展示数据 */
export interface DetailItem {
  title: string
  url: string
  summary: string
  author: string
  kind: 'zhihu' | 'web'
  theme?: DiscoverThemeId | null
  siteName?: string
}

interface DetailDrawerProps {
  item: DetailItem | null
  ask: AskState
  saved: boolean
  readingSaved: boolean
  onExplain: () => void
  onSave: () => void
  onSaveReading?: () => void
  onRemoveReading?: () => void
  onOpenSaved?: () => void
  onClose: () => void
  onOpenUrl: (url: string) => void
  /** 覆盖头部来源标签，例如「收藏文章 · 知乎」 */
  themeLabel?: string
  /** 允许没有直答时也保存知识卡 */
  allowEmptySave?: boolean
  /** 覆盖保存区提示文案 */
  saveHint?: string
}

export default function DetailDrawer({
  item,
  ask,
  saved,
  readingSaved,
  onExplain,
  onSave,
  onSaveReading,
  onRemoveReading,
  onOpenSaved,
  onClose,
  onOpenUrl,
  themeLabel,
  allowEmptySave = false,
  saveHint = '直答会写入知识卡，保存后仍可编辑。'
}: DetailDrawerProps) {
  useEffect(() => {
    if (!item) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [item, onClose])

  if (!item) return null
  const busy = ask.phase === 'seeking' || ask.phase === 'streaming'

  return (
    <div
      className="overlay drawer-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside className="discover-drawer" role="dialog" aria-modal="true" aria-label={item.title}>
        <header className="drawer-head">
          <span className="mini-tag">
            {themeLabel ?? `${themeName(item.theme)} · ${item.kind === 'web' ? '全网' : '知乎'}`}
          </span>
          <button className="icon-button" onClick={onClose} aria-label="关闭详情">
            <X size={18} />
          </button>
        </header>

        <h2>{item.title}</h2>
        <div className="drawer-meta">
          <span>{item.author}</span>
          {item.summary && <span>摘要来自接口，完整观点请打开原文</span>}
        </div>
        <p className="drawer-summary">
          {item.summary || '接口没返回摘要，可以用下方按钮打开原文。'}
        </p>

        <div className="drawer-actions">
          <button className="button primary" onClick={onExplain} disabled={busy}>
            <RefreshCw size={15} />
            {ask.phase === 'idle' ? '让看山讲讲' : busy ? '看山正在整理' : '再讲一遍'}
          </button>
          <button className="button" onClick={() => onOpenUrl(item.url)}>
            打开原文
            <ExternalLink size={14} />
          </button>
          {onRemoveReading ? (
            <button className="button" onClick={onRemoveReading}>
              <Bookmark size={14} />
              取消收藏
            </button>
          ) : (
            <button className="button" onClick={onSaveReading} disabled={readingSaved}>
              <Bookmark size={14} />
              {readingSaved ? '已在待读' : '收藏文章'}
            </button>
          )}
        </div>

        {ask.phase !== 'idle' && (
          <div className="drawer-answer">
            <h3>看山的讲解</h3>
            <AnswerBody
              phase={ask.phase}
              answer={ask.answer}
              fail={ask.fail}
              note={ask.note}
              background={ask.background}
              furtherReading={ask.furtherReading}
              onOpen={onOpenUrl}
            />
          </div>
        )}

        <div className="drawer-footer">
          <button
            className="button"
            onClick={saved && onOpenSaved ? onOpenSaved : onSave}
            disabled={busy || (saved ? !onOpenSaved : !allowEmptySave && !ask.answer.trim())}
          >
            <Sparkles size={15} />
            {saved ? (onOpenSaved ? '已生成知识卡 · 查看' : '已存成知识卡') : '学到了，存成知识卡'}
          </button>
          <span className="fine-print">{saveHint}</span>
        </div>
      </aside>
    </div>
  )
}
