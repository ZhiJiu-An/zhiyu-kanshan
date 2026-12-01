import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  /** 出错时显示的区域名称，方便用户反馈 */
  scope: string
  children: ReactNode
}

interface State {
  error: Error | null
}

/**
 * 渲染层错误边界：单个组件崩溃时保留窗口，展示可复制的错误信息，
 * 并把堆栈通过 window.api.reportError 转交主进程日志。
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const stack = `${error.stack ?? error.message}\n${info.componentStack ?? ''}`
    try {
      void window.api.reportError?.({ scope: this.props.scope, message: error.message, stack })
    } catch {
      /* 上报失败不影响展示 */
    }
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div
        style={{
          padding: '24px 22px',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif',
          color: '#3d4a68',
          background: '#fff',
          height: '100%',
          boxSizing: 'border-box',
          overflow: 'auto'
        }}
      >
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>这部分出了点问题</h2>
        <p style={{ margin: '0 0 12px', fontSize: 13, color: '#7a86a0' }}>
          {this.props.scope} 渲染失败，其他功能不受影响。可以重试，或重启应用；错误详情已写入日志。
        </p>
        <pre
          style={{
            margin: '0 0 14px',
            padding: '10px 12px',
            borderRadius: 10,
            background: '#f6f8fd',
            border: '1px solid rgba(66,105,220,.16)',
            fontSize: 11.5,
            lineHeight: 1.6,
            color: '#55607a',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            maxHeight: 260,
            overflow: 'auto'
          }}
        >
          {error.message}
        </pre>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            style={{
              padding: '7px 14px',
              borderRadius: 9,
              border: 0,
              background: '#4269dc',
              color: '#fff',
              fontSize: 13,
              cursor: 'pointer'
            }}
          >
            重试
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '7px 14px',
              borderRadius: 9,
              border: '1px solid rgba(66,105,220,.24)',
              background: '#fff',
              color: '#4269dc',
              fontSize: 13,
              cursor: 'pointer'
            }}
          >
            重新加载
          </button>
        </div>
      </div>
    )
  }
}
