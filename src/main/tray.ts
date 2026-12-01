import { Tray, Menu, nativeImage, app } from 'electron'
import {
  createMainWindow,
  createPetWindow,
  getPetWindow,
  markQuitting,
  broadcastPetConfig
} from './windows'
import { loadConfig, saveConfig } from './config'

let tray: Tray | null = null

function buildMenu(): Menu {
  const pet = loadConfig().pet
  /** 勾选状态永远从配置读，点击写回配置后重建菜单 */
  const toggle = (key: 'quiet' | 'muted') => {
    saveConfig({ pet: { [key]: !pet[key] } })
    broadcastPetConfig()
    rebuildTrayMenu()
  }

  return Menu.buildFromTemplate([
    { label: '打开看山', click: () => createMainWindow() },
    {
      label: '唤出桌宠',
      click: () => {
        const w = getPetWindow() ?? createPetWindow()
        w.showInactive()
      }
    },
    { type: 'separator' },
    {
      label: '暂停提醒',
      type: 'checkbox',
      checked: pet.quiet,
      click: () => toggle('quiet')
    },
    {
      label: '静音',
      type: 'checkbox',
      checked: pet.muted,
      click: () => toggle('muted')
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        markQuitting()
        app.quit()
      }
    }
  ])
}

/** 配置变化后重建菜单，避免 macOS 已弹出菜单不即时刷新 */
export function rebuildTrayMenu(): void {
  if (!tray) return
  tray.setContextMenu(buildMenu())
}

export function createTray(): Tray {
  if (tray) return tray

  // 无图标资源时用空图，避免启动崩溃
  tray = new Tray(nativeImage.createEmpty())
  tray.setToolTip('看山·知隅')
  rebuildTrayMenu()
  return tray
}
