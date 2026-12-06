/**
 * test 安装包的种子数据导入。
 *
 * test 包在资源目录里带一份备份文件（seed/kanshan-backup.json），
 * 首次启动且本地为空时自动导入，让验收人员一打开就能看到知识资产。
 * 正式包与开发环境没有该文件，整个流程等价于空操作。
 */

import { db } from '@/db'
import { applyBackup, parseBackup } from './backup'

/** 种子已处理标记。不进入备份白名单，清空本地数据也不会移除，避免重复灌入。 */
export const SEED_APPLIED_KV_KEY = 'testSeedApplied'

/**
 * 尝试导入内置种子备份。
 *
 * 返回种子里的 prefs（调用方负责合并到本地偏好），以下情况返回 null：
 * - 没有种子文件（正式包 / 开发环境）
 * - 已经导入过（标记存在）
 * - 本地已有知识卡或收藏，写标记后跳过，不覆盖用户数据
 * - 种子解析或写入失败，静默跳过，不阻塞启动
 */
export async function applySeedBackup(): Promise<unknown | null> {
  let raw: unknown
  try {
    raw = await window.api.readSeedBackup()
  } catch {
    return null
  }
  if (!raw) return null

  try {
    if (await db.kv.get(SEED_APPLIED_KV_KEY)) return null

    const [cardCount, readingCount] = await Promise.all([db.cards.count(), db.readingItems.count()])
    if (cardCount > 0 || readingCount > 0) {
      await db.kv.put({ key: SEED_APPLIED_KV_KEY, value: true, at: Date.now() })
      return null
    }

    const parsed = parseBackup(raw)
    await applyBackup(parsed.payload, 'merge')
    await db.kv.put({ key: SEED_APPLIED_KV_KEY, value: true, at: Date.now() })
    return parsed.prefs ?? null
  } catch {
    return null
  }
}
