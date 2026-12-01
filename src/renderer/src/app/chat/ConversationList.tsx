/** 会话列表：新建、切换、行内重命名与删除（删除的二次确认在页面层做） */
import type { Conversation } from '@/db'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

interface Props {
  conversations: Conversation[]
  currentId: string | null
  onSelect: (id: string) => void
  onCreate: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
}

export default function ConversationList({
  conversations,
  currentId,
  onSelect,
  onCreate,
  onRename,
  onDelete
}: Props) {
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const startEdit = (c: Conversation) => {
    setEditing(c.id)
    setDraft(c.title)
  }
  const commit = () => {
    if (!editing) return
    onRename(editing, draft)
    setEditing(null)
  }

  return (
    <>
      <div className="chat-side-head">
        <strong>对话</strong>
        <button type="button" className="icon-button" onClick={onCreate} title="新建对话" aria-label="新建对话">
          <Plus size={18} />
        </button>
      </div>
      <div className="chat-list">
        {conversations.length === 0 && <p className="chat-list-empty">还没有对话，点右上角 + 开始。</p>}
        {conversations.map((c) => (
          <div key={c.id} className={`chat-item ${c.id === currentId ? 'active' : ''}`}>
            {editing === c.id ? (
              <input
                className="chat-rename"
                // biome-ignore lint/a11y/noAutofocus: 点重命名即进入编辑，焦点跟手更直接
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commit()
                  else if (e.key === 'Escape') setEditing(null)
                }}
                onBlur={commit}
                aria-label="会话标题"
              />
            ) : (
              <button type="button" className="chat-item-name" onClick={() => onSelect(c.id)} title={c.title}>
                {c.title}
              </button>
            )}
            {editing === c.id ? (
              <button type="button" className="chat-item-tool" onClick={commit} title="保存">
                <Check size={15} />
              </button>
            ) : (
              <button type="button" className="chat-item-tool" onClick={() => startEdit(c)} title="重命名">
                <Pencil size={14} />
              </button>
            )}
            <button
              type="button"
              className="chat-item-tool danger"
              onClick={() => onDelete(c.id)}
              title="删除对话"
              aria-label={`删除对话 ${c.title}`}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}