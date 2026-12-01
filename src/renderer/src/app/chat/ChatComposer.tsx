/** 输入区：Enter 发送、Shift+Enter 换行；生成中换成「停止」 */
import { Send, Square } from 'lucide-react'
import type { KeyboardEvent } from 'react'

interface Props {
  value: string
  onChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  streaming: boolean
  /** 未配置模型时允许输入但不允许提交 */
  canSend: boolean
  hint: string
}

export default function ChatComposer({
  value,
  onChange,
  onSend,
  onStop,
  streaming,
  canSend,
  hint
}: Props) {
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    if (canSend && !streaming) onSend()
  }

  return (
    <div className="chat-composer">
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
          <button type="button" className="button primary chat-send" onClick={onSend} disabled={!canSend || !value.trim()}>
            <Send size={15} />
            发送
          </button>
        )}
      </div>
      <p className="chat-hint">{hint}</p>
    </div>
  )
}