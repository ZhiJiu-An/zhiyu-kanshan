/** 单条消息：用户气泡纯文本，助手气泡走 Markdown；失败带重试 */
import type { LlmErrorKind } from '@shared/contracts'
import type { ChatMessage } from '@/db'
import { RefreshCw } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import ReferenceList from './ReferenceList'

const ERROR_TEXT: Record<LlmErrorKind, string> = {
  unconfigured: '还没有配置模型，先去设置里填端点和 Key。',
  auth: 'Key 无效或已过期，去设置里换一个。',
  timeout: '模型响应超时，可以重试一次。',
  error: '网络或额度出了问题，可以重试一次。'
}

function Rich({ text }: { text: string }) {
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
}

interface Props {
  message: ChatMessage
  onRetry: (id: string) => void
}

export default function ChatMessageItem({ message, onRetry }: Props) {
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