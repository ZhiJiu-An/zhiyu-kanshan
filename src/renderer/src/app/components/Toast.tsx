/** 全局提示条 */
import { Check, X } from 'lucide-react'

export default function Toast({
  text,
  onClose,
  onClick
}: {
  text: string
  onClose: () => void
  /** 有动作时整条文字可点击，例如「点击修改」 */
  onClick?: () => void
}) {
  return (
    <div className="toast" role="status">
      <span>
        <Check size={16} />
      </span>
      {onClick ? (
        <button type="button" className="toast-link" onClick={onClick}>
          {text}
        </button>
      ) : (
        text
      )}
      <button type="button" onClick={onClose} aria-label="关闭提示">
        <X size={15} />
      </button>
    </div>
  )
}
