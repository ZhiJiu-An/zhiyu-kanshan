import type { QuotaItem } from '@shared/types'
import { Send, Sparkles } from 'lucide-react'

export interface AskPrefs {
  /** 参考知乎搜索：摘要进入 prompt，作为回答背景 */
  zhihu: boolean
  /** 补充全网参考：只作回答后的延伸阅读，不进入 prompt */
  web: boolean
}

interface AskPanelProps {
  input: string
  onInput: (v: string) => void
  onSubmit: (text?: string) => void
  busy: boolean
  seeking: boolean
  prefs: AskPrefs
  onPrefs: (p: AskPrefs) => void
  quota: QuotaItem[]
}

function remaining(quota: QuotaItem[], id: QuotaItem['APIID']): QuotaItem | undefined {
  return quota.find((q) => q.APIID === id)
}

export default function AskPanel({
  input,
  onInput,
  onSubmit,
  busy,
  seeking,
  prefs,
  onPrefs,
  quota
}: AskPanelProps) {
  const direct = remaining(quota, 'zhida_openai')
  const zhihu = remaining(quota, 'zhihu_search')
  const global = remaining(quota, 'global_search')
  const directOut = !!direct && direct.RemainingQuota <= 0
  const zhihuOut = !!zhihu && zhihu.RemainingQuota <= 0
  const globalOut = !!global && global.RemainingQuota <= 0

  const label = busy
    ? seeking
      ? '正在找背景资料'
      : '看山正在整理'
    : directOut
      ? '直答额度已用完'
      : '问问看山'

  return (
    <div className="ask-panel">
      <div className="ask-head">
        <div className="ask-icon">
          <Sparkles />
        </div>
        <h2>有什么，让你好奇？</h2>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <input
          value={input}
          onChange={(e) => onInput(e.target.value)}
          placeholder="问问看山，例如：怎样让读过的知识不被遗忘？"
        />
        <button className="button primary" disabled={busy || !input.trim() || directOut}>
          <Send size={17} />
          {label}
        </button>
      </form>

      <div className="ask-refs">
        <label className={zhihuOut ? 'disabled' : ''}>
          <input
            type="checkbox"
            checked={prefs.zhihu}
            disabled={zhihuOut}
            onChange={(e) => onPrefs({ ...prefs, zhihu: e.target.checked })}
          />
          <span>
            <b>参考知乎搜索</b>
            <small>{zhihuOut ? '知乎搜索额度已用完' : '3 条摘要进入回答背景'}</small>
          </span>
        </label>
        <label className={globalOut ? 'disabled' : ''}>
          <input
            type="checkbox"
            checked={prefs.web}
            disabled={globalOut}
            onChange={(e) => onPrefs({ ...prefs, web: e.target.checked })}
          />
          <span>
            <b>补充全网参考</b>
            <small>{globalOut ? '全网搜索额度已用完' : '仅作延伸阅读，不参与生成'}</small>
          </span>
        </label>
      </div>

      <p className="fine-print">
        直答 {direct ? `${direct.RemainingQuota} / ${direct.TotalQuota}` : '未获取'}
        {directOut ? ' · 今日已用完' : ''} · 知乎搜索{' '}
        {zhihu ? `${zhihu.RemainingQuota} / ${zhihu.TotalQuota}` : '未获取'} · 全网{' '}
        {global ? `${global.RemainingQuota} / ${global.TotalQuota}` : '未获取'}
      </p>
    </div>
  )
}
