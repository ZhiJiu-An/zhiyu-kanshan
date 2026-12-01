#!/usr/bin/env node
/**
 * 下载当前平台对应的 zhihu-cli 到 tools/zhihu-cli/current/。
 *
 * 用法：npm run setup:cli
 * 数据来源：tools/zhihu-cli/update-cache/manifest.json（base64 编码的官方清单）
 * 流程：解析清单 → 下载归档 → 校验 sha256 → 解压 → 复制可执行文件
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const root = process.cwd()
const manifestPath = join(root, 'tools/zhihu-cli/update-cache/manifest.json')
const currentDir = join(root, 'tools/zhihu-cli/current')

function platformKey() {
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64'
  if (process.platform === 'darwin') return `darwin-${arch}`
  if (process.platform === 'win32') return `windows-${arch}`
  if (process.platform === 'linux') return `linux-${arch}`
  throw new Error(`不支持的平台：${process.platform}`)
}

function readManifest() {
  if (!existsSync(manifestPath)) {
    throw new Error(`缺少清单文件：${manifestPath}\n可先用 zhihu-cli 官方安装器生成一次，或手动下载二进制放到 tools/zhihu-cli/current/`)
  }
  const raw = JSON.parse(readFileSync(manifestPath, 'utf-8'))
  if (!raw?.body) throw new Error('清单文件缺少 body 字段')
  return JSON.parse(Buffer.from(raw.body, 'base64').toString('utf-8'))
}

async function download(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`下载失败：${res.status} ${res.statusText}`)
  return Buffer.from(await res.arrayBuffer())
}

const cli = readManifest()
const version = cli?.cli?.latest_version
const key = platformKey()
const artifact = cli?.cli?.artifacts?.[key]
if (!version || !artifact?.url) throw new Error(`清单里没有 ${key} 的版本信息`)

console.log(`准备 zhihu-cli ${version} (${key})`)
const buf = await download(artifact.url)

const digest = createHash('sha256').update(buf).digest('hex')
if (artifact.sha256 && digest !== artifact.sha256) {
  throw new Error(`校验失败：期望 ${artifact.sha256}，实际 ${digest}`)
}
console.log('sha256 校验通过')

const work = mkdtempSync(join(tmpdir(), 'zhihu-cli-'))
const archive = join(work, artifact.url.split('/').pop() || 'cli.archive')
writeFileSync(archive, buf)

const isZip = archive.endsWith('.zip')
try {
  execFileSync(isZip ? 'unzip' : 'tar', isZip ? ['-qo', archive, '-d', work] : ['-xzf', archive, '-C', work], {
    stdio: 'inherit'
  })
} catch (e) {
  throw new Error(`解压失败（需要系统自带 ${isZip ? 'unzip' : 'tar'}）：${String(e)}`)
}

const name = process.platform === 'win32' ? 'zhihu-cli.exe' : 'zhihu-cli'
function findBinary(dir) {
  for (const entry of readdirSync(dir)) {
    if (entry === name) return join(dir, entry)
  }
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) {
      const hit = findBinary(p)
      if (hit) return hit
    }
  }
  return null
}

const found = findBinary(work)
if (!found) throw new Error(`归档里没找到 ${name}`)

mkdirSync(currentDir, { recursive: true })
copyFileSync(found, join(currentDir, name))
if (process.platform !== 'win32') chmodSync(join(currentDir, name), 0o755)
mkdirSync(join(root, 'tools/zhihu-cli/versions', version), { recursive: true })
copyFileSync(archive, join(root, 'tools/zhihu-cli/versions', version, archive.split('/').pop()))

rmSync(work, { recursive: true, force: true })
console.log(`已安装到 ${join(currentDir, name)}`)
