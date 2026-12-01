/**
 * 真实数据的人格口径核对（诊断用，不是断言测试）。
 *
 * 平时自动跳过；需要核对时指向一份 v2 备份文件：
 *   KS_PERSONA_BACKUP=~/Downloads/kanshan-backup-20261201.json npx vitest run persona.report
 *
 * 复用 computePersona / computeAxes 真实实现，避免脚本里重写一套投票逻辑导致口径漂移。
 */

import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/db', () => ({
  db: { kv: { get: async () => undefined, put: async () => undefined }, cards: { toArray: async () => [] } }
}))

import type { KnowledgeCard } from '@shared/types'
import { AXES, computeAxes, computePersona, MIN_SAMPLE, statusChips } from './persona'

const file = process.env.KS_PERSONA_BACKUP

describe.skipIf(!file)('真实备份的人格口径', () => {
  it('打印四轴比例与样本构成', () => {
    const raw = JSON.parse(readFileSync(file as string, 'utf-8')) as {
      db?: { cards?: KnowledgeCard[] }
    }
    const cards = raw.db?.cards ?? []
    expect(Array.isArray(cards)).toBe(true)

    const scored = cards.filter((c) => c.baseId !== 'inbox')
    const inbox = cards.length - scored.length
    const axes = computeAxes(scored)
    const p = computePersona({ cards: scored })

    const byBase = new Map<string, number>()
    for (const c of scored) byBase.set(c.baseId, (byBase.get(c.baseId) ?? 0) + 1)

    console.log('\n──── 人格口径报告 ────')
    console.log(`卡片总数 ${cards.length} · 参与计算 ${scored.length} · 收件箱排除 ${inbox}`)
    console.log(`知识库分布：${[...byBase.entries()].map(([k, v]) => `${k}=${v}`).join(' ') || '（空）'}`)
    console.log(`样本门槛 ${MIN_SAMPLE}：${scored.length >= MIN_SAMPLE ? '已达到' : '未达到，不出类型'}`)
    console.log(`主人格 ${p.main?.type ?? '（观察中）'} · 副人格 ${p.recent?.type ?? '（无）'}`)
    for (const a of AXES) {
      const pct = axes.pct[a.key]
      const tag = p.main?.undetermined.includes(a.key) ? ' ← 未定' : ''
      console.log(`  ${a.first}/${a.second}  ${a.first}=${pct}%  ${a.second}=${100 - pct}%${tag}`)
    }
    console.log(`单一知识库：${p.singleBase} · 状态标签：${statusChips(p).join('、') || '（无）'}`)
    console.log('────────────────────\n')

    // 口径自洽：参与计算的样本数必须等于非收件箱卡片数
    expect(axes.sample).toBe(scored.length)
  })
})
