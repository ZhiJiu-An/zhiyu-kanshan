/** 桌宠气泡里的基础展示部件：小标题、标题、按钮、菜单行 */
import type React from 'react'

export function Head({ text, extra }: { text: string; extra?: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        fontSize: 10.5,
        color: '#7a86a0',
        marginBottom: 3
      }}
    >
      <span>{text}</span>
      {extra && <span style={{ marginLeft: 'auto' }}>{extra}</span>}
    </div>
  )
}

export function Title({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        fontWeight: 500,
        color: '#3d4a68',
        display: '-webkit-box',
        WebkitLineClamp: 3,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden'
      }}
    >
      {children}
    </div>
  )
}

export function Btn({
  children,
  onClick,
  primary,
  ghost
}: {
  children: React.ReactNode
  onClick: () => void
  primary?: boolean
  ghost?: boolean
}) {
  return (
    <button
      data-nodrag="1"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      style={{
        font: 'inherit',
        fontSize: 11,
        padding: '3px 10px',
        borderRadius: 999,
        cursor: 'pointer',
        transition: 'background .12s ease, border-color .12s ease, color .12s ease',
        border: primary ? 'none' : '1px solid rgba(66,105,220,.18)',
        background: primary ? '#4269dc' : ghost ? 'transparent' : '#f4f7ff',
        color: primary ? '#fff' : ghost ? '#7a86a0' : '#3d4a68'
      }}
    >
      {children}
    </button>
  )
}

export function MenuRow({
  children,
  onClick,
  hint,
  danger
}: {
  children: React.ReactNode
  onClick: () => void
  hint?: string
  danger?: boolean
}) {
  return (
    <button
      type="button"
      role="menuitem"
      data-nodrag="1"
      className={`pet-menu-row${danger ? ' pet-menu-danger' : ''}`}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <span className="grow">{children}</span>
      {hint && <span className="kbd">{hint}</span>}
    </button>
  )
}
