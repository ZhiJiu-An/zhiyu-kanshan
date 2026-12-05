import { join } from 'node:path'
import { ipc } from '@shared/contracts'
import { anchorOf, defaultAnchor, placeIn, workAreaAt } from '@shared/petGeometry'
import type { PetSide, PetSizeMode } from '@shared/petLayout'
import { BrowserWindow, type Rectangle, screen } from 'electron'
import { loadConfig, type PetPosition, saveConfig } from './config'
import { openExternalSafe } from './links'
import { log } from './logger'

const DEV_URL = process.env.ELECTRON_RENDERER_URL
let mainWindow: BrowserWindow | null = null
let petWindow: BrowserWindow | null = null

/** 当前浮宠窗口档位与展开方向：缩放与重新夹取都以它们为准 */
let petSizeMode: PetSizeMode = 'idle'
let petSide: PetSide = 'right'

interface DragState {
  cursorX: number
  cursorY: number
  originX: number
  originY: number
  startedAt: number
}

let dragState: DragState | null = null
let pendingMode: PetSizeMode | null = null

function pageUrl(page: 'index' | 'pet'): { url?: string; file?: string } {
  if (DEV_URL) return { url: `${DEV_URL}/${page}.html` }
  return { file: join(__dirname, `../renderer/${page}.html`) }
}

/** 只认应用自身入口：开发态限定 dev server 域名，打包态只认本地 file:// */
function isAppPage(rawUrl: string): boolean {
  try {
    const url = new URL(rawUrl)
    const name = url.pathname.split('/').pop()
    if (name !== 'index.html' && name !== 'pet.html') return false
    if (DEV_URL) return rawUrl.startsWith(DEV_URL)
    return url.protocol === 'file:'
  } catch {
    return false
  }
}

/**
 * 所有窗口共用的导航加固：页面内跳转只允许留在应用自身入口，
 * 新窗口一律拒绝并交给系统浏览器，避免渲染层被外部网页替换。
 */
function hardenWindow(win: BrowserWindow): void {
  win.webContents.on('will-navigate', (event, url) => {
    if (isAppPage(url)) return
    event.preventDefault()
    void openExternalSafe(url).catch(() => {})
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafe(url).catch(() => {})
    return { action: 'deny' }
  })
}

export function createMainWindow(): BrowserWindow {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.show()
    mainWindow.focus()
    return mainWindow
  }

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 760,
    minHeight: 620,
    show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#F6F7F9',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  const target = pageUrl('index')
  if (target.url) mainWindow.loadURL(target.url)
  else mainWindow.loadFile(target.file!)

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  // 关窗不退出，收进托盘
  mainWindow.on('close', (e) => {
    if (!appIsQuitting()) {
      e.preventDefault()
      mainWindow?.hide()
    }
  })

  hardenWindow(mainWindow)

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('window:main:render-process-gone', details.reason, details.exitCode)
  })
  mainWindow.webContents.on('unresponsive', () => log.warn('window:main:unresponsive'))

  return mainWindow
}

/** 所有显示器的工作区（DIP）；顺序无关，选屏交给 workAreaAt */
function allWorkAreas(): Rectangle[] {
  return screen.getAllDisplays().map((d) => d.workArea)
}

/** 点所在显示器的工作区；不在任何屏内时取最近的一块 */
function areaNear(pos: PetPosition): Rectangle {
  return workAreaAt(pos, allWorkAreas())
}

/** 形象底部中点 + 档位 → 最终窗口矩形与展开方向 */
function fitBounds(pos: PetPosition, mode: PetSizeMode): { bounds: Rectangle; side: PetSide } {
  return placeIn(pos, mode, areaNear(pos))
}

/**
 * Windows 跨 DPI 移动时，窗口尺寸换算可能异步生效，单次 setBounds 会留下偏差；
 * 读回校验一次，偏差超过 1px 再设一次并留日志。
 */
function applyPetBounds(win: BrowserWindow, bounds: Rectangle): void {
  win.setBounds(bounds)
  const actual = win.getBounds()
  const offset = Math.max(
    Math.abs(actual.x - bounds.x),
    Math.abs(actual.y - bounds.y),
    Math.abs(actual.width - bounds.width),
    Math.abs(actual.height - bounds.height)
  )
  if (offset > 1) {
    win.setBounds(bounds)
    log.info('pet:bounds-retry', `偏差 ${offset}px`, JSON.stringify(bounds))
  }
}

/**
 * 重新断言置顶。Windows 会忽略 level 参数，且失焦、显示器变化后可能被系统降级，
 * 所以在关键时机重新设置；moveTop 只提层级，不抢焦点。
 */
function assertPetOnTop(reason: string): void {
  const win = petWindow
  if (!win || win.isDestroyed()) return
  win.setAlwaysOnTop(true, 'screen-saver')
  win.moveTop()
  log.info('pet:topmost', `${reason} · 置顶=${win.isAlwaysOnTop()}`)
}

/** 把浮宠放到指定形象底部中点；越界会夹回工作区 */
export function setPetPosition(pos: PetPosition, mode: PetSizeMode = petSizeMode): PetSide {
  const fitted = fitBounds(pos, mode)
  petSide = fitted.side
  petSizeMode = mode
  const win = petWindow
  if (win && !win.isDestroyed()) applyPetBounds(win, fitted.bounds)
  return fitted.side
}

/** 显示器增删、分辨率或缩放变化后，按当前档位把浮宠重新夹回可见工作区 */
function reclampPet(reason: string): void {
  const win = petWindow
  if (!win || win.isDestroyed()) return
  const topology = screen
    .getAllDisplays()
    .map((d) => `${d.id}@${d.scaleFactor}x ${d.workArea.x},${d.workArea.y} ${d.workArea.width}x${d.workArea.height}`)
    .join(' | ')
  log.info('pet:display-change', reason, topology)
  setPetPosition(anchorOf(win.getBounds(), petSide), petSizeMode)
  assertPetOnTop(`display:${reason}`)
}

let displayWatchers = false
function ensureDisplayWatchers(): void {
  if (displayWatchers) return
  displayWatchers = true
  screen.on('display-metrics-changed', () => reclampPet('metrics'))
  screen.on('display-added', () => reclampPet('added'))
  screen.on('display-removed', () => reclampPet('removed'))
}

export function createPetWindow(): BrowserWindow {
  if (petWindow && !petWindow.isDestroyed()) return petWindow

  const config = loadConfig()
  const area = config.petPos ? areaNear(config.petPos) : screen.getPrimaryDisplay().workArea
  const initialPos = config.petPos ?? defaultAnchor(area)
  const fitted = fitBounds(initialPos, 'idle')
  petSide = fitted.side
  petSizeMode = 'idle'

  petWindow = new BrowserWindow({
    ...fitted.bounds,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    skipTaskbar: true,
    hasShadow: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true
    }
  })

  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  assertPetOnTop('create')

  const target = pageUrl('pet')
  if (target.url) petWindow.loadURL(target.url)
  else petWindow.loadFile(target.file!)

  hardenWindow(petWindow)

  petWindow.on('ready-to-show', () => {
    petWindow?.showInactive()
    assertPetOnTop('ready-to-show')
  })
  // 失去焦点、重新显示、被系统降级时重新断言置顶
  petWindow.on('show', () => assertPetOnTop('show'))
  petWindow.on('blur', () => assertPetOnTop('blur'))
  petWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('window:pet:render-process-gone', details.reason, details.exitCode)
  })
  petWindow.on('closed', () => {
    petWindow = null
    dragState = null
    pendingMode = null
  })

  ensureDisplayWatchers()

  return petWindow
}

// 由 index.ts 注入，避免循环依赖
let quitting = false
export function appIsQuitting(): boolean {
  return quitting
}
export function markQuitting(): void {
  quitting = true
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow
}
export function getPetWindow(): BrowserWindow | null {
  return petWindow
}

/**
 * 气泡出现/收起时改变窗口大小，但保持形象在屏幕上的位置不动：
 * 右半区固定右边缘、左半区固定左边缘，由主进程返回展开方向给渲染层。
 */
export function resizePet(mode: PetSizeMode): { side: PetSide } {
  const win = petWindow
  petSizeMode = mode
  if (!win || win.isDestroyed()) return { side: petSide }
  // 拖拽中不缩放，松手后补一次
  if (dragState) {
    pendingMode = mode
    return { side: petSide }
  }
  const pos = anchorOf(win.getBounds(), petSide)
  const fitted = fitBounds(pos, mode)
  petSide = fitted.side
  applyPetBounds(win, fitted.bounds)
  return { side: petSide }
}

/** 拖拽开始：记住光标与窗口原点 */
export function beginPetDrag(): void {
  const win = petWindow
  if (!win || win.isDestroyed()) return
  const cursor = screen.getCursorScreenPoint()
  const bounds = win.getBounds()
  dragState = {
    cursorX: cursor.x,
    cursorY: cursor.y,
    originX: bounds.x,
    originY: bounds.y,
    startedAt: Date.now()
  }
}

/** 每个动画帧把窗口挪到「原点 + 光标位移」 */
export function tickPetDrag(): void {
  const win = petWindow
  if (!dragState || !win || win.isDestroyed()) return
  // 窗口外松手可能收不到 end：30 秒看门狗兜底
  if (Date.now() - dragState.startedAt > 30_000) {
    endPetDrag()
    return
  }
  const cursor = screen.getCursorScreenPoint()
  win.setPosition(
    Math.round(dragState.originX + cursor.x - dragState.cursorX),
    Math.round(dragState.originY + cursor.y - dragState.cursorY)
  )
}

/** 拖拽结束：按光标所在显示器夹回工作区、落盘位置，并补一次被挂起的缩放 */
export function endPetDrag(): void {
  if (!dragState) return
  dragState = null
  const win = petWindow
  if (!win || win.isDestroyed()) return
  // 窗口可能横跨两块屏，按光标所在显示器落位；锚点仍取自窗口几何，避免形象跳到光标下
  const cursor = screen.getCursorScreenPoint()
  const anchor = anchorOf(win.getBounds(), petSide)
  const fitted = placeIn(anchor, petSizeMode, areaNear(cursor))
  petSide = fitted.side
  applyPetBounds(win, fitted.bounds)
  saveConfig({ petPos: anchorOf(fitted.bounds, petSide) })
  assertPetOnTop('drag-end')
  if (pendingMode) {
    const mode = pendingMode
    pendingMode = null
    resizePet(mode)
  }
}

/** 配置变更后广播给所有窗口，让设置页、浮宠、伙伴页读同一份状态 */
export function broadcastPetConfig(): void {
  const pet = loadConfig().pet
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(ipc.configChanged, pet)
  }
}

export function focusMain(): void {
  createMainWindow().show()
  mainWindow?.focus()
}
