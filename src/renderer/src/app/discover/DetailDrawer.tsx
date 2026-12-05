import { Bookmark, ExternalLink, RefreshCw, Sparkles, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { DiscoverThemeId } from '../bridge'
import { themeName } from '../bridge'
import { AnswerBody } from './AnswerPanel'
import type { AskState } from './useAsk'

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

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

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
  const panelRef = useRef<HTMLElement | null>(null)
  // 用 ref 持有最新的关闭回调：避免父级每次渲染都让焦点陷阱重新执行
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const open = !!item

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const focusables = () =>
      Array.from(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.offsetParent !== null || el === document.activeElement
      )

    focusables()[0]?.focus()

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel) return
      const list = focusables()
      if (!list.length) return
      const first = list[0]
      const last = list[list.length - 1]
      const active = document.activeElement
      if (e.shiftKey) {
        if (active === first || !panel.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (active === last || !panel.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (previous && document.contains(previous)) previous.focus()
    }
  }, [open])

  if (!item) return null
  const busy = ask.phase === 'seeking' || ask.phase === 'streaming'
  // 直答完成（或已存过 / 允许空存）才出现保存按钮，避免用户点到一个没反应的按钮
  const canSave = saved || allowEmptySave || (ask.phase === 'done' && !!ask.answer.trim())

  return (
    <div
      className="overlay drawer-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside
        ref={panelRef}
        className="discover-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={item.title}
        tabIndex={-1}
      >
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
        <p className="drawer-summary">{item.summary || '接口没返回摘要，可以用下方按钮打开原文。'}</p>

        <div className="drawer-actions">
          <button className="button primary" onClick={onExplain} disabled={busy}>
            <RefreshCw size={15} />
            {ask.phase === 'idle' ? '让看山讲讲' : busy ? '看山正在整理' : '换个回答'}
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
          {canSave ? (
            <>
              <button
                className="button"
                onClick={saved && onOpenSaved ? onOpenSaved : onSave}
                disabled={busy || (saved ? !onOpenSaved : false)}
              >
                <Sparkles size={15} />
                {saved ? (onOpenSaved ? '已生成知识卡 · 查看' : '已存成知识卡') : '学到了，存成知识卡'}
              </button>
              <span className="fine-print">{saveHint}</span>
            </>
          ) : (
            <span className="fine-print">先点「让看山讲讲」，等回答出来后再存成知识卡。</span>
          )}
        </div>
      </aside>
    </div>
  )
}
