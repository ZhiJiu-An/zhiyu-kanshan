import { spawn } from 'node:child_process'
import type { ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { loadEnvFile } from './src/main/env'
import { createTtlCache } from './src/shared/ttlCache'

// 与主进程共用同一份 .env，浏览器预览也能读到知乎密钥与模型配置
loadEnvFile()

/**
 * 纯浏览器预览配置：只跑前端（渲染层），不需要 Electron。
 * 启动：pnpm dev:ui（或 npx vite --config vite.config.ui.ts）
 *
 * 主窗口：http://localhost:5174/index.html
 * 桌宠：  http://localhost:5174/pet.html
 *
 * 热榜 / 知乎搜索 / 额度 由下面的 devApi 中间件直接调 zhihu-cli，
 * 浏览器里拿到的就是真实数据，不再有静态假数据。
 */

const CLI = join(
  process.cwd(),
  'tools',
  'zhihu-cli',
  'current',
  process.platform === 'win32' ? 'zhihu-cli.exe' : 'zhihu-cli'
)

/** 与主进程一致：只从 .env 读取知乎 Access Secret */
function accessSecret(): string {
  return process.env.ZHIHU_ACCESS_SECRET?.trim() ?? ''
}

interface RawGlobal {
  Title?: string
  Url?: string
  ContentText?: string
  AuthorityLevel?: string | number
  EditTime?: number
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

/** 全网结果在主进程里会做一层归一化，预览沿用同一套字段 */
function normalizeGlobal(items: RawGlobal[]) {
  return items
    .filter((it) => !!it.Title && !!it.Url && /^https?:\/\//i.test(it.Url))
    .map((it) => {
      const url = String(it.Url)
      const authority =
        it.AuthorityLevel === undefined || it.AuthorityLevel === '' ? NaN : Number(it.AuthorityLevel)
      return {
        Title: String(it.Title),
        Url: url,
        Summary: String(it.ContentText ?? '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 200),
        SiteName: hostOf(url),
        ...(Number.isFinite(authority) ? { Authority: authority } : {}),
        ...(it.EditTime ? { PublishTime: new Date(it.EditTime * 1000).toISOString() } : {})
      }
    })
}

function runCli(args: string[]): Promise<unknown> {
  const secret = accessSecret()
  if (!secret)
    return Promise.reject(new Error('没找到知乎 Access Secret，请在项目根 .env 设置 ZHIHU_ACCESS_SECRET'))

  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(CLI, args, {
      env: { ...process.env, ZHIHU_ACCESS_SECRET: secret },
      stdio: ['ignore', 'pipe', 'pipe']
    })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      rejectPromise(new Error(`zhihu-cli 超时：${args.join(' ')}`))
    }, 30_000)

    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf-8')))
    child.stderr.on('data', (d: Buffer) => (err += d.toString('utf-8')))
    child.on('error', (e) => {
      clearTimeout(timer)
      rejectPromise(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) return rejectPromise(new Error(err || `zhihu-cli 退出码 ${code}`))
      try {
        const parsed = JSON.parse(out) as { ok?: boolean; error?: unknown }
        if (parsed.ok === false) return rejectPromise(new Error(JSON.stringify(parsed.error)))
        resolvePromise(parsed)
      } catch (e) {
        rejectPromise(new Error(`zhihu-cli 返回的不是 JSON：${(e as Error).message}`))
      }
    })
  })
}

/** 直答：把 zhihu-cli 的 stdout 原样流回浏览器；失败且未开始输出时返回 500 JSON */
function streamAnswer(query: string, model: string, res: ServerResponse) {
  const secret = accessSecret()
  if (!secret) {
    res.statusCode = 500
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: '没找到知乎 Access Secret，请在项目根 .env 设置 ZHIHU_ACCESS_SECRET' }))
    return
  }
  if (!query.trim()) {
    res.statusCode = 400
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.end(JSON.stringify({ error: '缺少 query' }))
    return
  }

  const child = spawn(CLI, ['answer', '--query', query, '--model', model, '--stream', '--output', 'text'], {
    env: { ...process.env, ZHIHU_ACCESS_SECRET: secret },
    stdio: ['ignore', 'pipe', 'pipe']
  })

  let started = false
  let err = ''
  const start = () => {
    if (started) return
    started = true
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no'
    })
  }

  child.stderr.on('data', (d: Buffer) => (err += d.toString('utf-8')))
  child.stdout.on('data', (d: Buffer) => {
    start()
    res.write(d)
  })
  child.on('error', (e) => (err = e.message))
  child.on('close', (code) => {
    if (!started) {
      res.statusCode = 500
      res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify({ error: err || `zhihu-cli 退出码 ${code}` }))
      return
    }
    if (code !== 0) res.write(`\n\n[错误] ${err || `zhihu-cli 退出码 ${code}`}`)
    res.end()
  })
  // 浏览器取消 / 关闭页面时杀掉子进程
  res.on('close', () => {
    if (!child.killed) child.kill('SIGKILL')
  })
}

/** 仅 dev 生效：把浏览器的 window.api 请求转给真实的 zhihu-cli */
function devApi(): Plugin {
  return {
    name: 'kanshan-dev-api',
    apply: 'serve',
    configureServer(server) {
      // 进程内缓存：热榜 30 分钟、搜索 5 分钟，只缓存成功响应
      const hotCache = createTtlCache<unknown[]>(30 * 60_000)
      const searchCache = createTtlCache<unknown[]>(5 * 60_000)
      server.middlewares.use('/__api', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        const route = url.pathname.replace(/^\//, '')
        const q = url.searchParams

        const reply = (status: number, body: unknown) => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        }

        // 直答是流式响应，单独处理
        if (route === 'answer') {
          streamAnswer(q.get('query') ?? '', q.get('model') || 'zhida-fast-1p5', res)
          return
        }

        const job = (async () => {
          if (route === 'hot') {
            const limit = Math.min(Math.max(Number(q.get('limit')) || 30, 1), 30)
            // 30 分钟内复用同一份热榜，刷新页面不再消耗真实额度
            const { value, at } = await hotCache.get('hot', async () => {
              const data = (await runCli(['hot', '--limit', '30'])) as { Data?: { Items?: unknown[] } }
              return data.Data?.Items ?? []
            })
            return { items: value.slice(0, limit), demo: false, reason: '', fetchedAt: at }
          }
          if (route === 'search') {
            const scope = q.get('scope') === 'global' ? 'global' : 'zhihu'
            const query = q.get('query') ?? ''
            const count = Math.min(Math.max(Number(q.get('count')) || 10, 1), scope === 'global' ? 20 : 10)
            const items = await searchCache.get(`${scope}:${query}:${count}`, async () => {
              const data = (await runCli(['search', scope, '--query', query, '--count', String(count)])) as {
                Data?: { Items?: unknown[] }
              }
              const raw = data.Data?.Items ?? []
              return scope === 'global' ? normalizeGlobal(raw as RawGlobal[]) : raw
            })
            return { items: items.value, demo: false, reason: '', fetchedAt: items.at }
          }
          if (route === 'quota') {
            const data = (await runCli(['quota'])) as { Data?: unknown }
            return data.Data ?? []
          }
          if (route === 'favorites') {
            // 收藏变动不频繁，沿用 5 分钟缓存省额度；与主进程同样按 limit 截取
            const limit = Math.min(Math.max(Number(q.get('limit')) || 20, 1), 50)
            const items = await searchCache.get(`favorites:${limit}`, async () => {
              const data = (await runCli(['me', 'favorites', 'recent', '--limit', String(limit)])) as {
                Data?: { Items?: unknown[] }
              }
              return data.Data?.Items ?? []
            })
            return { items: items.value, demo: false, reason: '' }
          }
          throw new Error(`未知接口 /__api/${route}`)
        })()

        job.then(
          (body) => reply(200, body),
          (e: unknown) => reply(500, { error: e instanceof Error ? e.message : String(e) })
        )
      })
    }
  }
}

export default defineConfig({
  root: 'src/renderer',
  base: './',
  resolve: {
    alias: {
      '@': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  plugins: [react(), tailwindcss(), devApi()],
  server: { port: 5174, strictPort: false },
  build: {
    outDir: resolve('dist-ui'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: resolve('src/renderer/index.html'),
        pet: resolve('src/renderer/pet.html')
      }
    }
  }
})
