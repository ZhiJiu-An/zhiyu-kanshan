import { contextBridge, ipcRenderer } from 'electron'
import {
  type ChatTurn,
  type FavoriteFoldersResponse,
  type FavoriteItemsResponse,
  type HotResponse,
  ipc,
  type LlmChatResult,
  type LlmChunkPayload,
  type LlmDonePayload
} from '../shared/contracts'
import type { PetSizeMode } from '../shared/petLayout'

const api = {
  hot: (limit: number): Promise<HotResponse> => ipcRenderer.invoke(ipc.hot, { limit }),
  search: (query: string, count: number, scope: 'zhihu' | 'global' = 'zhihu') =>
    ipcRenderer.invoke(ipc.search, { query, count, scope }),
  favorites: (limit: number) => ipcRenderer.invoke(ipc.favorites, limit),
  favoritesLists: (limit = 50): Promise<FavoriteFoldersResponse> =>
    ipcRenderer.invoke(ipc.favoritesLists, limit),
  favoritesItems: (urlToken: number, limit = 50): Promise<FavoriteItemsResponse> =>
    ipcRenderer.invoke(ipc.favoritesItems, { urlToken, limit }),
  quota: () => ipcRenderer.invoke(ipc.quota),
  classify: (title: string, text: string) => ipcRenderer.invoke(ipc.classify, { title, text }),

  /** 聊天：requestId 由渲染层生成，停止时用它取消；流结束后 resolve */
  llmChat: (requestId: string, messages: ChatTurn[]): Promise<LlmChatResult> =>
    ipcRenderer.invoke(ipc.llmChat, { requestId, messages }),
  llmCancel: (requestId: string) => ipcRenderer.invoke(ipc.llmCancel, { requestId }),
  onLlmChunk: (cb: (p: LlmChunkPayload) => void) => {
    const h = (_e: unknown, p: LlmChunkPayload) => cb(p)
    ipcRenderer.on(ipc.llmChunk, h)
    return () => {
      ipcRenderer.removeListener(ipc.llmChunk, h)
    }
  },
  onLlmDone: (cb: (p: LlmDonePayload) => void) => {
    const h = (_e: unknown, p: LlmDonePayload) => cb(p)
    ipcRenderer.on(ipc.llmDone, h)
    return () => {
      ipcRenderer.removeListener(ipc.llmDone, h)
    }
  },

  answer: (query: string, model: string) => {
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    return { requestId, done: ipcRenderer.invoke(ipc.answer, { query, model, requestId }) }
  },
  onAnswerChunk: (cb: (p: { requestId: string; chunk: string }) => void) => {
    const h = (_e: unknown, p: { requestId: string; chunk: string }) => cb(p)
    ipcRenderer.on(ipc.answerChunk, h)
    return () => {
      ipcRenderer.removeListener(ipc.answerChunk, h)
    }
  },
  onAnswerDone: (cb: (p: { requestId: string; error?: string }) => void) => {
    const h = (_e: unknown, p: { requestId: string; error?: string }) => cb(p)
    ipcRenderer.on(ipc.answerDone, h)
    return () => {
      ipcRenderer.removeListener(ipc.answerDone, h)
    }
  },

  onPetState: (cb: (state: string) => void) => {
    const h = (_e: unknown, s: string) => cb(s)
    ipcRenderer.on(ipc.petState, h)
    return () => {
      ipcRenderer.removeListener(ipc.petState, h)
    }
  },
  setPetState: (state: string) => ipcRenderer.invoke(ipc.petState, state),
  /** 桌宠在气泡里收下一张卡：让主窗口重新读库 */
  notifySaved: () => ipcRenderer.invoke(ipc.petSaved),
  onPetMute: (cb: () => void) => {
    const h = () => cb()
    ipcRenderer.on(ipc.petMute, h)
    return () => {
      ipcRenderer.removeListener(ipc.petMute, h)
    }
  },
  onStoreDirty: (cb: () => void) => {
    const h = () => cb()
    ipcRenderer.on(ipc.storeDirty, h)
    return () => {
      ipcRenderer.removeListener(ipc.storeDirty, h)
    }
  },
  petDrag: (on: boolean) => ipcRenderer.send(ipc.petDrag, on),
  /** 拖拽时每个动画帧向主进程要一次位移 */
  petDragTick: () => ipcRenderer.send(ipc.petDragTick),
  /** 右键菜单里的「桌宠设置」/「退出」 */
  petSettings: () => ipcRenderer.invoke(ipc.petSettings),
  petQuit: () => ipcRenderer.invoke(ipc.petQuit),
  /** 气泡展开/收起时告诉主进程改窗口大小，并拿回形象该靠哪一边 */
  petResize: (mode: PetSizeMode): Promise<{ side: 'left' | 'right' }> =>
    ipcRenderer.invoke(ipc.petResize, mode),
  /** 聊天面板打开时把桌宠窗口置前并拿到键盘焦点 */
  petFocus: (): Promise<void> => ipcRenderer.invoke(ipc.petFocus),
  /** 桌宠里聊完一轮，通知主窗口刷新 */
  chatDirty: (): Promise<void> => ipcRenderer.invoke(ipc.chatDirty),
  /** 右键菜单里的「发现 / 搜索 / 喂食」 */
  onPetCmd: (cb: (cmd: string) => void) => {
    const h = (_e: unknown, c: string) => cb(c)
    ipcRenderer.on(ipc.petCmd, h)
    return () => {
      ipcRenderer.removeListener(ipc.petCmd, h)
    }
  },
  /** 桌宠里点「详情」：主窗打开并定位 */
  petDetail: (url: string) => ipcRenderer.invoke(ipc.petDetail, url),
  onMainNav: (cb: (page: string) => void) => {
    const h = (_e: unknown, p: string) => cb(p)
    ipcRenderer.on(ipc.mainNav, h)
    return () => {
      ipcRenderer.removeListener(ipc.mainNav, h)
    }
  },
  onFocusItem: (cb: (url: string) => void) => {
    const h = (_e: unknown, u: string) => cb(u)
    ipcRenderer.on(ipc.focusItem, h)
    return () => {
      ipcRenderer.removeListener(ipc.focusItem, h)
    }
  },

  showMain: () => ipcRenderer.invoke(ipc.mainShow),
  showPet: () => ipcRenderer.invoke(ipc.petShow),
  hidePet: () => ipcRenderer.invoke(ipc.petHide),
  petVisible: () => ipcRenderer.invoke(ipc.petVisible),
  /** 主进程广播的桌宠配置（皮肤 / 偏好） */
  onConfigChanged: (
    cb: (pet: {
      skin?: number
      quiet?: boolean
      muted?: boolean
      mutedUntil?: number | null
      quietHours?: { enabled: boolean; start: string; end: string }
      reminders?: 'high' | 'low' | 'off'
      reduced?: boolean
      todoReminder?: boolean
      feed?: boolean
      energy?: boolean
    }) => void
  ) => {
    const h = (_e: unknown, pet: Record<string, unknown>) => cb(pet)
    ipcRenderer.on(ipc.configChanged, h)
    return () => {
      ipcRenderer.removeListener(ipc.configChanged, h)
    }
  },

  openExternal: (url: string) => ipcRenderer.invoke(ipc.openExternal, url),

  /** test 包内置的种子备份；正式包/开发环境没有时返回 null */
  readSeedBackup: (): Promise<unknown> => ipcRenderer.invoke(ipc.seedBackup),

  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch: {
    demoMode?: boolean
    /** 密钥只转交主进程写回 .env，不落 config.json */
    accessSecret?: string
    pet?: {
      feed?: boolean
      energy?: boolean
      skin?: number
      quiet?: boolean
      muted?: boolean
      mutedUntil?: number | null
      quietHours?: { enabled: boolean; start: string; end: string }
      reminders?: 'high' | 'low' | 'off'
      reduced?: boolean
      todoReminder?: boolean
    }
    llm?: { provider?: string; baseUrl?: string; model?: string; apiKey?: string }
    customModels?: { id: string; label: string; baseUrl: string; model: string; apiKey?: string }[]
  }) => ipcRenderer.invoke('config:set', patch),
  /** 切换已保存的自定义模型（密钥统一来自 .env） */
  activateModel: (id: string) => ipcRenderer.invoke(ipc.activateModel, { id }),
  /** 清除本机保存的模型 Key；env 为 true 说明 .env 里仍有一份 */
  clearLlmKey: (): Promise<{ ok: boolean; env: boolean }> => ipcRenderer.invoke(ipc.clearLlmKey),
  testLlm: (patch?: { llm?: { provider?: string; baseUrl?: string; model?: string; apiKey?: string } }) =>
    ipcRenderer.invoke(ipc.llmTest, patch ?? {}),
  /** 渲染层未捕获异常上报，主进程写入日志文件 */
  reportError: (payload: { scope: string; message: string; stack: string }) =>
    ipcRenderer.invoke(ipc.rendererError, payload) as Promise<void>
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
