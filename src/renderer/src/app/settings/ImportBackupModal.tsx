/**
 * 导入备份时选择「合并 / 替换」的确认弹窗。
 */

import { Upload } from 'lucide-react'
import type { ImportMode, ParsedBackup } from '@/lib/backup'

interface Props {
  pending: ParsedBackup
  onCancel: () => void
  onImport: (mode: ImportMode) => void
}

export function ImportBackupModal({ pending, onCancel, onImport }: Props) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <section className="modal" role="dialog" aria-modal="true" aria-label="选择导入方式">
        <span className="modal-icon">
          <Upload />
        </span>
        <h2>要怎样导入这份备份？</h2>
        <p>
          备份含知识卡 {pending.payload.cards.length} 张、收藏文章 {pending.payload.readingItems.length}{' '}
          篇、打卡 {pending.payload.visits.length} 天
          {pending.exportedAt ? ` · 导出于 ${new Date(pending.exportedAt).toLocaleString('zh-CN')}` : ''}。
        </p>
        <div className="soft-box">
          <h3>合并（推荐）</h3>
          <p>保留现有内容，同一条记录以备份为准。适合把另一台设备的知识卡并过来。</p>
        </div>
        <div className="soft-box">
          <h3>替换</h3>
          <p>先清空现有知识卡与收藏文章，再写入备份内容。适合换机迁移或回滚一次误删。</p>
        </div>
        <div className="button-row settings-actions">
          <button className="button primary" onClick={() => onImport('merge')}>
            合并导入
          </button>
          <button className="button" onClick={() => onImport('replace')}>
            替换导入
          </button>
          <button className="text-button" onClick={onCancel}>
            取消
          </button>
        </div>
      </section>
    </div>
  )
}
