import { KNOWLEDGE_BASES } from '@shared/types'

export const BASE_NAMES = KNOWLEDGE_BASES.filter((b) => b.id !== 'inbox').map((b) => b.name)
export const INBOX_NAME = KNOWLEDGE_BASES.find((b) => b.id === 'inbox')?.name ?? '收件箱'
/** 固定分类全集，顺序与知识库一致 */
export const CATEGORY_OPTIONS = ['全部', INBOX_NAME, ...BASE_NAMES]

type Props = {
  value: string
  onChange: (value: string) => void
  count: (name: string) => number
  label?: string
  /** 默认是知识库固定全集；知乎收藏有收藏夹时传「全部 + 收藏夹名」 */
  options?: string[]
}

export default function CategoryFilter({ value, onChange, count, label, options }: Props) {
  return (
    <div className="filter-row" aria-label={label}>
      {(options ?? CATEGORY_OPTIONS).map((t) => (
        <button key={t} className={value === t ? 'active' : ''} onClick={() => onChange(t)}>
          {t} <span className="filter-count">{count(t)}</span>
        </button>
      ))}
    </div>
  )
}
