/**
 * 待办管理面板：一个完整的待办清单。
 *
 * 顶部是当日进度与快速添加，中间按「未完成 / 已完成 / 往期」分组，
 * 每行可就地勾选、双击改标题、调整顺序、删除；往期条目可挪回今天。
 * 入口在今日待办卡片右下角，面板里的改动直接写回同一份数据。
 */
import type { TodoItem } from '@shared/types'
import { ArrowDown, ArrowRight, ArrowUp, Check, ChevronDown, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { timestampToClock } from '@/lib/todo'

interface Props {
  today: TodoItem[]
  history: TodoItem[]
  onAdd: (title: string) => void
  onToggle: (id: string) => void
  onEdit: (id: string, title: string) => void
  onRemove: (id: string) => void
  onReorder: (movedId: string, prevId: string | null, nextId: string | null) => void
  onMoveToToday: (id: string) => void
  onClose: () => void
}

export default function TodoManagerModal({
  today,
  history,
  onAdd,
  onToggle,
  onEdit,
  onRemove,
  onReorder,
  onMoveToToday,
  onClose
}: Props) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [doneOpen, setDoneOpen] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const open = today.filter((t) => !t.done)
  const done = today.filter((t) => t.done)
  const percent = today.length ? Math.round((done.length / today.length) * 100) : 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onAdd(text)
    setDraft('')
  }

  /** 上移 / 下移只对未完成项开放：已完成项固定排在后面 */
  const move = (item: TodoItem, dir: -1 | 1) => {
    const i = today.findIndex((t) => t.id === item.id)
    if (i < 0) return
    if (dir === -1) {
      const prev = today[i - 1]
      if (!prev) return
      onReorder(item.id, today[i - 2]?.id ?? null, prev.id)
      return
    }
    const next = today[i + 1]
    if (!next) return
    onReorder(item.id, next.id, today[i + 2]?.id ?? null)
  }

  const row = (t: TodoItem, i: number, kind: 'open' | 'done') => (
    <div className={`sheet-row ${kind === 'done' ? 'is-done' : ''}`} key={t.id}>
      <button
        type="button"
        className={`sheet-check ${t.done ? 'checked' : ''}`}
        onClick={() => onToggle(t.id)}
        aria-label={t.done ? '标记未完成' : '标记完成'}
        aria-pressed={t.done}
      >
        {t.done && <Check size={12} />}
      </button>

      <div className="sheet-copy">
        {editing === t.id ? (
          <input
            className="sheet-edit"
            autoFocus
            defaultValue={t.title}
            maxLength={40}
            onBlur={(e) => {
              const v = e.target.value.trim()
              if (v && v !== t.title) onEdit(t.id, v)
              setEditing(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const v = e.currentTarget.value.trim()
                if (v && v !== t.title) onEdit(t.id, v)
                setEditing(null)
              }
              if (e.key === 'Escape') {
                // 只退出编辑，不冒泡到弹窗的 Esc 关闭
                e.stopPropagation()
                setEditing(null)
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="sheet-name"
            title="双击修改标题"
            onDoubleClick={() => setEditing(t.id)}
          >
            {t.title}
          </button>
        )}
        <span className="sheet-meta">
          {t.remindAt && <span className="sheet-tag">提醒 {timestampToClock(t.remindAt)}</span>}
          {t.source === 'demo' && <span className="sheet-tag demo">演示</span>}
          {t.done && t.doneAt && <span className="sheet-tag">完成于 {timestampToClock(t.doneAt)}</span>}
        </span>
      </div>

      <div className="sheet-tools">
        {kind === 'open' && (
          <>
            <button
              type="button"
              className="sheet-tool"
              onClick={() => move(t, -1)}
              disabled={i === 0}
              aria-label="上移"
              title="上移"
            >
              <ArrowUp size={13} />
            </button>
            <button
              type="button"
              className="sheet-tool"
              onClick={() => move(t, 1)}
              disabled={i === today.length - 1}
              aria-label="下移"
              title="下移"
            >
              <ArrowDown size={13} />
            </button>
          </>
        )}
        <button
          type="button"
          className="sheet-tool danger"
          onClick={() => onRemove(t.id)}
          aria-label="删除待办"
          title="删除"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </div>
  )

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal todo-sheet" role="dialog" aria-modal="true" aria-label="管理待办">
        <header className="sheet-head">
          <div>
            <span className="overline">今日待办</span>
            <h2>把今天的事，安排明白</h2>
            <p className="sheet-summary">
              {today.length
                ? `共 ${today.length} 件，已完成 ${done.length} 件`
                : '还没有待办，从下面添加第一件'}
            </p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </header>

        <div className="sheet-progress">
          <i style={{ width: `${percent}%` }} />
        </div>

        <div className="sheet-body">
          <form className="sheet-composer" onSubmit={submit}>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="添加一件事，回车即可保存…"
              maxLength={40}
            />
            <button type="submit" className="button primary" disabled={!draft.trim()}>
              <Plus size={15} />
              添加
            </button>
          </form>

          <div className="sheet-section">
            <div className="sheet-title">
              <span>未完成</span>
              <em>{open.length}</em>
            </div>
            {open.length ? (
              open.map((t) => row(t, today.indexOf(t), 'open'))
            ) : (
              <p className="sheet-empty">
                {today.length ? '今天的事都做完了，去喝杯水。' : '写下一件今天想完成的小事。'}
              </p>
            )}
          </div>

          {done.length > 0 && (
            <div className="sheet-section">
              <button
                type="button"
                className="sheet-title as-button"
                onClick={() => setDoneOpen((v) => !v)}
                aria-expanded={doneOpen}
              >
                <span>已完成</span>
                <em>{done.length}</em>
                <ChevronDown size={14} className={doneOpen ? 'flip' : ''} />
              </button>
              {doneOpen && done.map((t) => row(t, today.indexOf(t), 'done'))}
            </div>
          )}

          <div className="sheet-section">
            <div className="sheet-title">
              <span>往期未完成</span>
              <em>{history.length}</em>
              {history.length > 1 && (
                <button
                  type="button"
                  className="sheet-link"
                  onClick={() => {
                    for (const t of history) onMoveToToday(t.id)
                  }}
                >
                  全部挪到今天
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="sheet-empty">没有遗留的待办，今天很干净。</p>
            ) : (
              history.map((t) => (
                <div className="sheet-row" key={t.id}>
                  <span className="sheet-day">{t.day.slice(5)}</span>
                  <div className="sheet-copy">
                    <span className="sheet-name static">{t.title}</span>
                  </div>
                  <div className="sheet-tools">
                    <button type="button" className="sheet-move" onClick={() => onMoveToToday(t.id)}>
                      挪到今天
                      <ArrowRight size={13} />
                    </button>
                    <button
                      type="button"
                      className="sheet-tool danger"
                      onClick={() => onRemove(t.id)}
                      aria-label="删除待办"
                      title="删除"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <footer className="sheet-foot">
          <span>双击标题可以直接改；卡片里的顺序也能拖动调整。</span>
          <button type="button" className="button" onClick={onClose}>
            完成
          </button>
        </footer>
      </section>
    </div>
  )
}
