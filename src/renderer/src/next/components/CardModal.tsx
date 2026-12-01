/** 知识卡详情弹窗：摘要、直答、笔记、移动知识库与删除 */
import { ExternalLink, Trash2, X } from 'lucide-react'
import { KNOWLEDGE_BASES, type KnowledgeBaseId } from '@shared/types'
import type { Card } from '../data'

interface Props {
  card: Card
  onClose: () => void
  onChange: (c: Card) => void
  onSaveAnswer: (id: string, answer: string) => void
  onSaveNote: (id: string, note: string) => void
  onMove: (id: string, baseId: KnowledgeBaseId) => void
  onDelete: (id: string) => void
  notify: (t: string) => void
}

export default function CardModal({
  card,
  onClose,
  onChange,
  onSaveAnswer,
  onSaveNote,
  onMove,
  onDelete,
  notify
}: Props) {
  return (
    <>
      <button className="icon-button modal-close" onClick={onClose} aria-label="关闭">
        <X size={20} />
      </button>
      <span className="mini-tag">
        {card.tag} · {card.date}
      </span>
      <h2>{card.title}</h2>
      <div className="soft-box">
        <h3>摘要</h3>
        <p>{card.excerpt || card.summary}</p>
      </div>
      <label>
        知乎直答
        <textarea
          rows={10}
          value={card.answer || ''}
          placeholder="这张卡还没有直答内容，可以在这里补充。"
          onChange={(e) => onChange({ ...card, answer: e.target.value })}
          onBlur={() => onSaveAnswer(card.id, card.answer || '')}
        />
      </label>
      <label>
        我想记住的一句话
        <textarea
          rows={4}
          value={card.note}
          onChange={(e) => onChange({ ...card, note: e.target.value })}
          onBlur={() => onSaveNote(card.id, card.note)}
        />
      </label>
      <p className="fine-print">摘要与直答来自保存时的内容 · 直答和笔记失焦自动保存</p>
      <label
        className="fine-print"
        style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10 }}
      >
        知识库
        <select
          defaultValue=""
          onChange={(e) => {
            const v = e.target.value as KnowledgeBaseId
            if (!v) return
            onMove(card.id, v)
            onChange({ ...card, tag: KNOWLEDGE_BASES.find((b) => b.id === v)?.name || '其他' })
            notify('已移动到新知识库')
          }}
        >
          <option value="" disabled>
            移动到…
          </option>
          {KNOWLEDGE_BASES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <a
        className="source-link"
        href={/^https?:\/\//.test(card.source) ? card.source : undefined}
        target="_blank"
        rel="noreferrer"
      >
        查看保存的来源链接 <ExternalLink size={15} />
      </a>
      <div className="button-row">
        <button
          className="text-button danger"
          onClick={() => {
            if (window.confirm('确定删除这张知识卡吗？')) {
              onDelete(card.id)
              onClose()
              notify('知识卡已删除')
            }
          }}
        >
          <Trash2 size={15} />
          删除
        </button>
      </div>
    </>
  )
}
