import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'

/**
 * 主进程日志：只落一份滚动文件，便于用户反馈问题时定位。
 * 位置：<userData>/logs/main.log，超过 2MB 后转存为 main.1.log。
 */
const MAX_BYTES = 2 * 1024 * 1024

let logDir: string | null = null

function file(): string {
  if (!logDir) logDir = join(app.getPath('userData'), 'logs')
  return join(logDir, 'main.log')
}

function rotate(target: string) {
  try {
    if (!existsSync(target)) return
    if (statSync(target).size < MAX_BYTES) return
    renameSync(target, target.replace(/main\.log$/, 'main.1.log'))
  } catch {
    /* 轮转失败不影响写入 */
  }
}

function write(level: 'INFO' | 'WARN' | 'ERROR', scope: string, args: unknown[]) {
  const text = args
    .map((a) => {
      if (typeof a === 'string') return a
      if (a instanceof Error) return `${a.name}: ${a.message}\n${a.stack ?? ''}`
      try {
        return JSON.stringify(a)
      } catch {
        return String(a)
      }
    })
    .join(' ')
  const line = `${new Date().toISOString()} [${level}] [${scope}] ${text}\n`
  try {
    const target = file()
    mkdirSync(join(target, '..'), { recursive: true })
    rotate(target)
    appendFileSync(target, line, 'utf-8')
  } catch {
    /* 日志目录不可写时只打控制台 */
  }
  if (level === 'ERROR') console.error(line.trimEnd())
  else console.log(line.trimEnd())
}

export const log = {
  info: (scope: string, ...args: unknown[]) => write('INFO', scope, args),
  warn: (scope: string, ...args: unknown[]) => write('WARN', scope, args),
  error: (scope: string, ...args: unknown[]) => write('ERROR', scope, args),
  /** 日志文件绝对路径，用于提示用户去查看 */
  path: () => {
    try {
      return file()
    } catch {
      return ''
    }
  }
}
