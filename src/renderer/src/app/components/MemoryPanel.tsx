/**
 * 「看山记得的事」：长期记忆的分类展示与开关。
 *
 * 数据直接读写 Dexie 的 memories 表，与聊天侧共用同一份记录。
 */

import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { type Memory, type MemoryKind, db } from '@/db'
import {
  deleteMemory,
  readMemoryPrefs,
  writeMemoryPrefs
} from '@/lib/memories'
import ConfirmDialog from '../chat/ConfirmDialog'

const KIND_LABEL: Record<MemoryKind, string> = {
  preference: '偏好',
  fact: '事实',
  event: '一起做过的事',
  identity: '身份',
  summary: '会话摘要'
}

const SOURCE_LABEL: Record<Memory['source'], string> = {
  petName: '桌宠名字',
  userName: '用户称呼',
  card: '知识卡',
  todo: '待办',
  chat: '对话'
}

const KIND_ORDER: MemoryKind[] = ['identity', 'preference', 'fact', 'event', 'summary']
/** 身份随名字自动同步、始终生效，不接受关闭 */
const TOGGLE_KINDS: MemoryKind[] = ['preference', 'fact', 'event', 'summary']

export default function MemoryPanel() {
  const [rows, setRows] = useState<Memory[]>([])
  const [disabled, setDisabled] = useState<MemoryKind[]>([])
  const [loading, setLoading] = useState(true)
  /** 待删除的记忆：用应用内弹窗确认，避免 Electron 原生 confirm 的图标 */
  const [pending, setPending] = useState<Memory | null>(null)

  // 订阅 memories 与偏好开关：聊天里确认记忆后不用切页也会立刻出现
  useEffect(() => {
    const sub = liveQuery(async () => {
      const [all, prefs] = await Promise.all([db.memories.toArray(), readMemoryPrefs()])
      return { rows: all.sort((a, b) => b.updatedAt - a.updatedAt), prefs }
    }).subscribe({
      next: ({ rows: nextRows, prefs }) => {
        setRows(nextRows)
        setDisabled(prefs)
        setLoading(false)
      },
      error: () => setLoading(false)
    })
    return () => sub.unsubscribe()
  }, [])

  const toggle = async (kind: MemoryKind) => {
    const next = disabled.includes(kind) ? disabled.filter((k) => k !== kind) : [...disabled, kind]
    await writeMemoryPrefs(next)
    setDisabled(next)
  }

  const confirmRemove = async () => {
    if (!pending) return
    await deleteMemory(pending.id)
    setPending(null)
  }

  const groups = KIND_ORDER.map((kind) => ({
    kind,
    list: rows.filter((m) => m.kind === kind)
  })).filter((g) => g.list.length > 0)

  return (
    <section className="panel memory-panel">
      <div className="memory-panel-head">
        <div>
          <h2>看山记得的事</h2>
          <p>只在对话时用来理解你，不会当成指令。</p>
        </div>
        <div className="memory-prefs">
          {TOGGLE_KINDS.map((kind) => {
            const on = !disabled.includes(kind)
            return (
              <button
                key={kind}
                type="button"
                className={`memory-chip ${on ? 'active' : ''}`}
                aria-pressed={on}
                onClick={() => void toggle(kind)}
              >
                {KIND_LABEL[kind]}
                {on ? '' : ' · 已关'}
              </button>
            )
          })}
        </div>
      </div>
      {loading ? (
        <p className="memory-empty">正在翻找记忆…</p>
      ) : groups.length === 0 ? (
        <p className="memory-empty">还没有记住什么。聊天时我会在回答末尾提议，你点「记住这条」就会出现在这里。</p>
      ) : (
        groups.map((g) => (
          <div className="memory-group" key={g.kind}>
            <h3>{KIND_LABEL[g.kind]}</h3>
            {g.list.map((m) => (
              <div className="memory-row" key={m.id}>
                <div>
                  <p>{m.content}</p>
                  <small>
                    {SOURCE_LABEL[m.source]} · {new Date(m.createdAt).toLocaleDateString('zh-CN')}
                  </small>
                </div>
                <button type="button" className="text-button" onClick={() => setPending(m)}>
                  删除
                </button>
              </div>
            ))}
          </div>
        ))
      )}
      {pending && (
        <ConfirmDialog
          title="删除这条记忆？"
          desc={`「${pending.content}」删除后不会再出现在对话里。`}
          confirmText="删除记忆"
          onCancel={() => setPending(null)}
          onConfirm={() => void confirmRemove()}
        />
      )}
    </section>
  )
}
