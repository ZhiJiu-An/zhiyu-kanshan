/** 顶栏：移动端菜单、面包屑、全局搜索、提醒入口与「添加内容」 */
import { Bell, ChevronRight, PanelLeft, Plus, Search } from 'lucide-react'
import { IS_WEB_PREVIEW } from '@/lib/preview'
import { nav, type Page } from '../workspaceStore'

interface Props {
  page: Page
  query: string
  onQuery: (v: string) => void
  onToggleMobile: () => void
  onSubmitSearch: () => void
  onSettings: () => void
  onAdd: () => void
}

export default function Topbar({
  page,
  query,
  onQuery,
  onToggleMobile,
  onSubmitSearch,
  onSettings,
  onAdd
}: Props) {
  return (
    <header className="topbar">
      <button className="icon-button mobile-menu" onClick={onToggleMobile} aria-label="导航菜单">
        <PanelLeft />
      </button>
      <div className="breadcrumb">
        我的空间 <ChevronRight size={14} />
        <span>{nav.find((n) => n.id === page)?.label || '偏好与设置'}</span>
      </div>
      {IS_WEB_PREVIEW && (
        <span
          className="pill"
          title="浏览器预览：示例数据，与桌面端的本地数据互相独立"
          style={{ borderColor: '#c9d8ff', background: '#eef3ff', color: '#4269dc' }}
        >
          预览数据
        </span>
      )}
      <form
        className="global-search"
        onSubmit={(e) => {
          e.preventDefault()
          onSubmitSearch()
        }}
      >
        <Search size={17} />
        <input value={query} onChange={(e) => onQuery(e.target.value)} placeholder="搜索文章、问题或知识…" />
        <kbd>↵</kbd>
      </form>
      <button className="icon-button" title="提醒设置" onClick={onSettings}>
        <Bell size={19} />
      </button>
      <button className="button add-button" onClick={onAdd}>
        <Plus size={16} />
        添加内容
      </button>
    </header>
  )
}
