import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ipc } from '@shared/contracts'
import { isPetSizeMode } from '@shared/petLayout'
import { topicOf } from '@shared/topics'
import { createTtlCache } from '@shared/ttlCache'
import type { FavoriteFolder, FavoriteItem, HotItem, QuotaItem } from '@shared/types'
import { app, BrowserWindow, ipcMain } from 'electron'
import { z } from 'zod'
import { classify } from './classify'
import { loadConfig, saveConfig } from './config'
import { fixtureAnswer, fixtureFavorites, fixtureGlobal, fixtureHot, fixtureSearch } from './fixtures'
import { openExternalSafe } from './links'
import { chatStream, LlmError } from './llm'
import { log } from './logger'
import {
  AnswerArgs,
  ClassifyArgs,
  ConfigPatch,
  HotArgs,
  LlmCancelArgs,
  LlmChatArgs,
  SearchArgs
} from './schemas'
import {
  clearLlmApiKey,
  envLlmKey,
  hasLlmApiKey,
  hasZhihuSecret,
  modelApiKey,
  resolveLlmKey,
  setLlmApiKey,
  setModelApiKey,
  setZhihuSecret
} from './secrets'
import {
  beginPetDrag,
  broadcastPetConfig,
  createPetWindow,
  endPetDrag,
  focusMain,
  getMainWindow,
  getPetWindow,
  markQuitting,
  resizePet,
  tickPetDrag
} from './windows'
import { answerStream, cliPath, runJson, searchGlobal, searchZhihu } from './zhihu-cli'

const DEMO_HINT = '【演示模式】使用本地快照，未调用真实接口'
const CHAT_DEMO = `${DEMO_HINT}\n\n我现在只能本地示例回答。在设置里配置模型后，这里会换成模型逐字返回的内容。`
/** 热榜 30 分钟一刷；多个窗口共享同一份缓存，30 分钟内只打一次上游 */
const HOT_TTL = 30 * 60_000

export function registerIpc(): void {
  const hotCache = createTtlCache<HotItem[]>(HOT_TTL)
  /** 正在生成的聊天请求：llm:cancel 按 requestId 取出来中止 */
  const llmStreams = new Map<string, AbortController>()
  /**
   * 热榜：真实接口优先，失败（额度用尽 / 未授权 / 断网）时用本地快照兜底，
   * 保证界面永远有内容可看，同时把真实原因带回渲染层。
   * 成功结果进主进程缓存，响应带 fetchedAt 供界面展示「更新于」。
   */
  ipcMain.handle(ipc.hot, async (_e, raw) => {
    const { limit } = HotArgs.parse(raw)
    if (loadConfig().demoMode)
      return {
        items: tagTopics(fixtureHot().slice(0, limit)),
        demo: true,
        reason: '演示模式已开启',
        fetchedAt: Date.now()
      }
    try {
      // 一律按上限取，缓存一次后按 limit 截取，避免不同 limit 打出多次请求
      const { value, at } = await hotCache.get('hot', async () => {
        const res = await runJson<{ Data: { Items: HotItem[] } }>(['hot', '--limit', '30'])
        return res.Data.Items
      })
      return { items: tagTopics(value.slice(0, limit)), demo: false, reason: '', fetchedAt: at }
    } catch (err) {
      log.warn('hot', `真实接口失败，改用本地快照：${String(err)}（CLI: ${cliPath()}）`)
      return {
        items: tagTopics(fixtureHot().slice(0, limit)),
        demo: true,
        reason: String(err),
        fetchedAt: Date.now()
      }
    }
  })

  /**
   * 搜索：scope 决定知乎站内还是全网。两套接口共用降级逻辑，
   * 失败时都回落到本地快照，保证演示链路不中断。
   */
  ipcMain.handle(ipc.search, async (_e, raw) => {
    const { query, count, scope } = SearchArgs.parse(raw)
    const global = scope === 'global'
    const n = global ? Math.min(count, 20) : Math.min(count, 10)
    const fallback = () =>
      global ? tagTopics(fixtureGlobal().slice(0, n)) : tagTopics(fixtureSearch().slice(0, n))
    if (loadConfig().demoMode) return { items: fallback(), demo: true, reason: '演示模式已开启', scope }
    try {
      if (global) {
        const items = await searchGlobal(query, n)
        return { items: tagTopics(items), demo: false, reason: '', scope }
      }
      const items = await searchZhihu(query, n)
      return { items: tagTopics(items), demo: false, reason: '', scope }
    } catch (err) {
      log.warn('search', `真实接口失败，改用本地快照：${String(err)}`)
      return { items: fallback(), demo: true, reason: String(err), scope }
    }
  })

  ipcMain.handle(ipc.favorites, async (_e, limit = 20) => {
    if (loadConfig().demoMode)
      return { items: fixtureFavorites().slice(0, limit), demo: true, reason: '演示模式已开启' }
    try {
      const res = await runJson<{ Data: { Items: FavoriteItem[] } }>([
        'me',
        'favorites',
        'recent',
        '--limit',
        String(limit)
      ])
      return { items: res.Data.Items, demo: false, reason: '' }
    } catch (err) {
      return { items: fixtureFavorites().slice(0, limit), demo: true, reason: String(err) }
    }
  })

  /**
   * 知乎收藏优先走账号收藏夹：先取收藏夹列表，再按 UrlToken 逐个取内容。
   * 失败时返回空数组与原因，由渲染层决定是否回退到最近收藏 + 本地归类。
   */
  ipcMain.handle(ipc.favoritesLists, async (_e, limit = 50) => {
    if (loadConfig().demoMode) return { folders: [], demo: true, reason: '演示模式已开启' }
    try {
      const n = Math.min(Math.max(Number(limit) || 50, 1), 50)
      const res = await runJson<{ Data: { Items: FavoriteFolder[] } }>([
        'me',
        'favorites',
        'lists',
        '--limit',
        String(n)
      ])
      return { folders: res.Data.Items ?? [], demo: false, reason: '' }
    } catch (err) {
      return { folders: [], demo: true, reason: String(err) }
    }
  })

  ipcMain.handle(ipc.favoritesItems, async (_e, raw) => {
    const { urlToken, limit } = z
      .object({
        urlToken: z.number().int().positive(),
        limit: z.number().int().min(1).max(50).default(50)
      })
      .parse(raw)
    if (loadConfig().demoMode) return { items: [], demo: true, reason: '演示模式已开启' }
    try {
      const res = await runJson<{ Data: { Items: FavoriteItem[] } }>([
        'me',
        'favorites',
        'items',
        '--url-token',
        String(urlToken),
        '--limit',
        String(limit)
      ])
      return { items: res.Data.Items ?? [], demo: false, reason: '' }
    } catch (err) {
      return { items: [], demo: true, reason: String(err) }
    }
  })

  ipcMain.handle(ipc.quota, async () => {
    const res = await runJson<{ Data: QuotaItem[] }>(['quota'])
    return res.Data
  })

  ipcMain.handle(ipc.classify, async (_e, raw) => {
    const { title, text } = ClassifyArgs.parse(raw)
    return classify(title, text)
  })

  /**
   * 聊天：流式回推。密钥只在主进程，渲染层按 requestId 收增量。
   * 返回值在流结束后才 resolve，错误原因一并带回去。
   */
  ipcMain.handle(ipc.llmChat, async (event, raw) => {
    const { requestId, messages } = LlmChatArgs.parse(raw)
    const wc = event.sender
    const send = (channel: string, payload: unknown) => {
      if (!wc.isDestroyed()) wc.send(channel, payload)
    }

    if (loadConfig().demoMode) {
      for (const piece of chunk(CHAT_DEMO, 8)) {
        send(ipc.llmChunk, { requestId, chunk: piece })
        await sleep(12)
      }
      send(ipc.llmDone, { requestId })
      return { ok: true, demo: true }
    }

    const ctrl = new AbortController()
    llmStreams.set(requestId, ctrl)
    try {
      for await (const piece of chatStream(messages, { signal: ctrl.signal })) {
        send(ipc.llmChunk, { requestId, chunk: piece })
      }
      send(ipc.llmDone, { requestId })
      return { ok: true }
    } catch (err) {
      // 用户点了停止：内容保留，不当作错误
      if (ctrl.signal.aborted) {
        send(ipc.llmDone, { requestId })
        return { ok: true, stopped: true }
      }
      const kind = err instanceof LlmError ? err.kind : 'error'
      const message = err instanceof Error ? err.message : String(err)
      send(ipc.llmDone, { requestId, error: message, kind })
      return { ok: false, error: message, kind }
    } finally {
      llmStreams.delete(requestId)
    }
  })

  ipcMain.handle(ipc.llmCancel, (_e, raw) => {
    const { requestId } = LlmCancelArgs.parse(raw)
    llmStreams.get(requestId)?.abort()
    llmStreams.delete(requestId)
    return true
  })

  /** 直答：流式回推。额度有限（100 次/天），调用前由渲染层做额度守卫。 */
  ipcMain.handle(ipc.answer, async (event, raw) => {
    const { query, model, requestId } = AnswerArgs.parse(raw)
    // 只记长度与是否带上下文，不记内容：用于排查 Windows 端追问丢上文的问题
    log.info('answer', `${query.length} 字 · 含上文=${query.includes('上一轮对话') ? '是' : '否'} · ${model}`)
    const wc = event.sender
    const send = (channel: string, payload: unknown) => {
      if (!wc.isDestroyed()) wc.send(channel, payload)
    }
    const pet = getPetWindow()
    const petState = (state: 'thinking' | 'idle') => {
      if (pet && !pet.isDestroyed()) pet.webContents.send(ipc.petState, state)
    }
    petState('thinking')

    if (loadConfig().demoMode) {
      const text = `${DEMO_HINT}\n\n${fixtureAnswer()}`
      for (const piece of chunk(text, 18)) {
        send(ipc.answerChunk, { requestId, chunk: piece })
        await sleep(18)
      }
      send(ipc.answerDone, { requestId })
      petState('idle')
      return { ok: true, demo: true }
    }

    try {
      for await (const piece of answerStream(query, model)) {
        send(ipc.answerChunk, { requestId, chunk: piece })
      }
      send(ipc.answerDone, { requestId })
      return { ok: true, demo: false }
    } catch (err) {
      log.warn('answer', `直答失败：${String(err)}`)
      send(ipc.answerDone, { requestId, error: String(err) })
      return { ok: false, error: String(err) }
    } finally {
      petState('idle')
    }
  })

  ipcMain.handle(ipc.mainShow, () => focusMain())
  ipcMain.handle(ipc.petShow, () => createPetWindow().showInactive())
  ipcMain.handle(ipc.petHide, () => getPetWindow()?.hide())
  ipcMain.handle(ipc.petVisible, () => !!getPetWindow()?.isVisible())

  /** 渲染层上报的未捕获异常，统一落到主进程日志 */
  ipcMain.handle(ipc.rendererError, (_e, raw) => {
    const { scope, message, stack } = z
      .object({ scope: z.string(), message: z.string(), stack: z.string() })
      .parse(raw)
    log.error(`renderer:${scope}`, message, stack)
    return true
  })

  /** 只允许打开 http(s) 链接，防止渲染层借 shell 执行别的协议 */
  ipcMain.handle(ipc.openExternal, async (_e, raw) => {
    const url = z.string().url().parse(raw)
    const ok = await openExternalSafe(url)
    if (!ok) throw new Error('只允许打开 http(s) 链接')
    return true
  })

  /** test 包内置的种子备份：开发环境与正式包没有该文件，返回 null 即可 */
  ipcMain.handle(ipc.seedBackup, async () => {
    try {
      const file = join(process.resourcesPath, 'seed', 'kanshan-backup.json')
      return JSON.parse(await readFile(file, 'utf8')) as unknown
    } catch {
      return null
    }
  })

  ipcMain.handle('config:get', () => {
    const c = loadConfig()
    return {
      demoMode: c.demoMode,
      hasSecret: hasZhihuSecret(),
      hasLlmKey: Boolean(resolveLlmKey(c.llm, c.customModels)) || hasLlmApiKey(c.llm.provider),
      pet: { ...c.pet },
      llm: { provider: c.llm.provider, baseUrl: c.llm.baseUrl, model: c.llm.model },
      customModels: c.customModels.map((m) => ({
        id: m.id,
        label: m.label,
        baseUrl: m.baseUrl,
        model: m.model,
        hasKey: Boolean(modelApiKey(m.id) || hasLlmApiKey('custom'))
      }))
    }
  })

  /** 测试模型端点：能列出模型或能完成一次极短对话，就算通；Key 优先用本次输入，否则取 .env */
  ipcMain.handle(ipc.llmTest, async (_e, raw) => {
    const parsed = ConfigPatch.parse(raw ?? {})
    const { llm: savedLlm, customModels } = loadConfig()
    const llm = { ...savedLlm, ...(parsed.llm ?? {}) }
    const typed = parsed.llm?.apiKey?.trim() ?? ''
    const apiKey = typed || resolveLlmKey(llm, customModels)
    const keyHint = typed ? ' · 使用本次输入的 Key' : apiKey ? ' · 使用 .env 中的 Key' : ' · 未找到 Key'
    const base = llm.baseUrl.replace(/\/+$/, '')
    if (!base) return { ok: false, message: '没填 Base URL' }
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (apiKey) headers.authorization = `Bearer ${apiKey}`
    const t0 = Date.now()
    try {
      const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(8000) })
      if (res.ok) {
        const j = (await res.json()) as { data?: { id: string }[] }
        const n = j.data?.length ?? 0
        const hit = j.data?.some((m) => m.id === llm.model)
        return {
          ok: true,
          message: `连通（${Date.now() - t0}ms）· 接口返回 ${n} 个可用模型${hit ? ` · 含 ${llm.model}` : ` · 未见 ${llm.model}`}${keyHint}`
        }
      }
    } catch {
      /* /models 不通就退回发一条最小对话 */
    }
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: llm.model,
          max_tokens: 8,
          messages: [{ role: 'user', content: '回复 ok' }]
        }),
        signal: AbortSignal.timeout(llm.provider === 'ollama' ? 30000 : 12000)
      })
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` }
      return { ok: true, message: `对话可用（${Date.now() - t0}ms）${keyHint}` }
    } catch (err) {
      return { ok: false, message: String(err).slice(0, 120) }
    }
  })

  ipcMain.handle('config:set', (_e, raw) => {
    const patch = ConfigPatch.parse(raw)

    // 密钥只在主进程写回 .env；config.json 只留端点与偏好
    if (patch.accessSecret?.trim()) setZhihuSecret(patch.accessSecret.trim())
    if (patch.llm?.apiKey?.trim()) setLlmApiKey(patch.llm.apiKey.trim())
    const removedModelIds = patch.customModels
      ? loadConfig().customModels.filter((m) => !patch.customModels?.some((x) => x.id === m.id))
      : []
    if (patch.customModels) {
      for (const m of patch.customModels) {
        if (m.apiKey?.trim()) setModelApiKey(m.id, m.apiKey.trim())
      }
    }
    // 删掉自定义模型时把它的 Key 一起清掉，不留无主的密文
    for (const m of removedModelIds) setModelApiKey(m.id, '')

    saveConfig({
      demoMode: patch.demoMode,
      pet: patch.pet,
      llm: patch.llm
        ? {
            provider: patch.llm.provider,
            baseUrl: patch.llm.baseUrl,
            model: patch.llm.model
          }
        : undefined,
      customModels: patch.customModels?.map((m) => ({
        id: m.id,
        label: m.label,
        baseUrl: m.baseUrl,
        model: m.model
      }))
    })
    broadcastPetConfig()
    return true
  })

  /** 清除本机保存的模型 Key；.env 里的变量不归应用管，只把结果告诉渲染层 */
  ipcMain.handle(ipc.clearLlmKey, () => {
    clearLlmApiKey()
    const provider = loadConfig().llm.provider
    return { ok: true, env: Boolean(envLlmKey(provider)) }
  })

  /** 切换一条已保存的自定义模型（密钥统一来自 .env） */
  ipcMain.handle(ipc.activateModel, (_e, raw) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(raw)
    const m = loadConfig().customModels.find((x) => x.id === id)
    if (!m) return false
    saveConfig({
      llm: {
        provider: 'custom',
        baseUrl: m.baseUrl,
        model: m.model
      }
    })
    return true
  })

  /**
   * 桌宠拖拽：渲染层用 requestAnimationFrame 驱动每一帧，主进程按光标算位移，
   * 既保持主进程权威，又避免固定 16ms 定时器与高刷屏不同步。
   */
  ipcMain.on(ipc.petDrag, (_e, on: boolean) => {
    if (on) beginPetDrag()
    else endPetDrag()
  })
  ipcMain.on(ipc.petDragTick, () => tickPetDrag())

  /** 右键菜单已在渲染层自绘，主进程只处理需要跨窗口的动作 */
  ipcMain.handle(ipc.petSettings, () => {
    focusMain()
    getMainWindow()?.webContents.send(ipc.mainNav, 'settings')
    return true
  })
  ipcMain.handle(ipc.petQuit, () => {
    markQuitting()
    app.quit()
    return true
  })

  /** 气泡展开/收起时调整窗口大小，并告诉渲染层形象该靠哪一边 */
  ipcMain.handle(ipc.petResize, (_e, mode: unknown) => resizePet(isPetSizeMode(mode) ? mode : 'idle'))

  /** 聊天面板打开：把桌宠窗口置前，输入框才能直接接收键盘 */
  ipcMain.handle(ipc.petFocus, () => {
    const win = getPetWindow()
    if (!win || win.isDestroyed()) return false
    win.show()
    win.focus()
    return true
  })

  /** 桌宠与主窗口共享同一份库：任一侧写入后广播，所有窗口都即时刷新 */
  const broadcastStoreDirty = () => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (!w.isDestroyed()) w.webContents.send(ipc.storeDirty)
    }
  }

  /** 桌宠里聊完一轮：让主窗口重新读当前会话 */
  ipcMain.handle(ipc.chatDirty, () => {
    broadcastStoreDirty()
    return true
  })

  /** 桌宠里点「详情」：叫出主窗口并定位这一条 */
  ipcMain.handle(ipc.petDetail, (_e, url: string) => {
    const u = z.string().url().parse(url)
    focusMain()
    getMainWindow()?.webContents.send(ipc.focusItem, u)
    return true
  })

  // 桌宠在气泡里存了卡：通知主窗口重新读库
  ipcMain.handle(ipc.petSaved, () => {
    broadcastStoreDirty()
    return true
  })

  ipcMain.handle(ipc.petState, (e, state) => {
    for (const w of BrowserWindow.getAllWindows()) {
      if (w.id !== e.sender.id && !w.isDestroyed()) w.webContents.send(ipc.petState, state)
    }
  })
}

/** 给条目补一个本地内容分类，发现页据此筛选（纯本地，不调接口） */
function tagTopics<T extends { Title: string; Summary?: string; ContentText?: string }>(
  items: T[]
): (T & { topic: string })[] {
  return items.map((it) => ({
    ...it,
    topic: topicOf(it.Title, String(it.Summary ?? it.ContentText ?? ''))
  }))
}

function chunk(s: string, size: number): string[] {
  const out: string[] = []
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size))
  return out
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
