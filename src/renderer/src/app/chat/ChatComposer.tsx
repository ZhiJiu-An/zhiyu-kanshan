/** 输入区：引用卡、全网搜索开关；Enter 发送、Shift+Enter 换行；生成中换成「停止」 */
import type { KnowledgeCard } from '@shared/types'
import { BookOpen, Globe, Library, Send, Square, X } from 'lucide-react'
import type { KeyboardEvent } from 'react'

interface Props {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  streaming: boolean
  /** 正在等全网搜索：开关暂时不可用，但仍可继续输入 */
  searching: boolean
  /** 未配置模型时允许输入但不允许提交 */
  canSend: boolean
  hint: string
  /** 当前会话已引用的卡，按选择顺序 */
  cards: KnowledgeCard[]
  onRemoveCard: (id: string) => void
  pickerOpen: boolean
  onTogglePicker: () => void
  webSearch: boolean
  onToggleWebSearch: (on: boolean) => void
}

export default function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  searching,
  canSend,
  hint,
  cards,
  onRemoveCard,
  pickerOpen,
  onTogglePicker,
  webSearch,
  onToggleWebSearch
}: Props) {
  const locked = streaming || searching

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (canSend && !locked) onSend()
  }

  return (
    <div className="chat-composer">
      <div className="chat-tools">
        <button
          type="button"
          className={`chat-tool ${pickerOpen ? 'on' : ''}`}
          onClick={onTogglePicker}
          disabled={locked}
          aria-expanded={pickerOpen}
        >
          <Library size={14} />
          引用知识卡
        </button>
        <label className={`chat-tool ${webSearch ? 'on' : ''}`} title="仅对本次提问生效，关闭后不再联网">
          <input
            className="chat-tool-check"
            type="checkbox"
            checked={webSearch}
            disabled={locked}
            onChange={(e) => onToggleWebSearch(e.target.checked)}
          />
          <Globe size={14} />
          全网搜索
        </label>
      </div>

      {cards.length > 0 && (
        <div className="chat-chips">
          {cards.map((c) => (
            <span className="chat-chip" key={c.id}>
              <BookOpen size={12} />
              <span className="chat-chip-title">{c.title}</span>
              <button
                type="button"
                className="chat-chip-x"
                onClick={() => onRemoveCard(c.id)}
                disabled={locked}
                aria-label={`移除引用 ${c.title}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="chat-input">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="问点什么，或者把知识卡的内容贴进来…"
          rows={1}
          aria-label="聊天输入"
        />
        {streaming ? (
          <button type="button" className="button primary chat-send" onClick={onStop}>
            <Square size={14} />
            停止
          </button>
        ) : (
          <button
            type="button"
            className="button primary chat-send"
            onClick={onSend}
            disabled={!canSend || !value.trim() || searching}
          >
            <Send size={15} />
            发送
          </button>
        )}
      </div>
      <p className="chat-hint">{hint}</p>
    </div>
  )
}
