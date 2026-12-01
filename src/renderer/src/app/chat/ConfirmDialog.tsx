/** 应用内确认弹窗：替代 window.confirm，样式与其余弹层一致 */
import { Trash2 } from 'lucide-react'

interface Props {
  title: string
  desc: string
  confirmText: string
  onCancel: () => void
  onConfirm: () => void
}

export default function ConfirmDialog({ title, desc, confirmText, onCancel, onConfirm }: Props) {
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <section className="modal confirm-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <span className="modal-icon">
          <Trash2 size={20} />
        </span>
        <h2>{title}</h2>
        <p>{desc}</p>
        <div className="button-row settings-actions">
          <button type="button" className="button danger-solid" onClick={onConfirm}>
            {confirmText}
          </button>
          <button type="button" className="button" onClick={onCancel}>
            取消
          </button>
        </div>
      </section>
    </div>
  )
}