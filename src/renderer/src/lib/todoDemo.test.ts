import type { TodoItem } from '@shared/types'
import { describe, expect, it } from 'vitest'
import { todayKey } from './todo'
import { buildDemoTodos, hasDemoTodos } from './todoDemo'

const NOW = new Date('2026-12-01T14:00:00').getTime()

const todo = (p: Partial<TodoItem> = {}): TodoItem => ({
  id: p.id ?? 't1',
  day: p.day ?? todayKey(NOW),
  title: p.title ?? '写方案',
  done: p.done ?? false,
  doneAt: null,
  remindAt: null,
  remindedAt: null,
  createdAt: NOW,
  order: NOW,
  source: p.source ?? 'user'
})

describe('演示待办', () => {
  it('生成的条目都带演示标记，且不属于用户数据', () => {
    const rows = buildDemoTodos(NOW, 0, '2026-12-01')
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((t) => t.source === 'demo')).toBe(true)
    expect(rows.every((t) => t.day === '2026-12-01')).toBe(true)
  })

  it('id 按日期固定，重复生成不会产生新行', () => {
    const a = buildDemoTodos(NOW, 0, '2026-12-01').map((t) => t.id)
    const b = buildDemoTodos(NOW + 5000, 4096, '2026-12-01').map((t) => t.id)
    expect(a).toEqual(b)
  })

  it('顺序在已有待办之后递增', () => {
    const rows = buildDemoTodos(NOW, 8192, '2026-12-01')
    expect(rows[0].order).toBeGreaterThan(8192)
    expect(rows[1].order).toBeGreaterThan(rows[0].order)
  })

  it('已有当天演示条目时判定为已写入', () => {
    expect(hasDemoTodos([todo({ id: 'u1' }), todo({ id: 'd1', source: 'demo' })])).toBe(true)
  })

  it('只有用户条目时不判定为已写入', () => {
    expect(hasDemoTodos([todo({ id: 'u1' })])).toBe(false)
    expect(hasDemoTodos([])).toBe(false)
  })
})
