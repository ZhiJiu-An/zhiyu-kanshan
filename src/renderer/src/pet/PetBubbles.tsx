import type { SearchScope } from '@shared/types'
import type { RefObject } from 'react'
import { Btn, Head, Title } from './PetBubbleParts'
import { type From, type Pick, shorten } from './petModel'

/** 列表：发现结果 / 搜索结果 */
export function ListBubble({
  items,
  kind,
  onOpen,
  onRefresh,
  onCollapse
}: {
  items: Pick[]
  kind: 'discover' | 'search'
  onOpen: (p: Pick) => void
  onRefresh: () => void
  onCollapse: () => void
}) {
  return (
    <>
      <Head text={kind === 'search' ? '搜到的' : '发现'} extra={`${items.length} 条`} />
      <div
        style={{
          maxHeight: 214,
          overflowY: 'auto',
          margin: '2px 0 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 1
        }}
      >
        {items.map((p) => (
          <button
            key={p.url}
            type="button"
            data-nodrag="1"
            onClick={() => onOpen(p)}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              font: 'inherit',
              padding: '6px 7px',
              borderRadius: 8,
              border: '1px solid transparent',
              background: 'transparent',
              cursor: 'pointer',
              color: '#3d4a68',
              transition: 'background .12s ease, border-color .12s ease, color .12s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = '#f2f6ff'
              e.currentTarget.style.borderColor = 'rgba(66,105,220,.14)'
              e.currentTarget.style.color = '#2f56c8'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent'
              e.currentTarget.style.borderColor = 'transparent'
              e.currentTarget.style.color = '#3d4a68'
            }}
          >
            <span
              style={{
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                lineHeight: 1.45
              }}
            >
              {p.title}
            </span>
            {p.sourceKind === 'web' && p.siteName && (
              <span style={{ display: 'block', fontSize: 10, color: '#9aa5b8', marginTop: 2 }}>
                {p.siteName}
              </span>
            )}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <Btn onClick={onRefresh}>换一批</Btn>
        <Btn ghost onClick={onCollapse}>
          收起
        </Btn>
      </div>
    </>
  )
}

/** 搜索输入 */
export function SearchBubble({
  scope,
  query,
  busy,
  inputRef,
  onScope,
  onQuery,
  onSearch,
  onCancel
}: {
  scope: SearchScope
  query: string
  busy: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onScope: (s: SearchScope) => void
  onQuery: (q: string) => void
  onSearch: () => void
  onCancel: () => void
}) {
  return (
    <>
      <Head text="搜点什么" />
      <div style={{ display: 'flex', gap: 6, marginBottom: 7 }}>
        {(['zhihu', 'global'] as const).map((s) => (
          <button
            key={s}
            type="button"
            data-nodrag="1"
            onClick={() => onScope(s)}
            style={{
              font: 'inherit',
              fontSize: 11,
              padding: '3px 10px',
              borderRadius: 999,
              cursor: 'pointer',
              transition: 'background .12s ease, border-color .12s ease, color .12s ease',
              border: `1px solid ${scope === s ? '#4269dc' : 'rgba(66,105,220,.18)'}`,
              background: scope === s ? '#4269dc' : '#f6f9ff',
              color: scope === s ? '#fff' : '#7a86a0'
            }}
          >
            {s === 'zhihu' ? '知乎' : '全网'}
          </button>
        ))}
      </div>
      <input
        ref={inputRef}
        data-nodrag="1"
        className="pet-input"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSearch()
          if (e.key === 'Escape') onCancel()
        }}
        placeholder={scope === 'global' ? '在全网里搜' : '在知乎里搜'}
        style={{
          width: '100%',
          boxSizing: 'border-box',
          font: 'inherit',
          fontSize: 12,
          padding: '6px 9px',
          borderRadius: 8,
          border: '1px solid rgba(66,105,220,.18)',
          background: '#f7f9ff',
          outline: 'none',
          color: '#3d4a68'
        }}
      />
      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
        <Btn primary onClick={onSearch}>
          {busy ? '搜索中…' : '搜索'}
        </Btn>
        <Btn ghost onClick={onCancel}>
          取消
        </Btn>
      </div>
    </>
  )
}

/** 单条卡片 */
export function CardBubble({
  item,
  from,
  onDetail,
  onCollect,
  onNext,
  onBack
}: {
  item: Pick
  from: From
  onDetail: () => void
  onCollect: (star: boolean) => void
  onNext: () => void
  onBack: () => void
}) {
  const headText =
    from === 'search'
      ? item.sourceKind === 'web'
        ? `全网 · ${item.siteName || '网页'}`
        : '搜索结果'
      : '发现'

  return (
    <>
      <Head text={headText} />
      <Title>{item.title}</Title>
      <div style={{ maxHeight: 92, overflowY: 'auto', color: '#7a86a0', marginBottom: 8 }}>
        {shorten(item.summary, 140) || '这条没有摘要，点开原文看看。'}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <Btn onClick={onDetail}>详情</Btn>
        <Btn primary onClick={() => onCollect(false)}>
          学会了
        </Btn>
        {from === 'search' && <Btn onClick={() => onCollect(true)}>收藏</Btn>}
        <Btn onClick={onNext}>换一条</Btn>
        <Btn ghost onClick={onBack}>
          返回
        </Btn>
      </div>
    </>
  )
}
