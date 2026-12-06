/**
 * 主进程 ↔ 渲染进程的唯一契约：只有通道名与类型，不含校验实现。
 * 入参 schema 在主进程 src/main/schemas.ts，避免 zod 进入 preload。
 */
import type { FavoriteFolder, FavoriteItem, HotItem } from './types'

export const ipc = {
  hot: 'zhihu:hot',
  search: 'zhihu:search',
  answer: 'zhihu:answer',
  answerChunk: 'zhihu:answer:chunk',
  answerDone: 'zhihu:answer:done',
  favorites: 'zhihu:favorites',
  /** 知乎账号的收藏夹列表 */
  favoritesLists: 'zhihu:favorites:lists',
  /** 按收藏夹读取其第一页内容 */
  favoritesItems: 'zhihu:favorites:items',
  quota: 'zhihu:quota',
  classify: 'llm:classify',
  llmTest: 'llm:test',
  /** 聊天：主进程按 requestId 转发模型增量 */
  llmChat: 'llm:chat',
  llmChunk: 'llm:chunk',
  llmDone: 'llm:done',
  llmCancel: 'llm:cancel',
  /** 启用一条已保存的自定义模型 */
  activateModel: 'config:use-model',
  /** 清除本机保存的模型 Key（不动 .env） */
  clearLlmKey: 'config:clear-llm-key',
  // 窗口控制
  petShow: 'win:pet:show',
  petHide: 'win:pet:hide',
  /** 主窗口查询浮宠窗口是否真的可见 */
  petVisible: 'win:pet:visible',
  mainShow: 'win:main:show',
  petState: 'pet:state',
  petSaved: 'pet:saved',
  petMute: 'pet:mute',
  /** 桌宠 → 主进程：拖拽开始 / 每帧 / 结束 */
  petDrag: 'pet:drag',
  petDragTick: 'pet:drag-tick',
  storeDirty: 'store:dirty',
  /** 主进程 → 桌宠：菜单点了「发现 / 搜索 / 喂食」 */
  petCmd: 'pet:cmd',
  /** 桌宠 → 主进程：气泡出现时把窗口放大，收起时缩回去 */
  petResize: 'pet:resize',
  /** 桌宠 → 主进程：聊天面板打开时把桌宠窗口置前并拿到键盘焦点 */
  petFocus: 'pet:focus',
  /** 桌宠 → 主进程：桌宠里聊完一轮，通知主窗口刷新 */
  chatDirty: 'chat:dirty',
  /** 桌宠 → 主进程：跳到主窗口看这条的详情 */
  petDetail: 'pet:detail',
  /** 桌宠右键菜单 → 打开主窗口的设置页 */
  petSettings: 'win:pet:settings',
  /** 桌宠右键菜单 → 退出应用 */
  petQuit: 'app:quit',
  /** 主进程 → 主窗口：切到指定页 */
  mainNav: 'main:nav',
  /** 主进程 → 主窗口：定位某条内容 */
  focusItem: 'main:focus-item',
  /** 主进程 → 所有窗口：桌宠配置（皮肤 / 偏好）已变更 */
  configChanged: 'config:changed',
  // 系统
  openExternal: 'shell:open',
  /** test 包内置的种子备份（正式包/开发环境不存在时返回 null） */
  seedBackup: 'seed:read',
  /** 渲染层上报未捕获异常，主进程写入日志 */
  rendererError: 'log:renderer-error'
} as const

/** 热榜响应：主进程缓存命中时 fetchedAt 为首次拉取时间（ms） */
export interface HotResponse {
  items: HotItem[]
  demo: boolean
  reason: string
  fetchedAt: number
}

/** 知乎收藏夹列表；失败时 folders 为空并带回原因 */
export interface FavoriteFoldersResponse {
  folders: FavoriteFolder[]
  demo: boolean
  reason: string
}

/** 单个收藏夹的内容；失败时 items 为空并带回原因 */
export interface FavoriteItemsResponse {
  items: FavoriteItem[]
  demo: boolean
  reason: string
}

export interface ClassifyResult {
  baseId: string
  tags: string[]
  confidence: number
}

/** 一次对话轮次；主进程直接转给 OpenAI 兼容端点的 messages */
export interface ChatTurn {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/** 失败原因归一后的枚举，渲染层据此给不同提示 */
export type LlmErrorKind = 'unconfigured' | 'auth' | 'timeout' | 'error'

export interface LlmChunkPayload {
  requestId: string
  chunk: string
}

export interface LlmDonePayload {
  requestId: string
  error?: string
  kind?: LlmErrorKind
}

/** llm:chat 的返回值：流结束后才 resolve，渲染层不必再单独订阅结束事件 */
export interface LlmChatResult {
  ok: boolean
  /** 用户主动停止：不算错误 */
  stopped?: boolean
  demo?: boolean
  error?: string
  kind?: LlmErrorKind
}

/** 主进程返回的窗口展开方向，渲染层据此切换形象对齐 */
export interface PetResizeResult {
  side: 'left' | 'right'
}

/** 桌宠的七个状态，驱动 SVG 动画 */
export type PetState =
  | 'idle'
  | 'thinking'
  | 'sharing'
  | 'waiting'
  | 'eating'
  | 'growing'
  | 'sleeping'
  | 'wave'
  | 'yawn'

/** 右键菜单发过来的动作 */
export type PetCmd = 'discover' | 'search' | 'feed'
export type PetSize = 'idle' | 'compact' | 'bubble'
