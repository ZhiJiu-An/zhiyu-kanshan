/**
 * 今日待办。
 *
 * 列表里的每一行都对应一条真实记录（用户自己添加，或演示模式写入的示例）。
 * 支持勾选、就地改标题、设当天提醒、删除与拖动排序；右下角入口打开管理面板，
 * 集中做增删排序并整理往期未完成。
 */
import type { TodoItem } from '@shared/types'
import { BellOff, BellRing, Check, GripVertical, Leaf, ListTodo, Plus, Settings2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { timestampToClock } from '@/lib/todo'

interface Props {
  items: TodoItem[]
  progress: { done: number; total: number }
  onAdd: (title: string) => void
  onToggle: (id: string) => void
  onEdit: (id: string, title: string) => void
  onRemove: (id: string) => void
  onRemind: (id: string, clock: string | null) => void
  /** 把 movedId 放到 prevId 与 nextId 之间（null 表示首尾） */
  onReorder: (movedId: string, prevId: string | null, nextId: string | null) => void
  onOpenManager: () => void
}

export default function GoalCard({
  items,
  progress,
  onAdd,
  onToggle,
  onEdit,
  onRemove,
  onRemind,
  onReorder,
  onOpenManager
}: Props) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [reminding, setReminding] = useState<string | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onAdd(text)
    setDraft('')
  }

  /** 落点计算：把被拖动项插到目标项之前 */
  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return
    const rest = items.filter((t) => t.id !== dragId)
    const at = rest.findIndex((t) => t.id === targetId)
    if (at < 0) return
    onReorder(dragId, rest[at - 1]?.id ?? null, rest[at].id)
  }

  const dropToEnd = () => {
    if (!dragId) return
    const rest = items.filter((t) => t.id !== dragId)
    if (!rest.length) return
    onReorder(dragId, rest[rest.length - 1].id, null)
  }

  const endDrag = () => {
    setDragId(null)
    setOverId(null)
  }

  return (
    <section className="panel goal-card">
      <div className="panel-heading">
        <h3>今日待办</h3>
        <span className="goal-leaf">
          <Leaf size={18} />
        </span>
      </div>

      {items.length === 0 ? (
        <div className="todo-empty">
          <span className="todo-empty-icon">
            <ListTodo size={18} />
          </span>
          <div>
            <strong>今天还没有待办</strong>
            <p>写下一件想完成的小事，看山陪你一件件划掉。</p>
          </div>
        </div>
      ) : (
        <div className="todo-list">
          {items.map((t) => (
            <div
              key={t.id}
              className={`task-row todo-row ${t.done ? 'is-done' : ''} ${
                overId === t.id && dragId && dragId !== t.id ? 'is-drop' : ''
              } ${dragId === t.id ? 'is-dragging' : ''}`}
              draggable={editing !== t.id}
              onDragStart={(e) => {
                setDragId(t.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/plain', t.id)
              }}
              onDragOver={(e) => {
                if (!dragId || dragId === t.id) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                setOverId(t.id)
              }}
              onDragLeave={() => setOverId((v) => (v === t.id ? null : v))}
              onDrop={(e) => {
                e.preventDefault()
                dropOn(t.id)
                endDrag()
              }}
              onDragEnd={endDrag}
            >
              <span className="todo-grip" aria-hidden="true">
                <GripVertical size={13} />
              </span>
              <button
                type="button"
                className={`task-check ${t.done ? 'checked' : ''}`}
                onClick={() => onToggle(t.id)}
                aria-label={t.done ? '标记未完成' : '标记完成'}
                aria-pressed={t.done}
              >
                {t.done && <Check size={12} />}
              </button>

              {editing === t.id ? (
                <input
                  className="todo-edit"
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
                    if (e.key === 'Escape') setEditing(null)
                  }}
                />
              ) : (
                <span
                  className={`todo-title ${t.done ? 'is-done' : ''}`}
                  title="双击修改"
                  onDoubleClick={() => setEditing(t.id)}
                >
                  {t.title}
                  {t.source === 'demo' && <small className="todo-demo">演示</small>}
                  {t.remindAt && (
                    <small className="todo-remind">
                      <BellRing size={11} />
                      {timestampToClock(t.remindAt)}
                    </small>
                  )}
                </span>
              )}

              {reminding === t.id ? (
                <input
                  className="todo-time"
                  type="time"
                  autoFocus
                  defaultValue={t.remindAt ? timestampToClock(t.remindAt) : ''}
                  onBlur={() => setReminding(null)}
                  onChange={(e) => {
                    onRemind(t.id, e.target.value || null)
                    setReminding(null)
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="todo-icon"
                  onClick={() => (t.remindAt ? onRemind(t.id, null) : setReminding(t.id))}
                  title={t.remindAt ? '取消提醒' : '设置提醒时间'}
                  aria-label={t.remindAt ? '取消提醒' : '设置提醒时间'}
                >
                  {t.remindAt ? <BellOff size={13} /> : <BellRing size={13} />}
                </button>
              )}
              <button
                type="button"
                className="todo-icon todo-danger"
                onClick={() => onRemove(t.id)}
                title="删除"
                aria-label="删除待办"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          {dragId && (
            <div className="todo-drop-end" onDragOver={(e) => e.preventDefault()} onDrop={dropToEnd}>
              拖到这里排到最后
            </div>
          )}
        </div>
      )}

      <form className="todo-add" onSubmit={submit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="再加一件今天想做的事…"
          maxLength={40}
        />
        <button type="submit" aria-label="添加待办" disabled={!draft.trim()}>
          <Plus size={15} />
        </button>
      </form>

      {progress.total > 0 && (
        <div className="goal-progress" aria-hidden="true">
          <i style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
        </div>
      )}

      <div className="goal-bottom">
        <span className="goal-stat">
          <Check size={14} />
          {progress.total ? (
            <>
              今日完成 <b>{progress.done}</b> / {progress.total} 件
            </>
          ) : (
            '今天还没有待办'
          )}
        </span>
        <button type="button" className="todo-manage" onClick={onOpenManager} title="管理待办">
          <Settings2 size={14} />
          管理待办
        </button>
      </div>
    </section>
  )
}
