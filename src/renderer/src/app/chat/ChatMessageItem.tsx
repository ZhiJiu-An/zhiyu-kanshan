/** 单条消息：用户气泡纯文本，助手气泡走 Markdown；失败带重试 */
import type { LlmErrorKind } from '@shared/contracts'
import { RefreshCw } from 'lucide-react'
import { memo } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { ChatMessage } from '@/db'
import ReferenceList from './ReferenceList'

const ERROR_TEXT: Record<LlmErrorKind, string> = {
  unconfigured: '还没有配置模型，先去设置里填端点和 Key。',
  auth: 'Key 无效或已过期，去设置里换一个。',
  timeout: '模型响应超时，可以重试一次。',
  error: '网络或额度出了问题，可以重试一次。'
}

const Rich = memo(function Rich({ text }: { text: string }) {
  return (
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
      {text}
    </ReactMarkdown>
  )
})

interface Props {
  message: ChatMessage
  onRetry: (id: string) => void
  onAcceptMemory: (id: string) => void
  onDismissMemory: (id: string) => void
}

/** 按消息粒度 memo：流式 chunk 只重渲染正在变化的那一条 */
function ChatMessageItem({ message, onRetry, onAcceptMemory, onDismissMemory }: Props) {
  if (message.role === 'user') {
    return (
      <div className="msg msg-user">
        <div className="msg-bubble">{message.content}</div>
      </div>
    )
  }

  return (
    <div className="msg msg-assistant">
      <div className="msg-role">看山</div>
      <div className="msg-bubble">
        {message.content ? (
          <div className="msg-markdown">
            <Rich text={message.content} />
          </div>
        ) : message.status === 'streaming' ? (
          <span className="msg-hint">正在想…</span>
        ) : null}
        {message.status === 'streaming' && message.content && <span className="answering-caret" />}
        <ReferenceList references={message.references} note={message.augmentNote} />
        {message.memoryOffer && message.memoryOffer.accepted === undefined && (
          <div className="msg-memory-offer">
            <span>
              要记住这条吗？{message.memoryOffer.kind === 'preference' ? '偏好' : '事实'}：
              {message.memoryOffer.content}
            </span>
            <button type="button" className="text-button" onClick={() => onAcceptMemory(message.id)}>
              记住这条
            </button>
            <button type="button" className="text-button" onClick={() => onDismissMemory(message.id)}>
              不用
            </button>
          </div>
        )}
        {message.memoryOffer?.accepted === true && <span className="msg-flag">已记住</span>}
        {message.status === 'stopped' && <span className="msg-flag">已停止生成</span>}
        {message.status === 'failed' && (
          <div className="msg-error">
            <span>{ERROR_TEXT[message.error ?? 'error']}</span>
            <button type="button" className="text-button" onClick={() => onRetry(message.id)}>
              <RefreshCw size={13} />
              重试
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

export default memo(ChatMessageItem)
