/**
 * 桌宠内聊天：固定会话「和看山闲聊」，复用聊天 store 的发送、流式、停止与重试。
 * 桌宠窗口不加载主窗口样式，这里全部用内联样式，保持与气泡一致的观感。
 */
import { RotateCcw, Send, Square, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ChatMessage } from '@/db'
import { useChat } from '@/stores/chat'

interface Props {
  onClose: () => void
}

interface BackendConfig {
  demoMode?: boolean
  hasLlmKey?: boolean
  llm?: { provider?: string; baseUrl?: string; model?: string }
}

const ERROR_TEXT: Record<NonNullable<ChatMessage['error']>, string> = {
  unconfigured: '还没有配置模型，先去设置里填端点和 Key。',
  auth: 'Key 无效或已过期，去设置里换一个。',
  timeout: '模型响应超时，可以重试一次。',
  error: '网络或额度出了问题，可以重试一次。'
}

// 与主窗口一致的蓝白配色：主色 #4269dc、正文 #3d4a68、弱化文字 #8a96a8
const TEXT = '#3d4a68'
const MUTED = '#8a96a8'
const ACCENT = '#4269dc'
const BORDER = 'rgba(66, 105, 220, 0.16)'

const panel: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  height: '100%',
  minHeight: 0,
  color: TEXT
}

const header: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '2px 2px 8px',
  borderBottom: `1px solid ${BORDER}`
}

const title: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  fontSize: 13,
  fontWeight: 600,
  letterSpacing: 0.2,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis'
}

const iconButton: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 26,
  height: 26,
  padding: 0,
  border: 'none',
  borderRadius: 8,
  background: 'transparent',
  color: MUTED,
  cursor: 'pointer'
}

const scroller: React.CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: '10px 2px',
  scrollbarWidth: 'thin'
}

const emptyState: React.CSSProperties = {
  margin: 'auto',
  maxWidth: 230,
  textAlign: 'center',
  fontSize: 12,
  lineHeight: 1.6,
  color: MUTED
}

const userRow: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end'
}

const userBubble: React.CSSProperties = {
  maxWidth: '86%',
  padding: '7px 10px',
  borderRadius: '12px 12px 4px 12px',
  background: ACCENT,
  color: '#fff',
  fontSize: 12.5,
  lineHeight: 1.6,
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word'
}

const assistantRow: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 12.5,
  lineHeight: 1.65,
  wordBreak: 'break-word'
}

const markdown: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4
}

const doneNote: React.CSSProperties = {
  fontSize: 11,
  color: MUTED
}

const failedBox: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 11.5,
  color: '#b3462f'
}

const retryButton: React.CSSProperties = {
  padding: '2px 8px',
  border: `1px solid ${BORDER}`,
  borderRadius: 6,
  background: 'transparent',
  color: TEXT,
  fontSize: 11,
  cursor: 'pointer'
}

const notice: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '7px 9px',
  borderRadius: 8,
  background: 'rgba(66, 105, 220, 0.08)',
  fontSize: 11.5,
  color: '#55607a'
}

const noticeAction: React.CSSProperties = {
  marginLeft: 'auto',
  padding: '2px 8px',
  border: 'none',
  borderRadius: 6,
  background: ACCENT,
  color: '#fff',
  fontSize: 11,
  cursor: 'pointer'
}

const composer: React.CSSProperties = {
  display: 'flex',
  alignItems: 'flex-end',
  gap: 6,
  paddingTop: 8,
  borderTop: `1px solid ${BORDER}`
}

const textarea: React.CSSProperties = {
  flex: 1,
  minWidth: 0,
  height: 38,
  maxHeight: 96,
  padding: '9px 10px',
  border: `1px solid ${BORDER}`,
  borderRadius: 10,
  outline: 'none',
  resize: 'none',
  background: '#f6f8fd',
  color: TEXT,
  fontSize: 12.5,
  lineHeight: 1.5,
  fontFamily: 'inherit'
}

const sendButton: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 34,
  height: 34,
  padding: 0,
  border: 'none',
  borderRadius: 10,
  background: ACCENT,
  color: '#fff',
  cursor: 'pointer'
}

const sendDisabled: React.CSSProperties = {
  ...sendButton,
  opacity: 0.45,
  cursor: 'not-allowed'
}

const hint: React.CSSProperties = {
  margin: '6px 2px 0',
  fontSize: 10.5,
  color: MUTED
}

export default function PetChatPanel({ onClose }: Props) {
  const messages = useChat((s) => s.messages)
  const streaming = useChat((s) => s.streaming)
  const [input, setInput] = useState('')
  const [ready, setReady] = useState(false)
  const [checked, setChecked] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  // 打开即接回固定会话，并把桌宠窗口置前以接收键盘
  useEffect(() => {
    void (async () => {
      await useChat.getState().openPetChat()
      void window.api.petFocus()
      inputRef.current?.focus()
    })()
  }, [])

  // 和主窗口同一套就绪判断：演示模式或端点和 Key 齐全才允许发送
  useEffect(() => {
    void (async () => {
      try {
        const cfg = (await window.api.getConfig()) as BackendConfig
        const llm = cfg.llm ?? {}
        const ok =
          Boolean(cfg.demoMode) ||
          (Boolean(llm.baseUrl) && Boolean(llm.model) && (llm.provider === 'ollama' || Boolean(cfg.hasLlmKey)))
        setReady(ok)
      } catch {
        setReady(false)
      } finally {
        setChecked(true)
      }
    })()
  }, [])

  // 主窗口在同一个桌宠会话里续聊后，重新可见或收到脏通知时重读
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void useChat.getState().refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    const off = window.api.onStoreDirty(() => {
      void useChat.getState().refresh()
    })
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      off()
    }
  }, [])

  // 新消息进来时贴底
  // biome-ignore lint/correctness/useExhaustiveDependencies: 消息变化即滚动
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])

  const submit = async () => {
    const text = input.trim()
    if (!text || streaming || !ready) return
    setInput('')
    await useChat.getState().sendMessage(text)
    void window.api.chatDirty()
    inputRef.current?.focus()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    void submit()
  }

  const stop = () => {
    void useChat.getState().stopGenerating().then(() => window.api.chatDirty())
  }

  const retry = (id: string) => {
    void useChat.getState().retry(id).then(() => window.api.chatDirty())
  }

  const restart = () => {
    void useChat.getState().restartPetChat().then(() => {
      void window.api.chatDirty()
      inputRef.current?.focus()
    })
  }

  return (
    <div style={panel} data-pet-chat="1">
      <div style={header}>
        <span style={title}>和看山闲聊</span>
        <button type="button" style={iconButton} onClick={restart} title="重新开始" aria-label="重新开始">
          <RotateCcw size={14} />
        </button>
        <button type="button" style={iconButton} onClick={onClose} title="收起聊天" aria-label="收起聊天">
          <X size={15} />
        </button>
      </div>

      <div ref={scrollRef} style={scroller}>
        {messages.length === 0 ? (
          <p style={emptyState}>在桌面上就能聊。想到什么直接说，不用打开主窗口。</p>
        ) : (
          messages.map((m) => <MessageRow key={m.id} message={m} onRetry={retry} />)
        )}
      </div>

      {checked && !ready && (
        <div style={notice}>
          还没配置模型，先到设置里填好端点和 Key。
          <button type="button" style={noticeAction} onClick={() => window.api.petSettings()}>
            去设置
          </button>
        </div>
      )}

      <div style={composer}>
        <textarea
          ref={inputRef}
          className="pet-input"
          style={textarea}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={ready ? '说点什么…' : '配置模型后就能聊'}
          rows={1}
          aria-label="桌宠聊天输入"
          disabled={!ready}
        />
        {streaming ? (
          <button type="button" style={sendButton} onClick={stop} title="停止" aria-label="停止">
            <Square size={14} />
          </button>
        ) : (
          <button
            type="button"
            style={!ready || !input.trim() ? sendDisabled : sendButton}
            onClick={() => void submit()}
            disabled={!ready || !input.trim()}
            title="发送"
            aria-label="发送"
          >
            <Send size={15} />
          </button>
        )}
      </div>
      <p style={hint}>{ready ? 'Enter 发送 · Shift+Enter 换行' : '未配置模型时不会发起请求'}</p>
    </div>
  )
}

function MessageRow({ message, onRetry }: { message: ChatMessage; onRetry: (id: string) => void }) {
  if (message.role === 'user') {
    return (
      <div style={userRow}>
        <div style={userBubble}>{message.content}</div>
      </div>
    )
  }

  const pending = message.status === 'pending' || message.status === 'streaming'
  return (
    <div style={assistantRow}>
      {message.content ? (
        <div style={markdown}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            skipHtml
            components={{
              a: ({ href, children }) => (
                <a
                  href={href}
                  onClick={(e) => {
                    e.preventDefault()
                    if (href) void window.api.openExternal(href)
                  }}
                >
                  {children}
                </a>
              )
            }}
          >
            {message.content}
          </ReactMarkdown>
        </div>
      ) : (
        <span style={doneNote}>{pending ? '正在想…' : '没有内容'}</span>
      )}
      {message.status === 'stopped' && <span style={doneNote}>已停止</span>}
      {message.status === 'failed' && (
        <div style={failedBox}>
          <span>{ERROR_TEXT[message.error ?? 'error']}</span>
          <button type="button" style={retryButton} onClick={() => onRetry(message.id)}>
            重试
          </button>
        </div>
      )}
    </div>
  )
}
