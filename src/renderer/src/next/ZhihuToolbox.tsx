import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Compass,
  ExternalLink,
  Flame,
  Search,
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './styles/toolbox.css'

type Props = { onClose: () => void; onNavigate: (target: 'discover' | 'library', question?: string) => void }
export default function ZhihuToolbox({ onClose, onNavigate }: Props) {
  const [keyword, setKeyword] = useState('')
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    root.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        onClose()
      }
      if (e.key === 'Tab') {
        const nodes = Array.from(root.current?.querySelectorAll<HTMLElement>('button,a[href],input') || [])
        const first = nodes[0],
          last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last?.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      document.body.style.overflow = old
      previous?.focus()
    }
  }, [onClose])
  const tools = [
    {
      label: '知乎热榜',
      description: '看看此刻大家正在讨论什么',
      url: 'https://www.zhihu.com/hot',
      icon: Flame,
      color: 'warm'
    },
    {
      label: '知乎直答',
      description: '前往知乎的 AI 搜索与问答服务',
      url: 'https://zhida.zhihu.com/',
      icon: Sparkles,
      color: 'violet'
    },
    {
      label: '知乎发现',
      description: '浏览专题与更多值得关注的内容',
      url: 'https://www.zhihu.com/explore',
      icon: Compass,
      color: 'blue'
    },
    {
      label: '知乎收藏入口',
      description: '前往知乎收藏页，查看你保存的内容',
      url: 'https://www.zhihu.com/collections',
      icon: Bookmark,
      color: 'green'
    }
  ]
  return (
    <div
      className="toolbox-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className="toolbox-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="toolbox-title"
        ref={root}
      >
        <header className="toolbox-header">
          <div className="zhihu-mark">知</div>
          <div>
            <h2 id="toolbox-title">知乎工具箱</h2>
          </div>
          <button className="icon-button" aria-label="关闭知乎工具箱" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        <div className="toolbox-body">
          <p className="toolbox-intro">
            熟悉的工具，就在手边。
            <br />
            找内容、看观点，再带着好奇心回来。
          </p>
          <form
            className="toolbox-search"
            action="https://www.zhihu.com/search"
            method="get"
            target="_blank"
            rel="noopener noreferrer"
          >
            <label htmlFor="zhihu-keyword">
              去知乎找一个答案 <span className="toolbox-badge">外部跳转</span>
            </label>
            <input type="hidden" name="type" value="content" />
            <div>
              <Search size={17} />
              <input
                id="zhihu-keyword"
                name="q"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="输入问题、文章或作者"
                required
                maxLength={300}
              />
              <button
                className="button primary"
                disabled={!keyword.trim()}
                type="submit"
                aria-label="在知乎搜索"
              >
                搜索 <ExternalLink size={13} />
              </button>
            </div>
            <small>在新标签页打开知乎，不离开当前工作台。</small>
          </form>
          <div className="toolbox-section-title">
            <h3>知乎快捷入口</h3>
            <span>外部网页 · 需要联网</span>
          </div>
          <div className="toolbox-tools">
            {tools.map((t) => (
              <a
                key={t.label}
                href={t.url}
                target="_blank"
                rel="noopener noreferrer"
                className="toolbox-tool"
              >
                <span className={`toolbox-icon ${t.color}`}>
                  <t.icon size={21} />
                </span>
                <span className="toolbox-tool-copy">
                  <strong>{t.label}</strong>
                  <small>{t.description}</small>
                  <span className="toolbox-badge">
                    外部跳转{t.label === '知乎收藏入口' ? ' · 可能需登录' : ''}
                  </span>
                </span>
                <ExternalLink size={15} />
              </a>
            ))}
          </div>
          <div className="toolbox-section-title">
            <h3>回到看山，继续探索</h3>
            <span>站内入口</span>
          </div>
          <div className="toolbox-local">
            <button onClick={() => onNavigate('discover', keyword.trim())}>
              <span className="toolbox-icon violet">
                <Sparkles size={19} />
              </span>
              <span>
                <strong>问问看山</strong>
                <small>打开现有问答页 · 预置演示</small>
              </span>
              <ArrowRight size={16} />
            </button>
            <button onClick={() => onNavigate('library')}>
              <span className="toolbox-icon blue">
                <BookOpen size={19} />
              </span>
              <span>
                <strong>我的知识</strong>
                <small>查看本地保存的知识卡与文章</small>
              </span>
              <ArrowRight size={16} />
            </button>
          </div>
          <div className="toolbox-notice">
            <ShieldCheck size={18} />
            <p>
              这里只提供快捷入口，不读取知乎登录信息，也不连接或同步历史收藏。知乎账户操作在知乎页面完成。
            </p>
          </div>
        </div>
        <footer className="toolbox-footer">让工具更顺手，让探索更轻松。</footer>
      </section>
    </div>
  )
}
