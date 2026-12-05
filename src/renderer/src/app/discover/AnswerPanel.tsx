import { ArrowRight, ExternalLink, RefreshCw, Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { ReferenceItem } from './askPrompt'
import type { AskPhase } from './useAsk'

export function RefGroups({
  background,
  furtherReading,
  onOpen
}: {
  background: ReferenceItem[]
  furtherReading: ReferenceItem[]
  onOpen: (url: string) => void
}) {
  if (!background.length && !furtherReading.length) return null

  return (
    <div className="ref-groups">
      {background.length > 0 && (
        <div className="ref-group">
          <h4>
            回答背景
            <span className="mini-tag">已参与生成</span>
          </h4>
          <ul>
            {background.map((r, i) => (
              <li key={`${r.url}-${i}`}>
                <button className="ref-item" onClick={() => onOpen(r.url)}>
                  <strong>{r.title}</strong>
                  <span>{r.summary}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {furtherReading.length > 0 && (
        <div className="ref-group">
          <h4>
            延伸阅读
            <span className="mini-tag">外部资料 · 未参与生成</span>
          </h4>
          <ul>
            {furtherReading.map((r, i) => (
              <li key={`${r.url}-${i}`}>
                <button className="ref-item" onClick={() => onOpen(r.url)}>
                  <strong>{r.title}</strong>
                  <span>
                    {r.siteName ? `${r.siteName} · ` : ''}
                    {r.summary}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export function AnswerBody({
  phase,
  answer,
  fail,
  note,
  background,
  furtherReading,
  onOpen
}: {
  phase: AskPhase
  answer: string
  fail: string
  note: string
  background: ReferenceItem[]
  furtherReading: ReferenceItem[]
  onOpen: (url: string) => void
}) {
  return (
    <>
      {note && <p className="fine-print">{note}</p>}
      {phase === 'seeking' && <p className="fine-print">正在找背景资料…</p>}
      {(phase === 'streaming' || phase === 'done') && (
        <p className="answer-text">
          {answer}
          {phase === 'streaming' && <span className="answering-caret" />}
        </p>
      )}
      {phase === 'streaming' && !answer && <p className="fine-print">看山正在想…</p>}
      {phase === 'error' && (
        <div className="soft-box">
          <h3>直答失败</h3>
          <p>{fail}</p>
        </div>
      )}
      <RefGroups background={background} furtherReading={furtherReading} onOpen={onOpen} />
    </>
  )
}

interface AnswerPanelProps {
  tag: string
  title: string
  subtitle?: string
  phase: AskPhase
  answer: string
  fail: string
  note: string
  demo: boolean
  reason: string
  /** 本次回答是否带上了上一轮问答 */
  withContext?: boolean
  background: ReferenceItem[]
  furtherReading: ReferenceItem[]
  saved: boolean
  onSave: () => void
  onRetry: () => void
  onClose: () => void
  onFollowUp: (text: string) => void
  onOpenRef: (url: string) => void
}

export default function AnswerPanel({
  tag,
  title,
  subtitle,
  phase,
  answer,
  fail,
  note,
  demo,
  reason,
  withContext = false,
  background,
  furtherReading,
  saved,
  onSave,
  onRetry,
  onClose,
  onFollowUp,
  onOpenRef
}: AnswerPanelProps) {
  const [followUp, setFollowUp] = useState('')
  const [asking, setAsking] = useState(false)
  const busy = phase === 'seeking' || phase === 'streaming'

  return (
    <section className="panel answer-panel">
      <span className="mini-tag">{tag}</span>
      <h2>{title}</h2>
      {subtitle && <p>{subtitle}</p>}
      <h3>
        看山的回答
        {withContext && <span className="mini-tag context-tag">已带上上一轮问答</span>}
      </h3>

      <AnswerBody
        phase={phase}
        answer={answer}
        fail={fail}
        note={note}
        background={background}
        furtherReading={furtherReading}
        onOpen={onOpenRef}
      />

      {(demo || reason) && (
        <p className="fine-print">
          {demo ? '本地快照 · ' : ''}
          {reason ? reason.slice(0, 80) : '当前回答来自真实接口'}
        </p>
      )}

      <div className="source-box">
        <strong>来源与边界</strong>
        <p>
          回答由知乎直答生成；知乎摘要作为背景，全网结果仅作延伸阅读，不参与生成。完整观点请打开原文核验。
        </p>
        {background[0]?.url && (
          <a
            href={background[0].url}
            onClick={(e) => {
              e.preventDefault()
              onOpenRef(background[0].url)
            }}
          >
            查看背景原文 <ExternalLink size={14} />
          </a>
        )}
      </div>

      {asking && (
        <form
          className="follow-up"
          onSubmit={(e) => {
            e.preventDefault()
            const q = followUp.trim()
            if (!q) return
            setFollowUp('')
            setAsking(false)
            onFollowUp(q)
          }}
        >
          <input
            autoFocus
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            placeholder="接着问点什么，看山会带上上一轮问答"
          />
          <button className="button" disabled={!followUp.trim()}>
            继续
          </button>
        </form>
      )}

      <div className="button-row">
        <button className="button primary" onClick={onSave} disabled={!answer.trim() || busy || saved}>
          <Sparkles size={16} />
          {saved ? '已存成知识卡' : '学到了，存成知识卡'}
        </button>
        <button className="button" onClick={onRetry} disabled={busy || !answer.trim()}>
          <RefreshCw size={15} />
          再讲一遍
        </button>
        <button className="text-button" onClick={() => setAsking((v) => !v)} disabled={busy}>
          继续追问
          <ArrowRight size={14} />
        </button>
        <button className="text-button" onClick={onClose}>
          收起
          <ArrowRight size={14} />
        </button>
      </div>
    </section>
  )
}
