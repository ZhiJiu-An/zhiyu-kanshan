/** 全局提示条 */
import { Check, X } from 'lucide-react'

export default function Toast({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="toast" role="status">
      <span>
        <Check size={16} />
      </span>
      {text}
      <button onClick={onClose} aria-label="关闭提示">
        <X size={15} />
      </button>
    </div>
  )
}
