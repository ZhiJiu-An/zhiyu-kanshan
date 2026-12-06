#!/usr/bin/env node
/**
 * test 打包前置校验：确认构建机上存在 LLM / 知乎密钥与种子备份。
 *
 * 任一项缺失即非零退出，避免产出一个装完不能用、也没有示例数据的安装包。
 * 密钥与种子都不进版本库，只在构建机本地存在。
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const envPath = resolve(root, '.env')
const seedPath = resolve(root, 'data/test-seed/kanshan-backup.json')

/** 极简 .env 解析：只取 KEY=VALUE，兼容 export 前缀与成对引号 */
function parseEnv(text) {
  const out = {}
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m) continue
    let value = m[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    out[m[1]] = value
  }
  return out
}

const problems = []

if (!existsSync(envPath)) {
  problems.push(`缺少 .env：${envPath}`)
} else {
  const env = parseEnv(await readFile(envPath, 'utf8'))
  if (!env.LLM_API_KEY?.trim() && !env.DEEPSEEK_API_KEY?.trim()) {
    problems.push('.env 缺少 LLM Key（LLM_API_KEY 或 DEEPSEEK_API_KEY）')
  }
  if (!env.ZHIHU_ACCESS_SECRET?.trim()) {
    problems.push('.env 缺少 ZHIHU_ACCESS_SECRET')
  }
}

if (!existsSync(seedPath)) {
  problems.push(`缺少种子备份：${seedPath}`)
} else {
  try {
    const parsed = JSON.parse(await readFile(seedPath, 'utf8'))
    if (parsed?.format !== 'kanshan-backup') {
      problems.push(`种子备份 format 不是 kanshan-backup：${seedPath}`)
    }
  } catch (err) {
    problems.push(`种子备份不是合法 JSON：${seedPath}（${String(err)}）`)
  }
}

if (problems.length) {
  console.error('test 打包前置校验失败：')
  for (const p of problems) console.error(` - ${p}`)
  process.exit(1)
}

console.log('test 打包前置校验通过：密钥与种子备份均已就绪。')
