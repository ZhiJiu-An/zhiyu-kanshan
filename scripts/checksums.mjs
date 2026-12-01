#!/usr/bin/env node
/**
 * 为 release/ 下的安装包生成 SHA256 校验和，便于分发时验证完整性。
 * 用法：npm run checksums
 * 产出：release/SHA256SUMS.txt（每行「哈希  文件名」）
 */
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const dir = 'release'
const SKIP = new Set(['SHA256SUMS.txt', 'builder-debug.yml', 'builder-effective-config.yaml'])

function sha256(file) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256')
    createReadStream(file)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject)
  })
}

if (!existsSync(dir)) {
  console.error('未找到 release/，请先执行 npm run pack:mac / pack:win')
  process.exit(1)
}

const files = readdirSync(dir)
  .filter((name) => !SKIP.has(name))
  .map((name) => join(dir, name))
  .filter((p) => statSync(p).isFile())
  .filter((p) => /\.(dmg|zip|exe|AppImage|deb|tar\.gz)$/i.test(p))

if (!files.length) {
  console.error('release/ 下没有可校验的安装包')
  process.exit(1)
}

const lines = []
for (const file of files) {
  const digest = await sha256(file)
  const name = file.split('/').pop()
  lines.push(`${digest}  ${name}`)
  console.log(`${digest}  ${name}`)
}

writeFileSync(join(dir, 'SHA256SUMS.txt'), `${lines.join('\n')}\n`, 'utf-8')
console.log(`\n已写入 ${join(dir, 'SHA256SUMS.txt')}`)
