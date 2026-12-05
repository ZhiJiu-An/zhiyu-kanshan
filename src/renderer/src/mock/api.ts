/**
 * 浏览器预览用的轻量后端。
 *
 * 什么时候生效：页面里没有 `window.api`（也就是不在 Electron 里跑）时，
 * `main.tsx` / `pet.tsx` 会调 installMockApi() 把它挂上去。
 *
 * 热榜 / 搜索 / 额度 / 直答 都由 vite 中间件转给真实 zhihu-cli；
 * 归类、设置没有对应的浏览器侧实现，保持本地模拟。
 */
import type { ChatTurn, LlmChatResult } from '@shared/contracts'
import type { KnowledgeCard, QuotaItem } from '@shared/types'
import {
  chunkText,
  OFFLINE_REASON,
  offlineAnswer,
  offlineGlobalSearch,
  offlineHot,
  offlineLlmReply,
  offlineQuota,
  offlineSearch,
  wait
} from './offline'

type ChunkHandler = (p: { requestId: string; chunk: string }) => void
type DoneHandler = (p: { requestId: string; error?: string }) => void

const chunkHandlers = new Set<ChunkHandler>()
const doneHandlers = new Set<DoneHandler>()
const focusHandlers = new Set<(url: string) => void>()
/** 浏览器预览下模拟主进程的配置广播（皮肤 / 偏好） */
const configListeners = new Set<(pet: Record<string, unknown>) => void>()
/** 预览里的模型请求：停止时按 requestId 中止 fetch */
const llmAborts = new Map<string, AbortController>()

function emit(handlers: Set<(p: never) => void>, payload: unknown) {
  for (const h of handlers) (h as (p: unknown) => void)(payload)
}

function delay(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms))
}

/** dev:ui 下由 vite 中间件代理到真实 zhihu-cli；静态打开 dist-ui 时直接报错 */
async function devGet<T>(route: string, params: Record<string, string | number> = {}): Promise<T> {
  if (!/^https?:$/.test(location.protocol)) {
    throw new Error('浏览器预览需要 dev server：请用 npm run dev:ui')
  }
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
  const res = await fetch(`/__api/${route}?${qs}`)
  if (!res.ok) {
    const text = await res.text()
    let msg = text
    try {
      msg = (JSON.parse(text) as { error?: string }).error ?? text
    } catch {
      /* 非 JSON 错误原样展示 */
    }
    throw new Error(msg)
  }
  return (await res.json()) as T
}

/** 探测 dev server 的 /__api 是否可用：静态部署时探测不到，改走离线演示数据 */
let devApiProbe: Promise<boolean> | null = null
function hasDevApi(): Promise<boolean> {
  if (!devApiProbe) {
    devApiProbe = (async () => {
      if (!/^https?:$/.test(location.protocol)) return false
      try {
        const res = await fetch('/__api/ping', { headers: { accept: 'application/json' } })
        return (res.headers.get('content-type') ?? '').includes('application/json')
      } catch {
        return false
      }
    })()
  }
  return devApiProbe
}

const store = {
  config: {
    demoMode: false,
    hasSecret: true,
    // 预览的 Key 由 dev server 从 .env 读取并注入，浏览器侧不接触明文
    hasLlmKey: true,
    pet: { feed: true, energy: true },
    llm: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' }
  }
}

/** 关键词归类，够前端调样式用 */
function guessBase(title: string, text = ''): { baseId: string; confidence: number; tags: string[] } {
  const t = `${title}\n${text}`
  const table: [RegExp, string][] = [
    [/马斯克|特斯拉|腾讯|阿里|理想|宁德|商业|公司|市值|营收/, 'business'],
    [/模型|AI|芯片|编程|算法|技术|腾讯云/, 'tech'],
    [/会议|元首|外交|台独|两岸|国台办|国际/, 'business'],
    [/玻璃棒|数学|概率|如何评价|为什么/, 'learning'],
    [/健康|睡眠|运动|医院/, 'life'],
    [/历史|哲学|文化/, 'humanities'],
    [/情感|恋爱|婚姻/, 'emotion'],
    [/产品|体验|设计/, 'product']
  ]
  for (const [re, id] of table) if (re.test(t)) return { baseId: id, confidence: 0.82, tags: ['示例标签'] }
  return { baseId: 'inbox', confidence: 0.35, tags: ['待归类'] }
}

export function installMockApi() {
  if ((window as unknown as { api?: unknown }).api) return

  const api = {
    hot: async (limit: number) => {
      const offline = () => ({
        items: offlineHot(limit),
        demo: true,
        reason: OFFLINE_REASON,
        fetchedAt: Date.now()
      })
      if (!(await hasDevApi())) return offline()
      try {
        const res = await devGet<{ items: unknown[]; fetchedAt?: number }>('hot', { limit })
        return { items: res.items, demo: false, reason: '', fetchedAt: res.fetchedAt ?? Date.now() }
      } catch {
        // dev server 在但 CLI 挂了：退回离线演示数据，页面不空白
        return offline()
      }
    },
    search: async (query: string, count: number, scope: 'zhihu' | 'global' = 'zhihu') => {
      const offline = () => ({
        items: scope === 'global' ? offlineGlobalSearch(query, count) : offlineSearch(query, count),
        demo: true,
        reason: OFFLINE_REASON,
        scope
      })
      if (!(await hasDevApi())) return offline()
      try {
        const res = await devGet<{ items: unknown[] }>('search', { query, count, scope })
        return { ...res, demo: false, reason: '', scope }
      } catch {
        return offline()
      }
    },
    /** 与主进程一致：失败时回落空列表并带回真实原因，不静默吞掉错误 */
    favorites: async (limit = 20) => {
      try {
        return await devGet<{ items: unknown[]; demo: boolean; reason: string }>('favorites', { limit })
      } catch (e) {
        return { items: [], demo: true, reason: e instanceof Error ? e.message : String(e) }
      }
    },
    /** 账号收藏夹列表；失败时为空数组，面板会回退到最近收藏 + 本地归类 */
    favoritesLists: async (limit = 50) => {
      try {
        return await devGet<{ folders: unknown[]; demo: boolean; reason: string }>('favorites-lists', {
          limit
        })
      } catch (e) {
        return { folders: [], demo: true, reason: e instanceof Error ? e.message : String(e) }
      }
    },
    /** 单个收藏夹的第一页内容；失败时为空数组，不影响其他收藏夹 */
    favoritesItems: async (urlToken: number, limit = 50) => {
      try {
        return await devGet<{ items: unknown[]; demo: boolean; reason: string }>('favorites-items', {
          urlToken,
          limit
        })
      } catch (e) {
        return { items: [], demo: true, reason: e instanceof Error ? e.message : String(e) }
      }
    },
    quota: async () => {
      if (!(await hasDevApi())) return offlineQuota()
      try {
        return await devGet<QuotaItem[]>('quota')
      } catch {
        // 额度拿不到不阻断页面，用离线示例额度显示
        return offlineQuota()
      }
    },

    answer: (query: string) => {
      const requestId = `web-${Date.now()}`
      const done = (async () => {
        // 静态部署没有后端：用示例回答模拟流式输出
        if (!(await hasDevApi())) {
          for (const piece of chunkText(offlineAnswer(query))) {
            await wait(45)
            emit(chunkHandlers as never, { requestId, chunk: piece })
          }
          emit(doneHandlers as never, { requestId })
          return { ok: true }
        }
        const res = await fetch(`/__api/answer?${new URLSearchParams({ query, model: 'zhida-fast-1p5' })}`)
        if (!res.ok) {
          const text = await res.text()
          let msg = text
          try {
            msg = (JSON.parse(text) as { error?: string }).error ?? text
          } catch {
            /* 非 JSON 错误原样展示 */
          }
          return { ok: false, error: msg }
        }
        if (!res.body) return { ok: false, error: '浏览器不支持流式响应' }
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        for (;;) {
          const { done: finished, value } = await reader.read()
          if (finished) break
          const chunk = decoder.decode(value, { stream: true })
          if (chunk) emit(chunkHandlers as never, { requestId, chunk })
        }
        emit(doneHandlers as never, { requestId })
        return { ok: true }
      })()
      return { requestId, done }
    },
    onAnswerChunk: (cb: ChunkHandler) => {
      chunkHandlers.add(cb)
      return () => {
        chunkHandlers.delete(cb)
      }
    },
    onAnswerDone: (cb: DoneHandler) => {
      doneHandlers.add(cb)
      return () => {
        doneHandlers.delete(cb)
      }
    },

    classify: async (title: string, text = '') => {
      await delay(900)
      return guessBase(title, text)
    },

    /** 聊天：走 dev server 的 /__api/llm 中转，按 SSE 增量回推，形状与桌面端一致 */
    llmChat: (requestId: string, messages: ChatTurn[]): Promise<LlmChatResult> => {
      const ctrl = new AbortController()
      llmAborts.set(requestId, ctrl)
      return (async (): Promise<LlmChatResult> => {
        try {
          // 静态部署没有后端：用示例回复模拟流式输出，保证聊天页可用
          if (!(await hasDevApi())) {
            const lastUser = [...messages].reverse().find((m) => m.role === 'user')?.content ?? ''
            for (const piece of chunkText(offlineLlmReply(lastUser))) {
              if (ctrl.signal.aborted) return { ok: true, stopped: true }
              await wait(35)
              emit(chunkHandlers as never, { requestId, chunk: piece })
            }
            return { ok: true }
          }
          if (!/^https?:$/.test(location.protocol)) {
            throw new Error('浏览器预览需要 dev server：请用 npm run dev:ui')
          }
          const res = await fetch('/__api/llm', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ messages }),
            signal: ctrl.signal
          })
          if (!res.ok) {
            const text = await res.text()
            let msg = text
            try {
              msg = (JSON.parse(text) as { error?: string }).error ?? text
            } catch {
              /* 非 JSON 错误原样展示 */
            }
            const kind = res.status === 401 || res.status === 403 ? 'auth' : 'error'
            return { ok: false, error: msg, kind }
          }
          if (!res.body) throw new Error('浏览器不支持流式响应')
          const reader = res.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ''
          for (;;) {
            const { done: finished, value } = await reader.read()
            if (finished) break
            buffer += decoder.decode(value, { stream: true })
            const lines = buffer.split(/\r?\n/)
            buffer = lines.pop() ?? ''
            for (const line of lines) {
              const text = line.trim()
              if (!text.startsWith('data:')) continue
              const data = text.slice(5).trim()
              if (!data || data === '[DONE]') continue
              try {
                const json = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] }
                const piece = json.choices?.[0]?.delta?.content
                if (piece) emit(chunkHandlers as never, { requestId, chunk: piece })
              } catch {
                /* 网关日志等非 JSON 行忽略 */
              }
            }
          }
          return { ok: true }
        } catch (e) {
          if (ctrl.signal.aborted) return { ok: true, stopped: true }
          return { ok: false, error: e instanceof Error ? e.message : String(e), kind: 'error' }
        } finally {
          llmAborts.delete(requestId)
        }
      })()
    },
    llmCancel: async (requestId: string) => {
      llmAborts.get(requestId)?.abort()
      llmAborts.delete(requestId)
      return true
    },
    onLlmChunk: (cb: ChunkHandler) => {
      chunkHandlers.add(cb)
      return () => {
        chunkHandlers.delete(cb)
      }
    },
    onLlmDone: (cb: DoneHandler) => {
      doneHandlers.add(cb)
      return () => {
        doneHandlers.delete(cb)
      }
    },

    onPetState: () => () => {},
    setPetState: async () => {},
    notifySaved: async () => {},
    onPetMute: () => () => {},
    onStoreDirty: () => () => {},
    petDrag: (active: boolean) => {
      // 浏览器演示版没有真实窗口，改为通知页面内的浮宠容器开始/结束拖动
      window.dispatchEvent(new CustomEvent('kanshan:pet-drag', { detail: { active } }))
    },
    petDragTick: () => {},
    petSettings: async () => {},
    petQuit: async () => {},
    petResize: async (mode: 'idle' | 'compact' | 'bubble' | 'chat') => {
      // 同理：窗口尺寸变成页面内浮宠容器的尺寸
      window.dispatchEvent(new CustomEvent('kanshan:pet-resize', { detail: { mode } }))
      return { side: 'right' as const }
    },
    petFocus: async () => {},
    chatDirty: async () => {},
    onPetCmd: () => () => {},
    petDetail: async () => {},
    onMainNav: () => () => {},
    onFocusItem: (cb: (url: string) => void) => {
      focusHandlers.add(cb)
      return () => {
        focusHandlers.delete(cb)
      }
    },
    showMain: async () => {},
    showPet: async () => {},
    hidePet: async () => {},

    openExternal: async (url: string) => {
      window.open(url, '_blank', 'noopener')
    },
    reportError: async (payload: { scope: string; message: string; stack: string }) => {
      console.error(`[${payload.scope}]`, payload.message, payload.stack)
    },

    getConfig: async () => store.config,
    setConfig: async (patch: Record<string, unknown>) => {
      // pet 是嵌套对象，必须并进去而不是整体覆盖，否则换皮肤会把喂食/能量等偏好冲掉
      const prevPet = store.config.pet as Record<string, unknown>
      const nextPet =
        patch.pet && typeof patch.pet === 'object'
          ? { ...prevPet, ...(patch.pet as Record<string, unknown>) }
          : null
      Object.assign(store.config, patch)
      if (nextPet) {
        store.config.pet = nextPet as typeof store.config.pet
        // 浏览器预览没有主进程广播，这里手动通知页面内浮宠
        for (const cb of configListeners) cb(nextPet)
      }
      return store.config
    },
    activateModel: async (id: string) => {
      const models =
        (store.config as unknown as { customModels?: { id: string; baseUrl: string; model: string }[] })
          .customModels ?? []
      const m = models.find((x) => x.id === id)
      if (!m) return false
      Object.assign(store.config, { llm: { provider: 'custom', baseUrl: m.baseUrl, model: m.model } })
      return true
    },
    clearLlmKey: async () => {
      store.config.hasLlmKey = false
      return { ok: true, env: false }
    },
    onConfigChanged: (cb: (pet: Record<string, unknown>) => void) => {
      configListeners.add(cb)
      return () => {
        configListeners.delete(cb)
      }
    },
    petVisible: async () => true,
    testLlm: async () => {
      await delay(700)
      return { ok: true, message: '预览模式：假装连上了（耗时 0.7s）' }
    }
  }

  ;(window as unknown as { api: unknown }).api = api
  // __mock 只作为「浏览器预览」标记：db 层据此跳过 30 分钟缓存
  ;(window as unknown as { __mock: unknown }).__mock = {
    store,
    focus: (url: string) => emit(focusHandlers as never, url)
  }
}

export type { KnowledgeCard }
