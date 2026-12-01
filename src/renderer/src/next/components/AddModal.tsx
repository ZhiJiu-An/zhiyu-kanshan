/** 「添加内容」弹窗：只把链接加入收藏文章待读列表，不生成知识卡也不抓正文 */

import { ArrowRight, Plus, X } from 'lucide-react'
import { useState } from 'react'

interface Props {
  onClose: () => void
  onSubmit: (input: { url: string; title: string }) => Promise<boolean>
  onDone: (added: boolean) => void
}

export default function AddModal({ onClose, onSubmit, onDone }: Props) {
  const [link, setLink] = useState('')
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')

  return (
    <>
      <button className="icon-button modal-close" onClick={onClose} aria-label="关闭">
        <X size={20} />
      </button>
      <span className="modal-icon">
        <Plus />
      </span>
      <h2>留住一个值得探索的内容</h2>
      <p>链接会进入收藏文章的待读列表，不生成知识卡或自动抓取全文。</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            const u = new URL(link)
            if (!['http:', 'https:'].includes(u.protocol)) throw Error()
            const ok = await onSubmit({ url: u.href, title: title.trim() || u.hostname })
            setTitle('')
            setLink('')
            setError('')
            onDone(ok)
          } catch {
            setError('请输入有效的 http 或 https 链接')
          }
        }}
      >
        <label>
          内容标题
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="为这条内容起个名字"
            required
          />
        </label>
        <label>
          原文链接
          <input
            value={link}
            onChange={(e) => {
              setLink(e.target.value)
              setError('')
            }}
            placeholder="https://www.zhihu.com/…"
            required
          />
        </label>
        {error && <p className="danger">{error}</p>}
        <button className="button primary full">
          保存内容 <ArrowRight size={16} />
        </button>
      </form>
    </>
  )
}
