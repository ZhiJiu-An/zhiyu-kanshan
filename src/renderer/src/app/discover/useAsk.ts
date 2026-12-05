import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '@/stores/app'
import { buildAskQuery, type ReferenceItem } from './askPrompt'
import { prettyError } from './errorText'
import { searchCache } from './searchCache'

export type AskPhase = 'idle' | 'seeking' | 'streaming' | 'done' | 'error'

export interface AskOptions {
  /** 参考知乎搜索（摘要进入 prompt） */
  withZhihu?: boolean
  /** 补充全网参考（只作延伸阅读，不进入 prompt） */
  withWeb?: boolean
  /** 直接用这一条作背景（卡片「让看山讲讲」） */
  seed?: ReferenceItem | null
  /** 上一轮问答，用于继续追问 */
  context?: string
}

export interface AskState {
  phase: AskPhase
  question: string
  answer: string
  fail: string
  note: string
  demo: boolean
  reason: string
  background: ReferenceItem[]
  furtherReading: ReferenceItem[]
  /** 本次提问是否带上了上一轮问答，用于界面明示 */
  withContext: boolean
  ask: (question: string, opts?: AskOptions) => Promise<void>
  retry: () => void
  reset: () => void
}

interface SearchResponse {
  items?: RawItem[]
  demo?: boolean
  reason?: string
}

type RawItem = Record<string, unknown>

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function toZhihuRef(raw: RawItem): ReferenceItem {
  return {
    title: str(raw.Title).trim() || str(raw.Headline).trim(),
    url: str(raw.Url),
    summary: str(raw.ContentText) || str(raw.Summary) || str(raw.Headline),
    kind: 'zhihu'
  }
}

function toWebRef(raw: RawItem): ReferenceItem {
  return {
    title: str(raw.Title).trim(),
    url: str(raw.Url),
    summary: str(raw.Summary),
    siteName: str(raw.SiteName),
    kind: 'web'
  }
}

/**
 * 提问状态机：idle → seeking（并行找背景 / 延伸阅读）→ streaming → done | error。
 * 只有知乎摘要进 prompt；全网结果只回填 furtherReading，不影响生成。
 */
export function useAsk(): AskState {
  const [phase, setPhase] = useState<AskPhase>('idle')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [fail, setFail] = useState('')
  const [note, setNote] = useState('')
  const [demo, setDemo] = useState(false)
  const [reason, setReason] = useState('')
  const [background, setBackground] = useState<ReferenceItem[]>([])
  const [furtherReading, setFurtherReading] = useState<ReferenceItem[]>([])
  const [withContext, setWithContext] = useState(false)

  const reqRef = useRef('')
  const busyRef = useRef(false)
  const aliveRef = useRef(true)
  /** 每轮提问的序号：重置或新一轮开始后，旧请求的结果直接丢弃 */
  const runRef = useRef(0)
  const lastRef = useRef<{ question: string; opts: AskOptions } | null>(null)

  useEffect(() => {
    // StrictMode 下 effect 会挂载→清理→再挂载，这里要显式恢复存活标记
    aliveRef.current = true
    const offChunk = window.api.onAnswerChunk(({ requestId, chunk }) => {
      if (requestId === reqRef.current) setAnswer((prev) => prev + chunk)
    })
    const offDone = window.api.onAnswerDone(({ requestId, error }) => {
      if (requestId !== reqRef.current) return
      if (error) {
        setPhase('error')
        setFail(prettyError(error))
      } else {
        setPhase('done')
      }
    })
    return () => {
      aliveRef.current = false
      offChunk()
      offDone()
    }
  }, [])

  const ask = useCallback(async (raw: string, opts: AskOptions = {}) => {
    const q = raw.trim()
    if (!q || busyRef.current) return

    const direct = useApp.getState().quota.find((item) => item.APIID === 'zhida_openai')
    if (direct && direct.RemainingQuota <= 0) {
      setQuestion(q)
      setAnswer('')
      setBackground([])
      setFurtherReading([])
      setPhase('error')
      setFail('今天的知乎直答额度已用完，明天再来问；或者先看看热榜和搜索结果。')
      return
    }

    busyRef.current = true
    lastRef.current = { question: q, opts }
    const runId = ++runRef.current
    reqRef.current = ''
    setQuestion(q)
    setAnswer('')
    setFail('')
    setNote('')
    setDemo(false)
    setReason('')
    setBackground([])
    setFurtherReading([])
    setWithContext(!!opts.context?.trim())
    setPhase('seeking')

    const quota = useApp.getState().quota
    const out = (id: string) => {
      const item = quota.find((q) => q.APIID === id)
      return !!item && item.RemainingQuota <= 0
    }
    const withZhihu = opts.seed ? false : opts.withZhihu !== false && !out('zhihu_search')
    const withWeb = !!opts.withWeb && !out('global_search')
    const notes: string[] = []
    let zhihu: ReferenceItem[] = opts.seed ? [opts.seed] : []
    let web: ReferenceItem[] = []
    let meta = { demo: false, reason: '' }

    if (withZhihu || withWeb) {
      const [z, g] = await Promise.allSettled([
        withZhihu
          ? searchCache.get<SearchResponse>('zhihu', q, () => window.api.search(q, 3))
          : Promise.resolve(null),
        withWeb
          ? searchCache.get<SearchResponse>('global', q, () => window.api.search(q, 3, 'global'))
          : Promise.resolve(null)
      ])

      if (z.status === 'fulfilled' && z.value) {
        zhihu = (z.value.items ?? []).map(toZhihuRef)
        meta = { demo: !!z.value.demo, reason: z.value.reason ?? '' }
      } else if (withZhihu) {
        notes.push('这次没找到知乎背景资料，直接按问题回答。')
      }

      if (g.status === 'fulfilled' && g.value) {
        web = (g.value.items ?? []).map(toWebRef)
        if (!meta.demo && !meta.reason) {
          meta = { demo: !!g.value.demo, reason: g.value.reason ?? '' }
        }
      } else if (withWeb) {
        notes.push('全网参考没拿到，只影响延伸阅读。')
      }
    }

    // 搜索期间可能被重置或开始了新一轮，旧结果不再上屏
    if (runRef.current !== runId) return
    if (!aliveRef.current) {
      busyRef.current = false
      return
    }
    setBackground(zhihu)
    setFurtherReading(web)
    setNote(notes.join(' '))
    setDemo(meta.demo)
    setReason(meta.reason)
    setPhase('streaming')

    try {
      const { requestId, done } = window.api.answer(buildAskQuery(q, zhihu, opts.context), 'zhida-fast-1p5')
      reqRef.current = requestId
      const res = (await done) as { ok?: boolean; error?: string } | undefined
      // 旧请求失败晚于新请求开始时，不能改写新问题状态
      if (reqRef.current !== requestId || runRef.current !== runId) return
      if (res && res.ok === false) {
        setPhase('error')
        setFail(prettyError(res.error ?? '直答失败'))
      }
    } catch (e) {
      if (aliveRef.current && runRef.current === runId) {
        setPhase('error')
        setFail(prettyError(e))
      }
    } finally {
      if (runRef.current === runId) {
        busyRef.current = false
        // 直答成功或失败都刷新额度，界面上剩余次数立刻跟上
        void useApp.getState().loadQuota()
      }
    }
  }, [])

  const retry = useCallback(() => {
    const last = lastRef.current
    if (last) void ask(last.question, last.opts)
  }, [ask])

  const reset = useCallback(() => {
    runRef.current += 1
    reqRef.current = ''
    busyRef.current = false
    setPhase('idle')
    setQuestion('')
    setAnswer('')
    setFail('')
    setNote('')
    setDemo(false)
    setReason('')
    setBackground([])
    setFurtherReading([])
    setWithContext(false)
  }, [])

  return {
    phase,
    question,
    answer,
    fail,
    note,
    demo,
    reason,
    background,
    furtherReading,
    withContext,
    ask,
    retry,
    reset
  }
}
