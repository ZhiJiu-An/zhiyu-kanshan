import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app, Menu, nativeImage, Tray } from 'electron'
import { loadConfig, saveConfig } from './config'
import { broadcastPetConfig, createMainWindow, createPetWindow, getPetWindow, markQuitting } from './windows'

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

/** 优先用打包资源里的图标，开发态回落到仓库 resources/；都缺失时才用空图兜底 */
function trayImage() {
  const file = [
    join(process.resourcesPath, 'icon.png'),
    join(app.getAppPath(), 'resources', 'icon.png')
  ].find((p) => existsSync(p))
  if (!file) return nativeImage.createEmpty()
  const image = nativeImage.createFromPath(file)
  if (image.isEmpty()) return nativeImage.createEmpty()
  // 菜单栏固定 16pt；macOS 用模板图跟随明暗色自动反色
  const sized = image.resize({ width: 16, height: 16 })
  if (process.platform === 'darwin') sized.setTemplateImage(true)
  return sized
}

export function createTray(): Tray {
  if (tray) return tray

  tray = new Tray(trayImage())
  tray.setToolTip('看山·知隅')
  rebuildTrayMenu()
  return tray
}
