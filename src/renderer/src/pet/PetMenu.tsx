import type { PetReminders } from '@shared/petConfig'
import { SIDE_PAD } from '@shared/petLayout'
import { MenuRow } from './PetBubbleParts'

export interface PetMenuActions {
  chat: () => void
  discover: () => void
  search: () => void
  feed: () => void
  toggleReduced: () => void
  setReminders: (value: PetReminders) => void
  showMain: () => void
  settings: () => void
  quiet: () => void
  hide: () => void
  quit: () => void
}

interface Props {
  side: 'left' | 'right'
  feedEnabled: boolean
  reduced: boolean
  reminders: PetReminders
  actions: PetMenuActions
}

/**
 * 右键交互菜单。只负责渲染与开关状态，具体动作全部由 PetApp 注入，
 * 这样窗口尺寸、拖拽、配置写入等逻辑仍集中在 PetApp 里。
 */
export function PetMenu({ side, feedEnabled, reduced, reminders, actions }: Props) {
  return (
    <div
      className="pet-menu"
      role="menu"
      aria-label="看山菜单"
      data-nodrag="1"
      style={side === 'right' ? { right: SIDE_PAD } : { left: SIDE_PAD }}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <MenuRow onClick={actions.chat}>闲聊</MenuRow>
      <MenuRow onClick={actions.discover}>发现</MenuRow>
      <MenuRow onClick={actions.search}>搜索…</MenuRow>
      {feedEnabled && <MenuRow onClick={actions.feed}>喂食</MenuRow>}
      <div className="pet-menu-sep" />
      <MenuRow onClick={actions.toggleReduced}>
        减少动效
        <span className={`pet-menu-switch${reduced ? ' on' : ''}`} />
      </MenuRow>
      <div className="pet-menu-row pet-menu-static">
        <span className="grow">提醒频率</span>
        <span className="pet-menu-seg">
          {(
            [
              ['high', '高'],
              ['low', '低'],
              ['off', '关']
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={reminders === value ? 'on' : ''}
              onClick={(e) => {
                e.stopPropagation()
                actions.setReminders(value)
              }}
            >
              {label}
            </button>
          ))}
        </span>
      </div>
      <div className="pet-menu-sep" />
      <MenuRow onClick={actions.showMain}>打开看山</MenuRow>
      <MenuRow onClick={actions.settings}>桌宠设置</MenuRow>
      <div className="pet-menu-sep" />
      <MenuRow onClick={actions.quiet}>安静 30 分钟</MenuRow>
      <MenuRow onClick={actions.hide}>先躲起来</MenuRow>
      <MenuRow danger onClick={actions.quit}>
        退出
      </MenuRow>
    </div>
  )
}
