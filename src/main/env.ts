import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 读取指定位置的 .env 文件，写入 process.env。
 * 已存在的环境变量优先，不会被文件覆盖；文件缺失时静默跳过。
 * 密钥的定位与集中读取由 src/main/secrets.ts 负责。
 */
export function loadEnvFile(file = resolve(process.cwd(), '.env')): void {
  if (!existsSync(file)) return
  let text = ''
  try {
    text = readFileSync(file, 'utf-8')
  } catch {
    return
  }
  for (const line of text.split(/\r?\n/)) {
    const matched = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!matched) continue
    const [, key, raw] = matched
    if (process.env[key] !== undefined) continue
    const value = raw.trim().replace(/^(['"])(.*)\1$/, '$2')
    process.env[key] = value
  }
}
