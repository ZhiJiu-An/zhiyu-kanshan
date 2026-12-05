import type { KnowledgeCard, ReadingItem } from '@shared/types'
import {
  ArrowUpRight,
  Bookmark,
  BookOpen,
  CheckCheck,
  ChevronRight,
  ExternalLink,
  Search
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { buildCard } from '@/lib/card'
import { baseNameOf } from '@/lib/category'
import { useApp } from '@/stores/app'
import { toUiCard } from './bridge'
import CategoryFilter from './components/CategoryFilter'
import type { Card } from './data'
import type { ReferenceItem } from './discover/askPrompt'
import DetailDrawer, { type DetailItem } from './discover/DetailDrawer'
import { useAsk } from './discover/useAsk'
import FavoritesPanel from './FavoritesPanel'
import './styles/knowledge.css'

type Props = {
  section: string
  onSection: (s: string) => void
  query: string
  onQuery: (s: string) => void
  onOpen: (c: Card) => void
  notify: (t: string) => void
}

const SOURCE_LABEL: Record<ReadingItem['source'], string> = {
  discover: '发现页收藏',
  reader: '阅读器收藏',
  manual: '手动添加'
}

export default function KnowledgeLibrary({ section, onSection, query, onQuery, onOpen, notify }: Props) {
  const {
    cards,
    readingItems,
    addCard,
    settleCard,
    setReadingItemRead,
    setReadingItemCard,
    removeReadingItem
  } = useApp()
  const [filter, setFilter] = useState('全部')
  const [savedBaseFilter, setSavedBaseFilter] = useState('全部')
  const [baseFilter, setBaseFilter] = useState('全部')
  const [active, setActive] = useState<ReadingItem | null>(null)
  const savedAsk = useAsk()
  // 列表只在源数据或筛选条件变化时重建，开关抽屉不触发全量过滤
  const visibleItems = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const match = (text: string) => text.toLowerCase().includes(needle)
    return readingItems.filter(
      (r) =>
        match(r.title + r.summary + r.author) &&
        (filter === '全部' || (filter === '已读') === Boolean(r.readAt)) &&
        (savedBaseFilter === '全部' || baseNameOf(r.baseId) === savedBaseFilter)
    )
  }, [readingItems, filter, savedBaseFilter, query])
  const savedBaseCount = (t: string) =>
    readingItems.filter((r) => t === '全部' || baseNameOf(r.baseId) === t).length
  const uiCards = useMemo(() => cards.map((c) => toUiCard(c)), [cards])
  const visibleCards = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return uiCards.filter(
      (c) =>
        (baseFilter === '全部' || c.tag === baseFilter) &&
        (c.title + c.summary + c.note).toLowerCase().includes(needle)
    )
  }, [uiCards, baseFilter, query])
  const baseCount = (t: string) => uiCards.filter((c) => t === '全部' || c.tag === t).length
  const pending = useMemo(() => readingItems.filter((r) => !r.readAt).length, [readingItems])

  const cardOf = (r: ReadingItem): KnowledgeCard | undefined => {
    if (r.cardId) {
      const hit = cards.find((c) => c.id === r.cardId)
      if (hit) return hit
    }
    return r.url ? cards.find((c) => c.source.url === r.url) : undefined
  }
  const toDetail = (r: ReadingItem): DetailItem => ({
    title: r.title,
    url: r.url,
    summary: r.summary,
    author: r.author || (r.platform === 'zhihu' ? '知乎' : '网页'),
    kind: r.platform === 'web' ? 'web' : 'zhihu'
  })
  const openCard = (c: KnowledgeCard) => {
    setActive(null)
    savedAsk.reset()
    onOpen(toUiCard(c))
  }
  const openReading = (r: ReadingItem) => {
    savedAsk.reset()
    setActive(r)
  }
  const closeReading = () => {
    setActive(null)
    savedAsk.reset()
  }

  const explainActive = () => {
    if (!active) return
    const seed: ReferenceItem = {
      title: active.title,
      url: active.url,
      summary: active.summary,
      kind: 'zhihu'
    }
    void savedAsk.ask(active.title, { seed })
  }

  const saveActive = async () => {
    if (!active) return
    const existing = cardOf(active)
    if (existing) {
      if (!active.cardId) await setReadingItemCard(active.id, existing.id)
      notify('这条内容已有知识卡')
      openCard(existing)
      return
    }
    const answer = savedAsk.answer.trim()
    const card = buildCard({
      title: active.title,
      url: active.url,
      author: active.author || (active.platform === 'zhihu' ? '知乎' : '网页'),
      summary: active.summary,
      answer,
      platform: active.platform
    })
    try {
      await addCard(card)
      await setReadingItemCard(active.id, card.id)
      notify('已保存知识卡，看山正在归类…')
      try {
        const res = await window.api.classify(active.title, active.summary || answer)
        await settleCard(card.id, res)
        notify(res.confidence >= 0.5 ? '归类完成' : '没把握，先放进收件箱了')
      } catch {
        notify('归类失败，已留在收件箱')
      }
    } catch {
      notify('保存知识卡失败，请稍后再试')
    }
  }

  return (
    <>
      <div className="stat-row">
        <div>
          <Bookmark />
          <strong>{readingItems.length}</strong>
          <span>篇收藏文章</span>
        </div>
        <div>
          <BookOpen />
          <strong>{pending}</strong>
          <span>篇待读</span>
        </div>
        <div>
          <CheckCheck />
          <strong>{uiCards.length}</strong>
          <span>张知识卡</span>
        </div>
      </div>
      <div className="tabs library-main-tabs">
        {['收藏文章', '知识卡', '知乎收藏'].map((t) => (
          <button key={t} className={section === t ? 'active' : ''} onClick={() => onSection(t)}>
            {t}
          </button>
        ))}
        <div className="inline-search">
          <Search size={16} />
          <input
            placeholder={section === '知乎收藏' ? '知乎收藏不参与搜索' : '搜索我的知识'}
            value={section === '知乎收藏' ? '' : query}
            onChange={(e) => onQuery(e.target.value)}
            disabled={section === '知乎收藏'}
          />
        </div>
      </div>
      <div className="library-explanation">
        {section === '收藏文章'
          ? '收藏是以后看：打开原文不会自动算已读，点「标记读完」才进入已读。取消收藏不会删除由它生成的知识卡。'
          : section === '知识卡'
            ? '知识卡是你留下的收获，独立于文章阅读状态；不再需要的卡片可以直接删除。'
            : '知乎收藏是只读同步：只展示标题、作者、摘要，不写入本地，也不参与搜索。'}
      </div>
      {section === '收藏文章' && (
        <>
          <div className="filter-row" aria-label="文章阅读状态">
            {['全部', '待读', '已读'].map((t) => (
              <button key={t} className={filter === t ? 'active' : ''} onClick={() => setFilter(t)}>
                {t}
              </button>
            ))}
          </div>
          <CategoryFilter
            value={savedBaseFilter}
            onChange={setSavedBaseFilter}
            count={savedBaseCount}
            label="收藏文章分类"
          />
          <div className="library-articles">
            {visibleItems.map((r) => {
              const done = Boolean(r.readAt)
              return (
                <article
                  className="library-article"
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`查看详情：${r.title}`}
                  onClick={() => openReading(r)}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      openReading(r)
                    }
                  }}
                >
                  <div className="library-link-icon">
                    <ExternalLink size={25} />
                  </div>
                  <div className="library-article-copy">
                    <span className="mini-tag">
                      {done ? '已读' : '待读'} · {SOURCE_LABEL[r.source]}
                    </span>{' '}
                    <span className="mini-tag">{r.baseId ? baseNameOf(r.baseId) : '归类中'}</span>
                    <h3>{r.title}</h3>
                    <p>
                      {r.author ? `${r.author} · ` : ''}
                      {r.summary ? r.summary.slice(0, 90) : '没有摘要，只保存了链接'}
                    </p>
                    <div className="button-row">
                      <button
                        className="text-button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void window.api.openExternal(r.url)
                          notify('已在浏览器打开收藏原文')
                        }}
                      >
                        打开原文 <ExternalLink size={12} />
                      </button>
                      <button
                        className="text-button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void setReadingItemRead(r.id, !done)
                        }}
                      >
                        {done ? '重新加入待读' : '标记读完'}
                      </button>
                      {r.cardId && <span className="mini-tag">已生成知识卡</span>}
                      <button
                        className="text-button"
                        onClick={(e) => {
                          e.stopPropagation()
                          void removeReadingItem(r.id)
                          notify('已取消收藏，知识卡不受影响')
                        }}
                      >
                        取消收藏
                      </button>
                    </div>
                  </div>
                </article>
              )
            })}
            {!visibleItems.length && (
              <div className="empty">
                <Bookmark />
                <h3>{readingItems.length === 0 ? '收藏文章还是空的' : '没有符合筛选条件的收藏'}</h3>
                <p>去发现页收藏，或点右上角「添加内容」粘贴链接；这里不会显示示例文章。</p>
              </div>
            )}
          </div>
        </>
      )}
      {section === '知识卡' && (
        <>
          <CategoryFilter value={baseFilter} onChange={setBaseFilter} count={baseCount} label="知识库分类" />
          <div className="knowledge-grid">
            {visibleCards.map((c) => (
              <button className="knowledge-card" key={c.id} onClick={() => onOpen(c)}>
                <span className="knowledge-label">
                  <BookOpen size={14} />
                  {c.tag}
                  <ArrowUpRight size={16} />
                </span>
                <h3>{c.title}</h3>
                <p>{c.summary}</p>
                {c.note && <blockquote>“{c.note}”</blockquote>}
                <footer>
                  <span>{c.date}</span>
                  <span>
                    查看知识卡 <ChevronRight size={13} />
                  </span>
                </footer>
              </button>
            ))}
            {!visibleCards.length && (
              <div className="empty">
                <BookOpen />
                <h3>{baseFilter === '全部' ? '这里还没有知识卡' : `「${baseFilter}」下还没有知识卡`}</h3>
                <p>点击「学到了」留下收获；不需要的卡片可以删除。</p>
              </div>
            )}
          </div>
        </>
      )}
      {section === '知乎收藏' && <FavoritesPanel notify={notify} />}
      <DetailDrawer
        item={active ? toDetail(active) : null}
        ask={savedAsk}
        saved={Boolean(active && cardOf(active))}
        readingSaved
        allowEmptySave
        themeLabel={active ? `收藏文章 · ${active.platform === 'web' ? '全网' : '知乎'}` : undefined}
        saveHint="可以不发起直答直接保存，之后在知识卡详情里补充直答。"
        onExplain={explainActive}
        onSave={() => void saveActive()}
        onOpenSaved={() => {
          const c = active && cardOf(active)
          if (c) openCard(c)
        }}
        onRemoveReading={() => {
          if (!active) return
          void removeReadingItem(active.id)
          notify('已取消收藏，知识卡不受影响')
          closeReading()
        }}
        onClose={closeReading}
        onOpenUrl={(url) => {
          void window.api.openExternal(url)
          notify('已在浏览器打开收藏原文')
        }}
      />
    </>
  )
}
