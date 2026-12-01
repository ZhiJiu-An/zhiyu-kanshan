/** 六个页面共用的页头：overline + 主标题 + 副标题 + 右侧操作位 */
import React from 'react'

export default function Heading({
  label,
  sub,
  action
}: {
  label: string
  sub: string
  action?: React.ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <span className="overline">KANSHAN · YOUR KNOWLEDGE COMPANION</span>
        <h1>{label}</h1>
        <p>{sub}</p>
      </div>
      {action}
    </div>
  )
}
