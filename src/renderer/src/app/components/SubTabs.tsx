/**
 * 次级页签：用于性格、共同记忆等模块内部的分页。
 * 语义与页面主 Tab 一致（tablist / tab / tabpanel），视觉层级更轻。
 */

import type { KeyboardEvent, ReactNode } from 'react'

export interface SubTabItem<K extends string> {
  key: K
  label: string
}

interface Props<K extends string> {
  items: readonly SubTabItem<K>[]
  active: K
  onChange: (key: K) => void
  /** id 前缀，用于 tab 与 tabpanel 的 aria 关联 */
  idPrefix: string
  /** 读屏用的组名 */
  label: string
}

export default function SubTabs<K extends string>({ items, active, onChange, idPrefix, label }: Props<K>) {
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const index = items.findIndex((i) => i.key === active)
    if (index < 0) return
    let next = index
    if (e.key === 'ArrowRight') next = (index + 1) % items.length
    else if (e.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = items.length - 1
    else return
    e.preventDefault()
    onChange(items[next].key)
    document.getElementById(`${idPrefix}-tab-${items[next].key}`)?.focus()
  }

  return (
    <div className="subtabs" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((item) => {
        const selected = item.key === active
        return (
          <button
            key={item.key}
            id={`${idPrefix}-tab-${item.key}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${item.key}`}
            tabIndex={selected ? 0 : -1}
            className={selected ? 'active' : ''}
            onClick={() => onChange(item.key)}
          >
            {item.label}
          </button>
        )
      })}
    </div>
  )
}

/** 子页面板：两个页面都保留挂载，用 hidden 切换，避免切页时重新订阅数据 */
export function SubPanel({
  idPrefix,
  itemKey,
  active,
  children
}: {
  idPrefix: string
  itemKey: string
  active: string
  children: ReactNode
}) {
  return (
    <div
      id={`${idPrefix}-panel-${itemKey}`}
      role="tabpanel"
      aria-labelledby={`${idPrefix}-tab-${itemKey}`}
      hidden={itemKey !== active}
    >
      {children}
    </div>
  )
}
