import type { TodoItem } from '@shared/types'
import { describe, expect, it } from 'vitest'
import {
  clockToTimestamp,
  createTodo,
  dueTodos,
  historyTodos,
  isDue,
  isExpired,
  MISS_MS,
  moveTodoToToday,
  nextOrder,
  ORDER_STEP,
  orderBetween,
  renumberTodos,
  snoozeTodo,
  sortTodos,
  timestampToClock,
  todayKey,
  todayTodos,
  todoProgress
} from './todo'

const NOW = new Date('2026-12-01T14:00:00').getTime()
const DAY = 24 * 60 * 60_000

const todo = (p: Partial<TodoItem> = {}): TodoItem => {
  const createdAt = p.createdAt ?? NOW
  return {
    id: p.id ?? 't1',
    day: p.day ?? todayKey(NOW),
    title: p.title ?? '写方案',
    done: p.done ?? false,
    doneAt: p.doneAt ?? null,
    remindAt: p.remindAt ?? null,
    remindedAt: p.remindedAt ?? null,
    createdAt,
    order: p.order ?? createdAt,
    source: p.source ?? 'user'
  }
}

describe('归属日', () => {
  it('创建时固定归属当天', () => {
    expect(createTodo('读书', NOW).day).toBe('2026-12-01')
  })

  it('新待办默认标记为用户数据', () => {
    const t = createTodo('读书', NOW)
    expect(t.source).toBe('user')
    expect(t.order).toBe(NOW)
  })

  it('23:58 创建的待办归属当天，次日不再出现', () => {
    const late = new Date('2026-12-01T23:58:00').getTime()
    const t = createTodo('临睡前', late)
    expect(t.day).toBe('2026-12-01')

    const nextDay = new Date('2026-12-02T00:05:00').getTime()
    expect(todayTodos([t], nextDay)).toEqual([])
  })

  it('未完成的待办不自动结转到第二天', () => {
    const t = todo({ day: '2026-11-30', done: false })
    expect(todayTodos([t], NOW)).toEqual([])
  })

  it('只返回当天的待办', () => {
    const items = [todo({ id: 'a', day: '2026-12-01' }), todo({ id: 'b', day: '2026-11-30' })]
    expect(todayTodos(items, NOW).map((t) => t.id)).toEqual(['a'])
  })
})

describe('时刻解析', () => {
  it('HH:mm 转当天时间戳再转回来', () => {
    const ts = clockToTimestamp('16:30', NOW)
    expect(ts).not.toBeNull()
    expect(timestampToClock(ts as number)).toBe('16:30')
    expect(new Date(ts as number).getDate()).toBe(1)
  })

  it('非法格式返回 null', () => {
    for (const bad of ['25:00', '9:5', 'abc', '', '12:60']) {
      expect(clockToTimestamp(bad, NOW)).toBeNull()
    }
  })

  it('早于当前时刻的设置可被调用方识别', () => {
    const past = clockToTimestamp('09:00', NOW) as number
    expect(past).toBeLessThan(NOW)
  })
})

describe('顺序计算', () => {
  it('追加时排在最后并留出步长', () => {
    expect(nextOrder([])).toBe(ORDER_STEP)
    expect(nextOrder([todo({ order: ORDER_STEP }), todo({ order: 3 * ORDER_STEP })])).toBe(4 * ORDER_STEP)
  })

  it('夹在两条之间取中值', () => {
    const prev = todo({ id: 'prev', order: 1000 })
    const next = todo({ id: 'next', order: 2000 })
    expect(orderBetween(prev, next)).toBe(1500)
  })

  it('拖到列表最前或最后', () => {
    expect(orderBetween(null, todo({ order: 2000 }))).toBe(2000 - ORDER_STEP)
    expect(orderBetween(todo({ order: 2000 }), null)).toBe(2000 + ORDER_STEP)
  })

  it('空列表落在初始步长上', () => {
    expect(orderBetween(null, null)).toBe(ORDER_STEP)
  })

  it('缝隙压没时返回 null，交给调用方重编号', () => {
    expect(orderBetween(todo({ order: 1000 }), todo({ order: 1000.5 }))).toBeNull()
  })

  it('重编号按当前顺序重新分配，且保持未完成在前', () => {
    const items = [
      todo({ id: 'b', order: 1 }),
      todo({ id: 'a', order: 2 }),
      todo({ id: 'done', order: 0, done: true })
    ]
    const next = renumberTodos(items)
    expect(next.map((t) => t.id)).toEqual(['b', 'a', 'done'])
    expect(next.map((t) => t.order)).toEqual([ORDER_STEP, 2 * ORDER_STEP, 3 * ORDER_STEP])
  })
})

describe('往期未完成', () => {
  const items = [
    todo({ id: 'today', day: '2026-12-01' }),
    todo({ id: 'older', day: '2026-11-28' }),
    todo({ id: 'yesterday', day: '2026-11-30' }),
    todo({ id: 'done', day: '2026-11-29', done: true })
  ]

  it('只取今天以前且未完成的，按日期倒序', () => {
    expect(historyTodos(items, NOW).map((t) => t.id)).toEqual(['yesterday', 'older'])
  })

  it('没有往期记录时返回空数组', () => {
    expect(historyTodos([todo({ id: 'today' })], NOW)).toEqual([])
  })

  it('挪到今天会改归属日、清空提醒', () => {
    const old = todo({ id: 'old', day: '2026-11-28', remindAt: NOW - DAY, remindedAt: NOW - DAY })
    const moved = moveTodoToToday(old, ORDER_STEP, NOW)
    expect(moved.day).toBe('2026-12-01')
    expect(moved.order).toBe(ORDER_STEP)
    expect(moved.remindAt).toBeNull()
    expect(moved.remindedAt).toBeNull()
    expect(moved.title).toBe(old.title)
  })
})

describe('待办闹钟顺延', () => {
  it('稍后再说把提醒推到指定时长之后', () => {
    const t = todo({ id: 'a', remindAt: NOW - 60_000, remindedAt: NOW - 60_000 })
    const next = snoozeTodo(t, 5 * 60_000, NOW)
    expect(next.remindAt).toBe(NOW + 5 * 60_000)
    expect(next.remindedAt).toBeNull()
  })

  it('顺延后到点可以再次触发', () => {
    const now = NOW
    const snoozed = snoozeTodo(todo({ id: 'a', remindAt: now, remindedAt: now }), 5 * 60_000, now)
    expect(isDue(snoozed, now + 60_000)).toBe(false)
    expect(isDue(snoozed, now + 5 * 60_000)).toBe(true)
  })
})

describe('完成进度', () => {
  it('只统计传入的真实待办', () => {
    expect(todoProgress([todo({ id: 'a', done: true }), todo({ id: 'b' })])).toEqual({
      done: 1,
      total: 2
    })
  })

  it('空列表为 0 / 0', () => {
    expect(todoProgress([])).toEqual({ done: 0, total: 0 })
  })
})

describe('排序', () => {
  it('未完成在前', () => {
    const items = [todo({ id: 'done', done: true, createdAt: NOW - 1000 }), todo({ id: 'open' })]
    expect(sortTodos(items).map((t) => t.id)).toEqual(['open', 'done'])
  })

  it('同组按手动 order 升序，而不是提醒时刻', () => {
    const items = [
      todo({ id: 'second', order: 2000, remindAt: NOW + 600_000 }),
      todo({ id: 'first', order: 1000 })
    ]
    expect(sortTodos(items).map((t) => t.id)).toEqual(['first', 'second'])
  })

  it('缺 order 的旧记录用创建时间兜底', () => {
    const legacy = { ...todo({ id: 'legacy' }), order: undefined } as unknown as TodoItem
    const items = [todo({ id: 'new', order: NOW + 1000, createdAt: NOW + 1000 }), legacy]
    expect(sortTodos(items).map((t) => t.id)).toEqual(['legacy', 'new'])
  })

  it('order 相同按创建时间升序，顺序稳定', () => {
    const items = [
      todo({ id: 'b', order: 1000, createdAt: NOW }),
      todo({ id: 'a', order: 1000, createdAt: NOW - 1000 })
    ]
    expect(sortTodos(items).map((t) => t.id)).toEqual(['a', 'b'])
  })
})

describe('提醒到期判定', () => {
  it('到点且未完成未提醒才算到期', () => {
    expect(isDue(todo({ remindAt: NOW - 1000 }), NOW)).toBe(true)
  })

  it('还没到点不触发', () => {
    expect(isDue(todo({ remindAt: NOW + 1000 }), NOW)).toBe(false)
  })

  it('已完成不触发', () => {
    expect(isDue(todo({ remindAt: NOW - 1000, done: true }), NOW)).toBe(false)
  })

  it('已提醒过不再触发', () => {
    expect(isDue(todo({ remindAt: NOW - 1000, remindedAt: NOW - 500 }), NOW)).toBe(false)
  })

  it('没设提醒不触发', () => {
    expect(isDue(todo({ remindAt: null }), NOW)).toBe(false)
  })

  it('超过 2 小时算错过', () => {
    expect(isExpired(todo({ remindAt: NOW - MISS_MS - 1 }), NOW)).toBe(true)
    expect(isExpired(todo({ remindAt: NOW - MISS_MS + 1000 }), NOW)).toBe(false)
  })
})

describe('dueTodos', () => {
  it('到期的进 due，错过太久的进 expired', () => {
    const fresh = todo({ id: 'fresh', remindAt: NOW - 60_000 })
    const old = todo({ id: 'old', remindAt: NOW - MISS_MS - 60_000 })
    const r = dueTodos([fresh, old], NOW)
    expect(r.due.map((t) => t.id)).toEqual(['fresh'])
    expect(r.expired.map((t) => t.id)).toEqual(['old'])
  })

  it('多条到期按提醒时刻升序', () => {
    const a = todo({ id: 'a', remindAt: NOW - 10_000 })
    const b = todo({ id: 'b', remindAt: NOW - 50_000 })
    expect(dueTodos([a, b], NOW).due.map((t) => t.id)).toEqual(['b', 'a'])
  })

  it('昨天的待办不参与提醒', () => {
    const y = todo({ id: 'y', day: '2026-11-30', remindAt: NOW - 60_000 })
    const r = dueTodos([y], NOW)
    expect(r.due).toEqual([])
    expect(r.expired).toEqual([])
  })

  it('没有到期项时返回两个空数组', () => {
    const r = dueTodos([todo({ remindAt: NOW + DAY })], NOW)
    expect(r.due).toEqual([])
    expect(r.expired).toEqual([])
  })
})
