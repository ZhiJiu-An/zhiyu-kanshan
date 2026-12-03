/**
 * 伙伴页性格卡：与饱食度等指标同尺寸，排在同一行四格里。
 *
 * [MOCK] MOCK_PERSONALITY 是本轮看界面用的演示数据，字段与 PersonaBlock 一致；
 * 接入真实人格后由上层传入 persona.main / persona.recent，并去掉 demo 标记。
 */
import { ChevronRight, Sparkles } from 'lucide-react'
import { MIN_SAMPLE, type PersonaBlock } from '@/lib/persona'

export const MOCK_PERSONALITY: { main: PersonaBlock; recent: PersonaBlock } = {
  main: {
    type: 'INFP',
    // 与 PersonaPanel 的示例知识分布（26 张）算出来的一致：E42 / S46 / T46 / J46
    axes: { EI: 42, SN: 46, TF: 46, JP: 46 },
    sample: 26,
    undetermined: []
  },
  recent: {
    type: 'ENFP',
    axes: { EI: 62, SN: 29, TF: 44, JP: 39 },
    sample: 9,
    undetermined: []
  }
}

export default function PersonalityHighlight({
  main,
  recent,
  demo,
  onOpen
}: {
  main: PersonaBlock | null
  recent: PersonaBlock | null
  demo: boolean
  onOpen: () => void
}) {
  const recentType = recent ? (recent.fallback && main?.type ? main.type : recent.type) : null
  const note = !main
    ? `观察中 · 满 ${MIN_SAMPLE} 张生成`
    : recent?.fallback
      ? `副 ${recentType ?? '——'} · 近期样本不足，沿用主性格`
      : `副 ${recentType ?? '——'} · ${recent?.sample ?? 0} 张`

  return (
    <button
      type="button"
      className="panel personality-highlight"
      onClick={onOpen}
      aria-label={
        main
          ? `主性格 ${main.type ?? '——'}，副性格 ${recentType ?? '——'}，查看性格详情`
          : '性格观察中，查看性格详情'
      }
    >
      <Sparkles size={20} />
      <span>性格 {demo && <em>演示数据</em>}</span>
      <strong>{main?.type ?? '——'}</strong>
      <small>{note}</small>
      <ChevronRight size={14} className="ph-chevron" />
    </button>
  )
}
