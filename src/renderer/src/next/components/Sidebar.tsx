/** 左侧导航栏：品牌区、五个一级页面、快捷工具、设置入口与当前用户 */
import { Compass, Leaf, PawPrint, Settings } from 'lucide-react'
import { nav, type Page } from '../workspaceStore'

interface Props {
  page: Page
  mobile: boolean
  cardCount: number
  userName: string
  petVisible: boolean
  toolbox: boolean
  showFloat: boolean
  onGo: (p: Page) => void
  onOpenToolbox: () => void
  onTogglePet: () => void
  onToggleFloat: () => void
}

export default function Sidebar({
  page,
  mobile,
  cardCount,
  userName,
  petVisible,
  toolbox,
  showFloat,
  onGo,
  onOpenToolbox,
  onTogglePet,
  onToggleFloat
}: Props) {
  return (
    <aside className={`sidebar ${mobile ? 'open' : ''}`}>
      <a
        className="brand"
        href="#"
        onClick={(e) => {
          e.preventDefault()
          onGo('home')
        }}
      >
        <span className="brand-mark">
          <img src="./pets/5.webp" alt="" />
        </span>
        <span>
          看山<span className="brand-separator">·</span>知隅<small>让好奇心，有个伴</small>
        </span>
      </a>
      <div className="sidebar-label">我的空间</div>
      <nav>
        {nav.map((n) => (
          <button key={n.id} className={page === n.id ? 'selected' : ''} onClick={() => onGo(n.id)}>
            <n.icon size={19} />
            {n.label}
            {n.id === 'library' && <span className="nav-count">{cardCount}</span>}
          </button>
        ))}
      </nav>
      <div className="sidebar-label tools-label">快捷工具</div>
      <button
        className={`side-tool ${toolbox ? 'selected' : ''}`}
        onClick={onOpenToolbox}
        aria-haspopup="dialog"
      >
        <Compass size={18} />
        知乎工具箱<span className="tiny-badge">快捷</span>
      </button>
      <button className="side-tool" onClick={onTogglePet}>
        <PawPrint size={18} />
        {petVisible ? '收起看山' : '唤出看山'}
        <span className="tiny-badge">桌面</span>
      </button>
      <button className="side-tool" onClick={onToggleFloat}>
        <PawPrint size={18} />
        {showFloat ? '收起页面浮宠' : '页面浮宠'}
        <span className="tiny-badge">演示</span>
      </button>
      <div className="sidebar-bottom">
        <div className="sidebar-note">
          <span>一点点好奇，一天天成长。</span>
          <p>
            你读过的世界，
            <br />
            会成为它的性格。
          </p>
          <Leaf size={31} />
        </div>
        <button
          className={`side-tool ${page === 'settings' ? 'selected' : ''}`}
          onClick={() => onGo('settings')}
        >
          <Settings size={18} />
          偏好与设置
        </button>
        <div className="profile">
          <div className="avatar">{(userName.trim() || '好').slice(0, 1)}</div>
          <div>
            <strong>{userName.trim() || '好奇的探索者'}</strong>
            <small>本地体验空间</small>
          </div>
          <span className="online-dot" />
        </div>
      </div>
    </aside>
  )
}
