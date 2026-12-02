import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, globalShortcut, Menu, session } from 'electron'
import { registerIpc } from './ipc'
import { log } from './logger'
import { createTray } from './tray'
import {
  createMainWindow,
  createPetWindow,
  focusMain,
  getMainWindow,
  getPetWindow,
  markQuitting
} from './windows'

/** 兜住主进程所有未捕获异常，至少留下可查的日志 */
process.on('uncaughtException', (err) => log.error('main:uncaughtException', err))
process.on('unhandledRejection', (reason) => log.error('main:unhandledRejection', reason))

// 端到端测试用独立数据目录，避免污染真实配置与 IndexedDB，也绕开单实例锁
if (process.env.KS_USER_DATA) app.setPath('userData', process.env.KS_USER_DATA)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => focusMain())

  app.on('child-process-gone', (_e, details) => {
    log.error('main:child-process-gone', `${details.type} ${details.reason} exit=${details.exitCode}`)
  })

  app.whenReady().then(() => {
    log.info('main:start', `v${app.getVersion()} ${process.platform}-${process.arch}`, log.path())
    // 不向页面授予摄像头 / 麦克风 / 通知 / 地理位置等任何权限
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)

    registerIpc()
    // Windows / Linux 去掉默认的 File / Edit / View 菜单；macOS 保留系统菜单以支持 Cmd+Q、复制粘贴等
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
    // 程序坞图标：开发期用项目里的图标；打包后 app 目录下没有该文件，由 bundle 的 icon.icns 提供
    if (process.platform === 'darwin') {
      // 桌面宠物默认可能以 accessory 策略运行（不显示程序坞图标），显式恢复常规应用
      app.setActivationPolicy('regular')
      app.dock?.show()
      const devIcon = join(app.getAppPath(), 'resources', 'icon.png')
      if (existsSync(devIcon)) app.dock?.setIcon(devIcon)
    }
    createMainWindow()
    createPetWindow()
    createTray()

    globalShortcut.register('CommandOrControl+Shift+K', () => focusMain())

    /**
     * 开发期截图钩子：
     *   KS_SHOT=/abs/out.png KS_SHOT_JS='...' npx electron-vite preview
     * 用 webContents.capturePage() 直接抓窗口，不依赖窗口是否在最前面。
     */
    // 单独抓桌宠窗口：KS_SHOT_PET=/abs/out.png KS_SHOT_PET_JS='...'
    if (process.env.KS_SHOT_PET) {
      setTimeout(
        async () => {
          const win = getPetWindow()
          try {
            if (win && process.env.KS_SHOT_PET_JS) {
              const out = await win.webContents.executeJavaScript(process.env.KS_SHOT_PET_JS)
              console.log('[KS_PET_JS]', typeof out === 'string' ? out.slice(0, 6000) : JSON.stringify(out))
              await new Promise((r) => setTimeout(r, 1200))
            }
            if (win) writeFileSync(process.env.KS_SHOT_PET!, (await win.webContents.capturePage()).toPNG())
          } catch (err) {
            console.error('[KS_SHOT_PET]', err)
          }
          app.exit(0)
        },
        Number(process.env.KS_SHOT_PET_DELAY ?? 3200)
      )
    }

    if (process.env.KS_SHOT) {
      setTimeout(async () => {
        const win = getMainWindow()
        try {
          if (win && process.env.KS_SHOT_JS) {
            const out = await win.webContents.executeJavaScript(process.env.KS_SHOT_JS)
            // 截图脚本的返回值打到日志里，比看图可靠
            console.log('[KS_SHOT_JS]', typeof out === 'string' ? out.slice(0, 6000) : JSON.stringify(out))
            await new Promise((r) => setTimeout(r, 1800))
          }
          if (win) writeFileSync(process.env.KS_SHOT!, (await win.webContents.capturePage()).toPNG())
        } catch (err) {
          console.error('[KS_SHOT]', err)
        }
        app.exit(0)
      }, 2800)
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  // 桌宠常驻，关掉所有窗口也不退出（注册监听即阻止默认退出行为）
  app.on('window-all-closed', () => {
    /* 什么都不做，应用继续留在托盘 */
  })

  app.on('before-quit', () => {
    markQuitting()
    globalShortcut.unregisterAll()
    getPetWindow()?.destroy()
  })
}
