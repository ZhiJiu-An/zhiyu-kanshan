/**
 * 预置快照。额度只有 2 次/天，演示主路径必须能脱网跑完。
 * 数据来自真实接口（见 data/fixtures），字段与线上一致。
 */

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FavoriteItem, GlobalSearchItem, HotItem, SearchItem } from '@shared/types'
import { app } from 'electron'
import { normalizeGlobalItems, type RawGlobalItem } from './zhihu-cli'

function dir(): string {
  const packaged = join(process.resourcesPath, 'fixtures')
  const local = join(process.cwd(), 'data', 'fixtures')
  return (app.isPackaged ? [packaged, local] : [local, packaged]).find((p) => existsSync(p)) ?? local
}

function read<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(join(dir(), file), 'utf-8')) as T
  } catch {
    return fallback
  }
}

export function fixtureHot(): HotItem[] {
  return read<{ Data: { Items: HotItem[] } }>('hot.json', { Data: { Items: [] } }).Data.Items
}
export function fixtureSearch(): SearchItem[] {
  return read<{ Data: { Items: SearchItem[] } }>('search.json', { Data: { Items: [] } }).Data.Items
}
export function fixtureGlobal(): GlobalSearchItem[] {
  const raw = read<{ Data: { Items: RawGlobalItem[] } }>('global.json', { Data: { Items: [] } })
  return normalizeGlobalItems(raw.Data.Items)
}
export function fixtureFavorites(): FavoriteItem[] {
  return read<{ Data: { Items: FavoriteItem[] } }>('favorites.json', { Data: { Items: [] } }).Data.Items
}
export function fixtureAnswer(): string {
  try {
    return readFileSync(join(dir(), 'answer.txt'), 'utf-8')
  } catch {
    return '（预置回答缺失）'
  }
}
