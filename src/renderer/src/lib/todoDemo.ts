/**
 * 演示模式的示例待办。
 *
 * 只在演示模式开启时写入，条目带 `source: 'demo'` 标记；关闭演示模式时
 * 只清理这些示例，用户自己添加的待办一条不动。
 *
 * 写入按「当天是否已有演示条目」判重，重复开关不会叠加。
 */
import type { TodoItem } from '@shared/types'
import { db } from '@/db'
import { createTodo, nextOrder, todayKey } from '@/lib/todo'

const DEMO_TITLES = ['把收藏夹里放了很久的一篇读完', '给今天读到的内容写一句结论', '整理本周的知识卡归类']

/** 当天是否已有演示条目：用于保证重复开关演示模式不会叠加 */
export function hasDemoTodos(items: TodoItem[]): boolean {
  return items.some((t) => t.source === 'demo')
}

/** 生成演示条目：id 按日期固定，重复写入不会产生重复行 */
export function buildDemoTodos(now: number, baseOrder: number, day: string): TodoItem[] {
  return DEMO_TITLES.map((title, i) => ({
    ...createTodo(title, now + i, baseOrder + (i + 1) * 1024),
    id: `demo-${day}-${i + 1}`,
    source: 'demo'
  }))
}

/** 写入演示待办；已存在当天演示条目时直接返回 */
export async function seedDemoTodos(now: number = Date.now()): Promise<void> {
  const day = todayKey(now)
  const existing = await db.todos.where('day').equals(day).toArray()
  if (hasDemoTodos(existing)) return
  await db.todos.bulkPut(buildDemoTodos(now, nextOrder(existing), day))
}

/** 清理所有演示待办（不限当天）；用户条目不受影响 */
export async function clearDemoTodos(): Promise<void> {
  const all = await db.todos.toArray()
  const ids = all.filter((t) => t.source === 'demo').map((t) => t.id)
  if (ids.length) await db.todos.bulkDelete(ids)
}

/** 演示模式开关切换后调用，按目标状态写入或清理 */
export async function applyDemoTodos(enabled: boolean, now: number = Date.now()): Promise<void> {
  if (enabled) await seedDemoTodos(now)
  else await clearDemoTodos()
}
