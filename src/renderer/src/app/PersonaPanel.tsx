/**
 * 知识人格面板（真实后端）
 *
 * [BACKEND] 来自 lib/persona.ts：长期主人格 + 近 30 天副人格、四轴占比、样本量、防抖状态。
 * 底部的「8 个锚点类型」是人格文案用的固定类型表，只作参照，不参与计算。
 */

import { KNOWLEDGE_BASES } from '@shared/types'
import { Sparkles } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { AXES, MIN_SAMPLE, type PersonaBlock, statusChips } from '@/lib/persona'
import { ANCHOR_TYPES, groupOf } from '@/lib/personaCopy'
import { useApp } from '@/stores/app'
import { MOCK_PERSONALITY } from './PersonalityHighlight'
import SubTabs, { SubPanel } from './components/SubTabs'

/** 性格详情的三个子页：类型与四轴 / 知识分布 / 八种锚点 */
export type PersonaPage = 'type' | 'dist' | 'anchor'

interface Props {
  page: PersonaPage
  onPageChange: (page: PersonaPage) => void
}

const PAGES: { key: PersonaPage; label: string }[] = [
  { key: 'type', label: '类型' },
  { key: 'dist', label: '知识分布' },
  { key: 'anchor', label: '锚点' }
]

/** 浏览器演示版的示例知识分布：合计 26 张，与 MOCK_PERSONALITY.main.sample 对齐 */
const DEMO_DIST: Record<string, number> = {
  tech: 4,
  learning: 4,
  product: 2,
  humanities: 5,
  business: 2,
  emotion: 3,
  life: 4,
  edu: 2
}
const DEMO_TOTAL = 26

export default function PersonaPanel({ page, onPageChange }: Props) {
  const { persona, cards, loadPersona, refreshPersona } = useApp()
  // 浏览器演示版没有真实知识卡，这里补一套示例人格（主人格 + 近 30 天）
  const webDemo = (window as unknown as { __mock?: unknown }).__mock !== undefined
  const demo = webDemo && !persona?.main

  useEffect(() => {
    void loadPersona()
    void refreshPersona()
  }, [loadPersona, refreshPersona])

  const dist = useMemo(() => {
    if (demo) {
      const rows = KNOWLEDGE_BASES.filter((b) => b.id !== 'inbox').map((b) => {
        const count = DEMO_DIST[b.id] ?? 0
        return { id: b.id, name: b.name, count, pct: Math.round((count / DEMO_TOTAL) * 100) }
      })
      return { rows, total: DEMO_TOTAL }
    }
    const counts = new Map<string, number>()
    let total = 0
    for (const c of cards) {
      if (c.baseId === 'inbox') continue
      counts.set(c.baseId, (counts.get(c.baseId) ?? 0) + 1)
      total += 1
    }
    const rows = KNOWLEDGE_BASES.filter((b) => b.id !== 'inbox').map((b) => {
      const count = counts.get(b.id) ?? 0
      return { id: b.id, name: b.name, count, pct: total ? Math.round((count / total) * 100) : 0 }
    })
    return { rows, total }
  }, [cards, demo])

  const main = persona?.main ?? (demo ? MOCK_PERSONALITY.main : null)
  const recent = persona?.recent ?? (demo ? MOCK_PERSONALITY.recent : null)
  const chips = statusChips(persona)

  return (
    <div className="panel personality-panel">
      <h2>你读过的世界，成为它的表达</h2>

      <SubTabs items={PAGES} active={page} onChange={onPageChange} idPrefix="persona" label="性格详情分页" />

      <SubPanel idPrefix="persona" itemKey="type" active={page}>
        {main ? (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
              <strong style={{ fontSize: 30, letterSpacing: 4 }}>{main.type ?? '——'}</strong>
              <span className="fine-print">长期 · {main.sample} 张</span>
              {demo && <span className="mini-tag">演示数据</span>}
            </div>
            {recent && (
              <p className="fine-print" style={{ marginTop: 4 }}>
                近 30 天 <b>{recent.type ?? '——'}</b>
                {recent.fallback ? ' · 样本不足，沿用长期' : ` · ${recent.sample} 张`}
              </p>
            )}

            <div style={{ marginTop: 16 }}>
              {AXES.map((a) => {
                const pct = main.axes[a.key]
                const leadFirst = pct > 50
                const tie = pct === 50
                const share = tie ? 50 : leadFirst ? pct : 100 - pct
                const weak = main.undetermined.includes(a.key)
                return (
                  <div className="trait" key={a.key}>
                    <div>
                      <span>
                        {a.first}/{a.second}
                        {weak && (
                          <span className="mini-tag" style={{ marginLeft: 6 }}>
                            中间型
                          </span>
                        )}
                      </span>
                      <strong>{share}%</strong>
                    </div>
                    <div className="progress">
                      <i style={{ width: `${share}%`, opacity: weak ? 0.45 : 1 }} />
                    </div>
                  </div>
                )
              })}
            </div>

            {chips.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
                {chips.map((t) => (
                  <span key={t} className="mini-tag">
                    {t}
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="soft-box" style={{ marginTop: 10 }}>
            <Sparkles />
            <h3>观察中，再收几张就能看出倾向</h3>
            <p>
              已归类 {dist.total} 张，满 {MIN_SAMPLE} 张生成第一版。
            </p>
          </div>
        )}
      </SubPanel>

      <SubPanel idPrefix="persona" itemKey="dist" active={page}>
        {dist.rows.map((r) => (
          <div className="trait" key={r.id}>
            <div>
              <span>{r.name}</span>
              <strong>
                {r.count} 张 · {r.pct}%
              </strong>
            </div>
            <div className="progress">
              <i style={{ width: `${r.pct}%` }} />
            </div>
          </div>
        ))}
      </SubPanel>

      <SubPanel idPrefix="persona" itemKey="anchor" active={page}>
        <div className="anchor-types">
          {ANCHOR_TYPES.map((a) => {
            const name = KNOWLEDGE_BASES.find((b) => b.id === a.base)?.name ?? '综合'
            const current = main?.type === a.type
            const group = groupOf(a.type)
            return (
              <div className={`anchor-type${current ? ' current' : ''}`} data-group={group} key={a.type}>
                <strong>
                  {a.type}
                  {current && <em>当前</em>}
                </strong>
                <i className="anchor-group">{group}</i>
                <span>{name}</span>
                <small>{a.line}</small>
              </div>
            )
          })}
        </div>
        <p className="fine-print">
          人格来自后端「长期累计 + 近 30 天滚动窗口」，只影响桌宠的表达方式，不改变回答的事实与来源。
        </p>
      </SubPanel>
    </div>
  )
}

/** 供后续可能的详情页复用 */
export function axisShare(block: PersonaBlock, axis: 'EI' | 'SN' | 'TF' | 'JP'): number {
  const a = AXES.find((x) => x.key === axis)
  if (!a) return 0
  const pct = block.axes[axis]
  return pct > 50 ? pct : 100 - pct
}
