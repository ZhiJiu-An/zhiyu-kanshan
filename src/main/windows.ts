import { join } from 'node:path'
import { ipc } from '@shared/contracts'
import { AVATAR_W, BOTTOM_PAD, PET_SIZES, type PetSide, type PetSizeMode, SIDE_PAD } from '@shared/petLayout'
import { BrowserWindow, type Display, type Rectangle, screen } from 'electron'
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

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void openExternalSafe(url).catch(() => {})
    return { action: 'deny' }
  })

  mainWindow.webContents.on('render-process-gone', (_e, details) => {
    log.error('window:main:render-process-gone', details.reason, details.exitCode)
  })
  mainWindow.webContents.on('unresponsive', () => log.warn('window:main:unresponsive'))

  return mainWindow
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

function displayNear(pos: PetPosition): Display {
  const rect: Rectangle = {
    x: Math.round(pos.x),
    y: Math.round(pos.y),
    width: 1,
    height: 1
  }
  return screen.getDisplayMatching(rect)
}

/** 形象底部中点 → 指定档位、指定展开方向的窗口位置（未夹取） */
function rawBounds(pos: PetPosition, mode: PetSizeMode, side: PetSide): Rectangle {
  const { width, height } = PET_SIZES[mode]
  const x = side === 'right' ? pos.x - width + SIDE_PAD + AVATAR_W / 2 : pos.x - SIDE_PAD - AVATAR_W / 2
  const y = pos.y - height + BOTTOM_PAD
  return { x: Math.round(x), y: Math.round(y), width, height }
}

function inside(bounds: Rectangle, area: Rectangle): boolean {
  return (
    bounds.x >= area.x &&
    bounds.y >= area.y &&
    bounds.x + bounds.width <= area.x + area.width &&
    bounds.y + bounds.height <= area.y + area.height
  )
}

function clampBounds(bounds: Rectangle, area: Rectangle): Rectangle {
  return {
    width: bounds.width,
    height: bounds.height,
    x: clamp(bounds.x, area.x, area.x + area.width - bounds.width),
    y: clamp(bounds.y, area.y, area.y + area.height - bounds.height)
  }
}

/**
 * 依据形象底部中点算出窗口矩形。
 * 先按半区选展开方向；装不下时尝试翻到另一侧，最后才夹回工作区。
 */
function fitBounds(pos: PetPosition, mode: PetSizeMode): { bounds: Rectangle; side: PetSide } {
  const area = displayNear(pos).workArea
  const preferred: PetSide = pos.x >= area.x + area.width / 2 ? 'right' : 'left'
  const primary = rawBounds(pos, mode, preferred)
  if (inside(primary, area)) return { bounds: primary, side: preferred }

  const alternate: PetSide = preferred === 'right' ? 'left' : 'right'
  const flipped = rawBounds(pos, mode, alternate)
  if (inside(flipped, area)) return { bounds: flipped, side: alternate }

  return { bounds: clampBounds(primary, area), side: preferred }
}

/** 窗口矩形 → 形象底部中点 */
function petPosFromBounds(bounds: Rectangle, side: PetSide): PetPosition {
  const x =
    side === 'right' ? bounds.x + bounds.width - SIDE_PAD - AVATAR_W / 2 : bounds.x + SIDE_PAD + AVATAR_W / 2
  const y = bounds.y + bounds.height - BOTTOM_PAD
  return { x: Math.round(x), y: Math.round(y) }
}

function defaultPosition(area: Rectangle): PetPosition {
  return {
    x: area.x + area.width - 24 - SIDE_PAD - AVATAR_W / 2,
    y: area.y + area.height - 24
  }
}

/** 把浮宠放到指定形象底部中点；越界会夹回工作区 */
export function setPetPosition(pos: PetPosition, mode: PetSizeMode = petSizeMode): PetSide {
  const fitted = fitBounds(pos, mode)
  petSide = fitted.side
  petSizeMode = mode
  const win = petWindow
  if (win && !win.isDestroyed()) win.setBounds(fitted.bounds)
  return fitted.side
}

/** 显示器数量或分辨率变化后，把浮宠重新夹回可见工作区 */
function reclampPet(): void {
  const win = petWindow
  if (!win || win.isDestroyed()) return
  setPetPosition(petPosFromBounds(win.getBounds(), petSide), petSizeMode)
}

let displayWatchers = false
function ensureDisplayWatchers(): void {
  if (displayWatchers) return
  displayWatchers = true
  screen.on('display-metrics-changed', reclampPet)
  screen.on('display-added', reclampPet)
  screen.on('display-removed', reclampPet)
}

export function createPetWindow(): BrowserWindow {
  if (petWindow && !petWindow.isDestroyed()) return petWindow

  const config = loadConfig()
  const area = config.petPos ? displayNear(config.petPos).workArea : screen.getPrimaryDisplay().workArea
  const initialPos = config.petPos ?? defaultPosition(area)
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

  petWindow.setAlwaysOnTop(true, 'floating')
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })

  const target = pageUrl('pet')
  if (target.url) petWindow.loadURL(target.url)
  else petWindow.loadFile(target.file!)

  petWindow.on('ready-to-show', () => petWindow?.showInactive())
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
  const pos = petPosFromBounds(win.getBounds(), petSide)
  const fitted = fitBounds(pos, mode)
  petSide = fitted.side
  win.setBounds(fitted.bounds)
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

/** 拖拽结束：夹回工作区、落盘位置，并补一次被挂起的缩放 */
export function endPetDrag(): void {
  if (!dragState) return
  dragState = null
  const win = petWindow
  if (!win || win.isDestroyed()) return
  const fitted = fitBounds(petPosFromBounds(win.getBounds(), petSide), petSizeMode)
  petSide = fitted.side
  win.setBounds(fitted.bounds)
  saveConfig({ petPos: petPosFromBounds(fitted.bounds, petSide) })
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
