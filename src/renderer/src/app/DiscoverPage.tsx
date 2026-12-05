import type { KnowledgeBaseId, QuotaItem } from '@shared/types'
import { ArrowRight, ChevronLeft, ChevronRight, Compass, Flame, Globe, RefreshCw, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { buildCard } from '@/lib/card'
import { baseNameOf } from '@/lib/category'
import { useApp } from '@/stores/app'
import AnswerPanel from './discover/AnswerPanel'
import AskPanel, { type AskPrefs } from './discover/AskPanel'
import type { ReferenceItem } from './discover/askPrompt'
import CardGrid from './discover/CardGrid'
import DetailDrawer from './discover/DetailDrawer'
import GlobalSection from './discover/GlobalSection'
import { useAsk } from './discover/useAsk'
import { type FeedItem, useDiscoverFeed } from './discover/useDiscoverFeed'

const PREF_KEY = 'discover.askPrefs'
/** 每页 12 条 = 3 列 × 4 行；热榜最多 30 条，分 3 页 */
const PAGE_SIZE = 12

// 页面切走会卸载本组件，用模块级游标记住已消费的 nonce，避免返回时重复搜索 / 重开抽屉
let consumedSearchNonce = 0
let consumedFocusNonce = 0

function readPrefs(): AskPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || 'null')
    if (raw && typeof raw.zhihu === 'boolean' && typeof raw.web === 'boolean') return raw
  } catch {
    /* 忽略损坏的本地偏好 */
  }
  return { zhihu: true, web: false }
}

interface DiscoverPageProps {
  notify: (text: string) => void
  /** 知识卡归类完成：交给外层显示「已归类到…点击修改」的可点击提示 */
  onCardSettled?: (cardId: string, baseName: string) => void
  initialSearch?: { q: string; n: number }
  focusTarget?: { url: string; n: number } | null
}

export default function DiscoverPage({
  notify,
  onCardSettled,
  initialSearch,
  focusTarget
}: DiscoverPageProps) {
  const { cards, addCard, settleCard, quota, loadQuota, loadConfig, demoMode, readingItems, addReadingItem } =
    useApp()
  const feed = useDiscoverFeed(loadQuota)
  const free = useAsk()
  const itemAsk = useAsk()
  /** reset 是稳定的 useCallback；只依赖它，避免每次渲染都重建 openItem */
  const resetItemAsk = itemAsk.reset

  const [input, setInput] = useState('')
  const [prefs, setPrefs] = useState<AskPrefs>(readPrefs)
  const [active, setActive] = useState<FeedItem | null>(null)
  const [freeSaved, setFreeSaved] = useState(false)
  const [itemSaved, setItemSaved] = useState<string[]>([])
  const [page, setPage] = useState(1)

  const totalPages = Math.max(1, Math.ceil(feed.shown.length / PAGE_SIZE))
  const current = Math.min(page, totalPages)
  const pageItems = feed.shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)

  const notifyRef = useRef(notify)
  notifyRef.current = notify

  useEffect(() => {
    void loadQuota()
    void loadConfig()
  }, [loadQuota, loadConfig])

  useEffect(() => {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(prefs))
    } catch {
      /* 本地存储失败不影响提问 */
    }
  }, [prefs])

  // 切换主题或重新搜索后回到第一页；这三项只作为触发器，不在 effect 内读取
  // biome-ignore lint/correctness/useExhaustiveDependencies: 触发式依赖，值变化即重置页码
  useEffect(() => {
    setPage(1)
  }, [feed.topic, feed.mode, feed.searched])

  const searchRef = useRef(feed.searchZhihu)
  searchRef.current = feed.searchZhihu
  const searchNonce = initialSearch?.n ?? 0
  useEffect(() => {
    if (!searchNonce || searchNonce <= consumedSearchNonce || !initialSearch?.q) return
    consumedSearchNonce = searchNonce
    setInput(initialSearch.q)
    setActive(null)
    void searchRef.current(initialSearch.q)
  }, [searchNonce, initialSearch?.q])

  const openUrl = useCallback((url: string) => {
    if (!url) {
      notifyRef.current('这条内容没有可打开的原文链接')
      return
    }
    void window.api.openExternal(url)
  }, [])

  // 「收藏文章」只进待读清单，不生成知识卡
  const saveReading = useCallback(
    async (item: FeedItem) => {
      const ok = await addReadingItem({
        url: item.url,
        title: item.title,
        author: item.author,
        summary: item.summary,
        platform: item.kind === 'web' ? 'web' : 'zhihu',
        source: 'discover'
      })
      notifyRef.current(ok ? '已加入收藏文章 · 待读' : '这条已在收藏文章里')
    },
    [addReadingItem]
  )

  const openItem = useCallback(
    (item: FeedItem) => {
      if (item.kind === 'web') {
        openUrl(item.url)
        return
      }
      resetItemAsk()
      setActive(item)
    },
    [resetItemAsk, openUrl]
  )

  const askQuestion = (text?: string) => {
    const q = (text ?? input).trim()
    if (!q) return
    if (text) setInput(text)
    setActive(null)
    itemAsk.reset()
    setFreeSaved(false)
    void free.ask(q, { withZhihu: prefs.zhihu && !zhihuOut, withWeb: prefs.web && !globalOut })
  }

  const followUp = (q: string) => {
    const context = `问：${free.question}\n答：${free.answer}`
    setInput(q)
    setFreeSaved(false)
    void free.ask(q, { withZhihu: prefs.zhihu && !zhihuOut, withWeb: prefs.web && !globalOut, context })
  }

  const storeCard = async (input: {
    title: string
    url: string
    author: string
    summary: string
    answer: string
  }): Promise<boolean> => {
    if (cards.some((c) => c.source.url === input.url)) {
      notifyRef.current('这条内容已有知识卡，可以去「我的知识」里补充笔记')
      return true
    }
    try {
      const card = buildCard({ ...input, platform: 'zhihu' })
      await addCard(card)
      notifyRef.current('已保存知识卡，看山正在归类…')
      try {
        await window.api.setPetState('eating')
      } catch {
        /* 桌宠窗口不在线时忽略 */
      }
      try {
        const r = await window.api.classify(input.title, input.summary || input.answer)
        await settleCard(card.id, r)
        // 与 settleCard 的落库规则保持一致：置信度不足一律进收件箱
        const baseId = (r.confidence >= 0.5 ? r.baseId : 'inbox') as KnowledgeBaseId
        const baseName = baseNameOf(baseId)
        if (onCardSettled) onCardSettled(card.id, baseName)
        else notifyRef.current(`已归类到「${baseName}」`)
      } catch {
        if (onCardSettled) onCardSettled(card.id, '收件箱')
        else notifyRef.current('归类失败，已留在收件箱')
      }
      return true
    } catch {
      notifyRef.current('保存知识卡失败，请稍后再试')
      return false
    }
  }

  const saveFree = async () => {
    if (!free.answer.trim() || freeSaved) return
    const ok = await storeCard({
      title: free.question,
      url: `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(free.question)}`,
      author: '知乎搜索',
      summary: free.background[0]?.summary ?? '',
      answer: free.answer
    })
    // 保存失败保持未保存态，用户可以再点一次
    if (ok) setFreeSaved(true)
  }

  const explainActive = () => {
    if (!active) return
    const seed: ReferenceItem = {
      title: active.title,
      url: active.url,
      summary: active.summary,
      siteName: active.siteName,
      kind: 'zhihu'
    }
    void itemAsk.ask(active.title, { seed, withWeb: prefs.web && !globalOut })
  }

  const saveActive = async () => {
    if (!active || !itemAsk.answer.trim() || itemSaved.includes(active.url)) return
    const ok = await storeCard({
      title: active.title,
      url: active.url,
      author: active.author,
      summary: active.summary,
      answer: itemAsk.answer
    })
    if (ok) setItemSaved((prev) => [...prev, active.url])
  }

  // 桌宠 / 托盘传来的 focusItem：按 URL 定位卡片，找不到时提示且不打开空抽屉
  const pendingFocus = useRef<string | null>(null)
  const itemsRef = useRef(feed.items)
  itemsRef.current = feed.items
  const globalRef = useRef(feed.globalItems)
  globalRef.current = feed.globalItems
  const loadStateRef = useRef({ loading: feed.loading, searching: feed.searching })
  loadStateRef.current = { loading: feed.loading, searching: feed.searching }

  const tryFocus = useCallback(() => {
    const url = pendingFocus.current
    if (!url) return

    const found = [...itemsRef.current, ...globalRef.current].find((i) => i.url === url)
    if (found) {
      pendingFocus.current = null
      if (found.kind === 'web') openUrl(found.url)
      else {
        resetItemAsk()
        setActive(found)
      }
      return
    }

    if (!loadStateRef.current.loading && !loadStateRef.current.searching) {
      pendingFocus.current = null
      notifyRef.current('没有在当前列表里找到这条内容，先搜索一下试试')
    }
  }, [resetItemAsk, openUrl])

  const focusNonce = focusTarget?.n ?? 0
  useEffect(() => {
    if (!focusNonce || focusNonce <= consumedFocusNonce || !focusTarget?.url) return
    consumedFocusNonce = focusNonce
    pendingFocus.current = focusTarget.url
    tryFocus()
  }, [focusNonce, focusTarget?.url, tryFocus])

  // 列表或加载状态变化后重新尝试定位待打开条目；tryFocus 读的是 ref，这里靠依赖触发
  // biome-ignore lint/correctness/useExhaustiveDependencies: 触发式依赖，数据到达后重试定位
  useEffect(() => {
    tryFocus()
  }, [feed.items, feed.globalItems, feed.loading, feed.searching, tryFocus])

  const remaining = (id: QuotaItem['APIID']) => quota.find((q) => q.APIID === id)
  const hotUpdated = feed.fetchedAt
    ? new Date(feed.fetchedAt).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      })
    : ''
  const zhihuQuota = remaining('zhihu_search')
  const globalQuota = remaining('global_search')
  const zhihuOut = !!zhihuQuota && zhihuQuota.RemainingQuota <= 0
  const globalOut = !!globalQuota && globalQuota.RemainingQuota <= 0

  // 额度用完时把对应开关自动关掉，避免用户看到「开着但没生效」
  useEffect(() => {
    if (!zhihuOut && !globalOut) return
    setPrefs((p) => {
      const next = {
        zhihu: zhihuOut ? false : p.zhihu,
        web: globalOut ? false : p.web
      }
      return next.zhihu === p.zhihu && next.web === p.web ? p : next
    })
  }, [zhihuOut, globalOut])

  return (
    <div className="page discover-page">
      <div className="page-heading">
        <div>
          <h1>发现</h1>
          <p>先看今天发生了什么，也可以直接问一个你好奇的问题。</p>
        </div>
        <span className="pill">
          <Compass size={15} />
          知乎热榜 · 搜索 · 直答
        </span>
      </div>

      {demoMode && <p className="fine-print">演示模式已开启：搜索和直答返回本地快照，不消耗真实额度。</p>}

      <AskPanel
        input={input}
        onInput={setInput}
        onSubmit={askQuestion}
        busy={free.phase === 'seeking' || free.phase === 'streaming'}
        seeking={free.phase === 'seeking'}
        prefs={prefs}
        onPrefs={setPrefs}
        quota={quota}
      />

      {free.phase !== 'idle' && (
        <AnswerPanel
          tag="自由提问 · 知乎直答实时生成"
          title={free.question}
          phase={free.phase}
          answer={free.answer}
          fail={free.fail}
          note={free.note}
          demo={free.demo}
          reason={free.reason}
          withContext={free.withContext}
          background={free.background}
          furtherReading={free.furtherReading}
          saved={freeSaved}
          onSave={() => void saveFree()}
          onRetry={free.retry}
          onClose={free.reset}
          onFollowUp={followUp}
          onOpenRef={openUrl}
        />
      )}

      <div className="section-heading discover-sources">
        <h2>
          {feed.mode === 'hot' ? (
            <>
              <Flame size={18} />
              看山的今日发现
            </>
          ) : (
            <>
              <Search size={18} />「{feed.searched}」的搜索结果
            </>
          )}
        </h2>
        {feed.mode === 'hot' && hotUpdated && <span className="muted">更新于 {hotUpdated}</span>}
        {feed.mode === 'hot' &&
          (feed.demo ? (
            <button
              className="text-button discover-source is-demo"
              type="button"
              title={feed.reason || '热榜接口不可用，当前展示本地快照'}
              onClick={() => void feed.loadHot(true)}
            >
              <RefreshCw size={13} />
              本地快照 · {feed.reason ? feed.reason.slice(0, 24) : '接口不可用'} · 重试
            </button>
          ) : (
            <span className="muted discover-source">真实接口</span>
          ))}
        <div className="heading-actions">
          {feed.mode !== 'hot' && (
            <button className="text-button" onClick={() => void feed.loadHot()}>
              回热榜
              <ArrowRight size={14} />
            </button>
          )}
          {feed.mode === 'zhihu' && !feed.globalItems.length && (
            <button
              className="text-button"
              disabled={!feed.searched || globalOut}
              onClick={() => void feed.supplementGlobal()}
            >
              补充全网参考
              <Globe size={13} />
            </button>
          )}
        </div>
      </div>

      {feed.fail && (
        <div className="soft-box">
          <h3>没有拿到结果</h3>
          <p>{feed.fail}</p>
          <button className="text-button" onClick={feed.clearFail}>
            知道了
          </button>
        </div>
      )}

      {feed.items.length > 0 && (
        <div className="filter-row discover-filters">
          <button className={feed.topic === 'all' ? 'active' : ''} onClick={() => feed.setTopic('all')}>
            全部<span>{feed.items.length}</span>
          </button>
          {feed.topics.map((t) => (
            <button
              key={t.id}
              className={feed.topic === t.id ? 'active' : ''}
              onClick={() => feed.setTopic(t.id)}
            >
              {t.label}
              <span>{feed.counts[t.id]}</span>
            </button>
          ))}
          {feed.otherCount > 0 && (
            <button className={feed.topic === 'other' ? 'active' : ''} onClick={() => feed.setTopic('other')}>
              其他<span>{feed.otherCount}</span>
            </button>
          )}
          {totalPages > 1 && (
            <div className="discover-pager">
              <button
                className="pager-step"
                disabled={current <= 1}
                onClick={() => setPage(current - 1)}
                aria-label="上一页"
              >
                <ChevronLeft size={14} />
              </button>
              <span>
                {current} / {totalPages}
              </span>
              <button
                className="pager-step"
                disabled={current >= totalPages}
                onClick={() => setPage(current + 1)}
                aria-label="下一页"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {feed.loading || feed.searching ? (
        <p className="fine-print">正在加载…</p>
      ) : (
        <CardGrid
          items={pageItems}
          onOpen={openItem}
          emptyText={
            feed.topic === 'all'
              ? '这一路还没有内容，换个关键词搜搜看。'
              : '这个主题下暂时没有内容，切回「全部」看看。'
          }
        />
      )}

      <GlobalSection items={feed.globalItems} onOpen={(item) => openUrl(item.url)} />

      {feed.searched && feed.mode === 'zhihu' && feed.items.length > 0 && (
        <section className="panel voices-panel">
          <div className="section-heading">
            <h2>这个问题下，大家怎么说</h2>
            <span className="muted">来自知乎搜索结果 · 仅摘要</span>
          </div>
          <div className="voice-grid">
            {feed.items.slice(0, 3).map((item, i) => (
              <button className="voice" key={`${item.url}-${i}`} onClick={() => openItem(item)}>
                <strong>{item.title}</strong>
                <p>{item.summary}</p>
                <span>{item.author}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <DetailDrawer
        item={active}
        ask={itemAsk}
        saved={!!active && itemSaved.includes(active.url)}
        readingSaved={!!active && readingItems.some((r) => r.url === active.url)}
        onSaveReading={() => {
          if (active) void saveReading(active)
        }}
        onExplain={explainActive}
        onSave={() => void saveActive()}
        onClose={() => {
          setActive(null)
          itemAsk.reset()
        }}
        onOpenUrl={openUrl}
      />
    </div>
  )
}
