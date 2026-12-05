/**
 * zhihu-cli 0.6.3 的唯一调用出口。
 * 所有阻塞调用都在这里包成 Promise；流式用 AsyncGenerator 暴露。
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { GlobalSearchItem, SearchItem } from '@shared/types'
import { app } from 'electron'
import { zhihuSecret } from './secrets'

const TIMEOUT_MS = 30_000
/** 直答是长任务，放宽到 120s；超时后强杀子进程 */
const STREAM_TIMEOUT_MS = 120_000

/** search global 的原始条目，字段以 zhihu-cli 0.6.3 实测为准 */
export interface RawGlobalItem {
  Title?: string
  Url?: string
  ContentText?: string
  AuthorityLevel?: string | number
  EditTime?: number
}

export function cliPath(): string {
  const exe = process.platform === 'win32' ? 'zhihu-cli.exe' : 'zhihu-cli'
  const packaged = join(process.resourcesPath, 'zhihu-cli', 'current', exe)
  const local = join(process.cwd(), 'tools', 'zhihu-cli', 'current', exe)
  // 开发态下 app.isPackaged 可能仍为 true（Electron 二进制自身在 Resources 里），
  // 所以按「哪份存在用哪份」兜底，避免 dev 里所有 CLI 调用 ENOENT。
  const order = app.isPackaged ? [packaged, local] : [local, packaged]
  return order.find((p) => existsSync(p)) ?? order[0]
}

interface RunOptions {
  timeoutMs?: number
  stdin?: string
}

/** 跑一条命令，拿到完整 stdout。失败时抛 CliError。 */
export function run(args: string[], opts: RunOptions = {}): Promise<string> {
  const accessSecret = zhihuSecret()
  return new Promise((resolve, reject) => {
    const child = spawn(cliPath(), args, {
      env: { ...process.env, ZHIHU_ACCESS_SECRET: accessSecret },
      stdio: ['pipe', 'pipe', 'pipe']
    })

    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error(`zhihu-cli 超时（${(opts.timeoutMs ?? TIMEOUT_MS) / 1000}s）：${args.join(' ')}`))
    }, opts.timeoutMs ?? TIMEOUT_MS)

    child.stdout.on('data', (d) => (out += d.toString('utf-8')))
    child.stderr.on('data', (d) => (err += d.toString('utf-8')))
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) return reject(new Error(err || `zhihu-cli 退出码 ${code}`))
      resolve(out)
    })

    if (opts.stdin) child.stdin.end(opts.stdin)
    else child.stdin.end()
  })
}

/** 跑一条命令并解析 JSON。CLI 在鉴权失败时会返回 ok:false 而不是非零退出。 */
export async function runJson<T = unknown>(args: string[], opts?: RunOptions): Promise<T> {
  const raw = await run(args, opts)
  const parsed = JSON.parse(raw) as { ok?: boolean; error?: unknown } & T
  if (parsed && parsed.ok === false) {
    throw new Error(`zhihu-cli 失败：${JSON.stringify(parsed.error)}`)
  }
  return parsed
}

/** 从 URL 取站点名，去掉 www. 前缀；解析失败返回空字符串 */
function siteNameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}

/** 把全网原始条目适配成渲染层统一结构，缺字段就留空 */
export function normalizeGlobalItems(items: RawGlobalItem[]): GlobalSearchItem[] {
  return items
    .filter((it) => !!it.Title && !!it.Url && /^https?:\/\//i.test(it.Url))
    .map((it) => {
      const url = String(it.Url)
      const summary = String(it.ContentText ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200)
      const authority =
        it.AuthorityLevel === undefined || it.AuthorityLevel === '' ? NaN : Number(it.AuthorityLevel)
      const publishTime = it.EditTime ? new Date(it.EditTime * 1000).toISOString() : undefined
      return {
        Title: String(it.Title),
        Url: url,
        Summary: summary,
        SiteName: siteNameOf(url),
        ...(Number.isFinite(authority) ? { Authority: authority } : {}),
        ...(publishTime ? { PublishTime: publishTime } : {})
      }
    })
}

/** 知乎站内搜索 */
export async function searchZhihu(query: string, count: number): Promise<SearchItem[]> {
  const n = Math.min(Math.max(count, 1), 10)
  const res = await runJson<{ Data: { Items: SearchItem[] } }>([
    'search',
    'zhihu',
    '--query',
    query,
    '--count',
    String(n)
  ])
  return res.Data?.Items ?? []
}

/** 全网搜索：主进程是唯一读原始字段的地方 */
export async function searchGlobal(query: string, count: number): Promise<GlobalSearchItem[]> {
  const n = Math.min(Math.max(count, 1), 20)
  const res = await runJson<{ Data: { Items: RawGlobalItem[] } }>([
    'search',
    'global',
    '--query',
    query,
    '--count',
    String(n)
  ])
  return normalizeGlobalItems(res.Data?.Items ?? [])
}

/** 直答流式：逐块 yield 纯文本。CLI 侧用 --stream --output text。 */
export async function* answerStream(query: string, model: string): AsyncGenerator<string> {
  const accessSecret = zhihuSecret()
  const child = spawn(
    cliPath(),
    ['answer', '--query', query, '--model', model, '--stream', '--output', 'text'],
    {
      env: { ...process.env, ZHIHU_ACCESS_SECRET: accessSecret },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  )

  let stderr = ''
  child.stderr.on('data', (d) => (stderr += d.toString('utf-8')))

  // 结果统一收在这里，避免 error 与 close 都 reject 导致重复上报
  let spawnError: Error | null = null
  let timedOut = false
  let exitCode: number | null = null
  let ended = false
  let timer: ReturnType<typeof setTimeout>
  const closed = new Promise<void>((resolve) => {
    const finish = () => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      resolve()
    }
    timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, STREAM_TIMEOUT_MS)
    child.on('error', (e) => {
      spawnError = e
      finish()
    })
    child.on('close', (code) => {
      exitCode = code
      finish()
    })
  })

  try {
    for await (const chunk of child.stdout) {
      yield (chunk as Buffer).toString('utf-8')
    }
  } finally {
    // 消费方提前停止时主动结束子进程；正常退出时进程已经结束
    if (!ended) child.kill()
  }

  await closed
  if (spawnError) throw spawnError
  if (timedOut) throw new Error(`zhihu-cli 直答超时（${STREAM_TIMEOUT_MS / 1000}s）：${query}`)
  // stderr 为空时也要报错，否则异常退出会被当成正常结束
  if (exitCode !== 0) throw new Error(stderr || `zhihu-cli 退出码 ${exitCode}`)
}
