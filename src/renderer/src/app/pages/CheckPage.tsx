/**
 * 项目检查：只读地把本地数据、偏好、账号与桌宠状态过一遍。
 *
 * 判定与采集都在 lib/health* 里，这里只负责发起检查、展示进度与把修复入口
 * 接到设置页或备份导出。
 */

import {
  ChartNoAxesCombined,
  CircleAlert,
  CircleCheck,
  CircleX,
  Cpu,
  Database,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal
} from 'lucide-react'
import { useState } from 'react'
import { backupFileName, collectBackup, downloadJson } from '@/lib/backup'
import {
  type CheckId,
  type CheckLevel,
  CHECK_ORDER,
  CHECK_TITLES,
  type FixAction,
  type HealthItem,
  summarize
} from '@/lib/healthCheck'
import { runHealthChecks } from '@/lib/healthCollect'
import Heading from '../components/Heading'
import type { TabId } from '../settings/types'

interface Props {
  notify: (text: string) => void
  /** 当前偏好快照，导出备份时原样写进文件 */
  prefs: unknown
  onGoSettings: (tab: TabId) => void
}

const CHECK_ICONS = {
  indexeddb: Database,
  prefs: SlidersHorizontal,
  llm: Cpu,
  zhihu: ShieldCheck,
  usage: ChartNoAxesCombined,
  pet: PawPrint
} as const

const LEVEL_LABELS: Record<CheckLevel, string> = { pass: '通过', warn: '提醒', fail: '失败' }

const LEVEL_ICONS = { pass: CircleCheck, warn: CircleAlert, fail: CircleX } as const

const ACTION_LABELS: Record<FixAction, string> = {
  'settings:model': '去模型配置',
  'settings:zhihu': '去知乎配置',
  'settings:personal': '去个人设置',
  backup: '导出备份'
}

const TAB_BY_ACTION: Record<Exclude<FixAction, 'backup'>, TabId> = {
  'settings:model': 'model',
  'settings:zhihu': 'zhihu',
  'settings:personal': 'personal'
}

const LEVEL_ORDER: Record<CheckLevel, number> = { fail: 0, warn: 1, pass: 2 }

export default function CheckPage({ notify, prefs, onGoSettings }: Props) {
  const [running, setRunning] = useState(false)
  const [runningId, setRunningId] = useState<CheckId | null>(null)
  const [items, setItems] = useState<Partial<Record<CheckId, HealthItem>>>({})
  const [checkedAt, setCheckedAt] = useState<number | null>(null)

  const done = checkedAt !== null
  const results = CHECK_ORDER.map((id) => items[id]).filter((i): i is HealthItem => Boolean(i))
  const counts = summarize(results)

  // 完成后按失败 → 提醒 → 通过排序；未完成时保持固定顺序，避免列表跳动
  const order = done
    ? [...CHECK_ORDER].sort(
        (a, b) => LEVEL_ORDER[items[a]?.level ?? 'pass'] - LEVEL_ORDER[items[b]?.level ?? 'pass']
      )
    : CHECK_ORDER

  async function run() {
    if (running) return
    setRunning(true)
    setItems({})
    setCheckedAt(null)
    try {
      const report = await runHealthChecks({
        onStart: (id) => setRunningId(id),
        onItem: (item) => {
          setItems((prev) => ({ ...prev, [item.id]: item }))
          setRunningId(null)
        }
      })
      setCheckedAt(report.checkedAt)
      const s = summarize(report.items)
      notify(
        s.fail
          ? `检查完成：${s.fail} 项失败、${s.warn} 项提醒`
          : s.warn
            ? `检查完成：${s.warn} 项提醒`
            : '检查完成：全部通过'
      )
    } catch {
      notify('检查没有完成，请稍后再试')
    } finally {
      setRunning(false)
      setRunningId(null)
    }
  }

  async function fix(action?: FixAction) {
    if (!action) return
    if (action === 'backup') {
      try {
        downloadJson(await collectBackup(prefs), backupFileName())
        notify('备份已导出，请保存到安全的位置')
      } catch {
        notify('导出失败，请稍后再试')
      }
      return
    }
    onGoSettings(TAB_BY_ACTION[action])
  }

  return (
    <>
      <Heading
        label="看看这个家，哪里需要照看"
        sub="只读检查本地数据与配置，不会改动任何内容。"
        action={
          <button
            type="button"
            className="button primary"
            onClick={() => void run()}
            disabled={running}
          >
            <RefreshCw size={16} className={running ? 'spin' : undefined} />
            {running ? '检查中…' : done ? '重新检查' : '开始检查'}
          </button>
        }
      />
      <section className="panel check-panel">
        {done && (
          <div className="check-summary">
            <span className="check-count fail">失败 {counts.fail}</span>
            <span className="check-count warn">提醒 {counts.warn}</span>
            <span className="check-count pass">通过 {counts.pass}</span>
            <span className="push">
              检查于 {new Date(checkedAt).toLocaleTimeString('zh-CN', { hour12: false })}
            </span>
          </div>
        )}
        <div className="check-list">
          {order.map((id) => {
            const item = items[id]
            const state = item?.level ?? (runningId === id ? 'running' : 'pending')
            const Icon = item ? LEVEL_ICONS[item.level] : CHECK_ICONS[id]
            const levelLabel = item
              ? LEVEL_LABELS[item.level]
              : runningId === id
                ? '检查中'
                : '待检查'
            return (
              <div key={id} className={`check-item ${item ? `is-${item.level}` : ''}`}>
                <span className={`check-icon ${state}`}>
                  <Icon size={17} />
                </span>
                <div className="check-copy">
                  <strong>{CHECK_TITLES[id]}</strong>
                  <p>{item?.detail ?? (runningId === id ? '正在读取…' : '还没有检查')}</p>
                  {item?.fix && <span className="check-hint">{item.fix.hint}</span>}
                </div>
                <span className={`check-level ${state}`}>{levelLabel}</span>
                {item?.fix?.action && (
                  <button
                    type="button"
                    className="button small"
                    onClick={() => void fix(item.fix?.action)}
                  >
                    {ACTION_LABELS[item.fix.action]}
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </section>
      <p className="fine-print">
        检查只读取本机数据，不会上传任何内容，也不会自动修复；需要真实模型连通性时请到设置页手动测试。
      </p>
    </>
  )
}