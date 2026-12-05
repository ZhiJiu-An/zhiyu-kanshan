/**
 * 知乎收藏面板
 * [BACKEND] 优先读取知乎账号的收藏夹，收藏夹名即分类；收藏夹不可用时
 * 回退到 me favorites recent + 本地归类缓存。
 */

import type { FavoriteFolder, FavoriteItem } from '@shared/types'
import { Bookmark, ExternalLink, RefreshCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { baseNameOf } from '@/lib/category'
import {
  classifyFavorites,
  type FavoriteCategoryMap,
  type FavoriteRow,
  mergeFavoriteFolders
} from '@/lib/favorites'
import CategoryFilter from './components/CategoryFilter'

/** 每个收藏夹只取第一页，和 zhihu-cli 单次上限一致 */
const LIMIT = 50
/** 同时请求的收藏夹数量，避免一次拉起几十个 CLI 进程 */
const CONCURRENCY = 4
const ALL = '全部'

type Group = { folder: string; items: FavoriteItem[] }

export default function FavoritesPanel({ notify }: { notify: (t: string) => void }) {
  const [items, setItems] = useState<FavoriteRow[]>([])
  const [categories, setCategories] = useState<FavoriteCategoryMap>({})
  const [folders, setFolders] = useState<string[]>([])
  const [filter, setFilter] = useState(ALL)
  const [folderMode, setFolderMode] = useState(false)
  const [demo, setDemo] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const runRef = useRef(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: 进页面拉一次即可，load 每次渲染重建，交换依赖会反复请求
  useEffect(() => {
    void load()
  }, [])

  /** 并发拉取每个收藏夹的第一页；单个失败只计数，不影响其他收藏夹 */
  async function loadGroups(list: FavoriteFolder[], run: number) {
    const queue = [...list]
    const groups: Group[] = []
    let failed = 0
    const worker = async () => {
      for (;;) {
        const folder = queue.shift()
        if (!folder || run !== runRef.current) return
        try {
          const res = await window.api.favoritesItems(folder.UrlToken, LIMIT)
          if (res.demo && res.reason) failed += 1
          groups.push({ folder: folder.Title, items: res.items ?? [] })
        } catch {
          failed += 1
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()))
    return { groups, failed }
  }

  /** 回退路径：最近收藏 + 本地知识库归类缓存 */
  async function loadRecent(run: number, reason = '') {
    const res = (await window.api.favorites(LIMIT)) as {
      items: FavoriteItem[]
      demo: boolean
      reason?: string
    }
    if (run !== runRef.current) return
    const list = res.items ?? []
    setFolderMode(false)
    setFolders([])
    setCategories({})
    setDemo(Boolean(res.demo))
    setItems(list.map((it) => ({ ...it, Folder: '' })))
    const why = res.reason || reason
    if (!list.length && why) setError(why)
    // 分类只补缓存里没有的 URL，逐条回写；不写入收藏正文
    void classifyFavorites(list, (map) => {
      if (run === runRef.current) setCategories(map)
    })
  }

  async function load() {
    const run = ++runRef.current
    setLoading(true)
    setError('')
    setFilter(ALL)
    setFolders([])
    setCategories({})
    setFolderMode(false)
    try {
      const res = await window.api.favoritesLists(LIMIT)
      if (run !== runRef.current) return
      const list = (res.folders ?? []).filter((f) => f?.Title && f?.UrlToken)
      if (list.length) {
        const { groups, failed } = await loadGroups(list.slice(0, LIMIT), run)
        if (run !== runRef.current) return
        // 收藏夹列表拿到了，但内容全部读取失败时按不可用处理，回退最近收藏
        if (!groups.length && failed > 0) {
          await loadRecent(run, res.reason)
          return
        }
        setItems(mergeFavoriteFolders(groups))
        setFolders([...new Set(list.map((f) => f.Title))])
        setFolderMode(true)
        setDemo(Boolean(res.demo))
        return
      }
      // 没有账号收藏夹（或列表接口失败）：回退最近收藏 + 本地归类
      await loadRecent(run, res.reason)
    } catch (err) {
      if (run !== runRef.current) return
      try {
        await loadRecent(run, err instanceof Error ? err.message : String(err))
      } catch {
        if (run !== runRef.current) return
        setItems([])
        setError('请求知乎收藏失败：可能是未配置 Access Secret，或网络不可用。')
      }
    } finally {
      if (run === runRef.current) setLoading(false)
    }
  }

  const categoryName = (it: FavoriteRow) => (folderMode ? it.Folder : baseNameOf(categories[it.Url]))
  const visibleItems = items.filter((it) => filter === ALL || categoryName(it) === filter)
  const categoryCount = (name: string) =>
    items.filter((it) => name === ALL || categoryName(it) === name).length

  return (
    <section className="panel" style={{ marginBottom: 18 }}>
      <div className="section-heading">
        <h2>
          <Bookmark size={18} />
          知乎收藏
          <span className="mini-tag">真实接口</span>
        </h2>
        <button className="text-button" onClick={() => void load()}>
          <RefreshCw size={14} />
          {loading ? '同步中…' : demo ? '本地快照' : '刷新'}
        </button>
      </div>
      {items.length === 0 ? (
        <div className="empty" style={{ padding: '22px 0' }}>
          <Bookmark />
          <h3>{loading ? '正在同步知乎收藏…' : '没有取到知乎收藏'}</h3>
          <p>
            {loading
              ? '正在同步…'
              : error ||
                (demo
                  ? '演示模式下使用本地快照，快照里目前没有收藏。'
                  : folderMode
                    ? '收藏夹里还没有内容。'
                    : '接口没有返回收藏内容；若未配置 Access Secret，请先在设置里填写。')}
          </p>
        </div>
      ) : (
        <>
          <CategoryFilter
            value={filter}
            onChange={setFilter}
            count={categoryCount}
            label="知乎收藏分类"
            options={folderMode ? [ALL, ...folders] : undefined}
          />
          <div className="knowledge-grid">
            {visibleItems.map((it) => (
              <button
                key={`${it.Folder}:${it.Url}`}
                className="knowledge-card"
                onClick={() => {
                  void window.api.openExternal(it.Url)
                  notify('已在浏览器打开知乎收藏原文')
                }}
              >
                <span className="knowledge-label">
                  <Bookmark size={14} />
                  知乎收藏
                  <span className="mini-tag">
                    {folderMode ? it.Folder : categories[it.Url] ? baseNameOf(categories[it.Url]) : '归类中'}
                  </span>
                  <ExternalLink size={16} />
                </span>
                <h3>{it.Title}</h3>
                <p>{String(it.Summary ?? '').slice(0, 120) || '（接口未返回摘要）'}</p>
                <footer>
                  <span>{it.Author?.Name ?? '知乎'}</span>
                  <span>打开原文</span>
                </footer>
              </button>
            ))}
            {!visibleItems.length && (
              <div className="empty">
                <Bookmark />
                <h3>{folderMode ? '这个收藏夹还没有内容' : '没有该分类的知乎收藏'}</h3>
                <p>
                  {folderMode
                    ? '切换收藏夹可以查看其他内容；每个收藏夹只展示第一页。'
                    : '切换分类可以查看其他收藏；分类只保存在本地，不影响知乎账号。'}
                </p>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  )
}
