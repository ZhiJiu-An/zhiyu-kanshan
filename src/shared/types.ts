/**
 * 与 zhihu-cli 0.6.3 实际返回对齐的数据结构。
 * 字段名来自真实抓包（见 data/fixtures/*.json），不要凭文档猜。
 */

/** GET hot —— Data.Items[] */
export interface HotItem {
  Title: string
  Url: string
  ThumbnailUrl: string
  Summary: string
  /** 本地按关键词打的内容分类（不是接口字段），用于发现页的分类筛选 */
  topic?: string
}

/** 搜索范围：知乎站内 / 全网 */
export type SearchScope = 'zhihu' | 'global'

/** search global —— 由主进程适配后的统一结构 */
export interface GlobalSearchItem {
  Title: string
  Url: string
  Summary: string
  /** 站点名，取 URL 域名；取不到时为空字符串 */
  SiteName: string
  /** 发布时间，ISO 字符串；接口未返回时不填 */
  PublishTime?: string
  /** 权威度，接口未返回时不填 */
  Authority?: number
  /** 本地按关键词打的内容分类 */
  topic?: string
}

/** 发现页统一展示项，用来区分两条来源 */
export interface DiscoverItem extends HotItem {
  sourceKind: 'zhihu' | 'web'
  siteName?: string
  publishedAt?: string
  authority?: number
}

/** search zhihu —— Data.Items[] */
export interface SearchItem {
  Title: string
  Headline: string
  ContentType: 'Answer' | 'Article' | string
  ContentID: string
  AuthorSignature: string
  ContentText: string
  Url: string
  CommentCount: number
  VoteUpCount: number
  AuthorName: string
  AuthorAvatar: string
  AuthorBadge: string
  AuthorBadgeText: string
  EditTime: number
  CreateTime: number
  AuthorityLevel: number
  RankingScore: number
}

/** me favorites recent —— Data.Items[] */
export interface FavoriteItem {
  ContentType: 'answer' | 'article' | string
  Url: string
  CreatedAt: number
  FavTime: number
  LikeCount: number
  CommentCount: number
  FavoriteCount: number
  Title: string
  Summary: string
  Favlists: { UrlToken: number; Title: string; Url: string }[]
  Author: { Name: string; UrlToken: string; Url: string; Gender: number; Headline: string }
}

/** me favorites lists —— Data.Items[] */
export interface FavoriteFolder {
  Title: string
  Description: string
  IsPublic: boolean
  Url: string
  UrlToken: number
}

/** 八个系统知识库 + 收件箱 */
export const KNOWLEDGE_BASES = [
  { id: 'tech', name: '技术 / 编程', hint: '语言 · 框架 · 算法 · 工程实践' },
  { id: 'product', name: '科技 / 产品', hint: '硬件 · AI 动态 · 产品设计' },
  { id: 'business', name: '商业 / 职场', hint: '商业模式 · 职业发展 · 管理' },
  { id: 'emotion', name: '情感 / 关系', hint: '亲密关系 · 家庭 · 社交心理' },
  { id: 'humanities', name: '人文 / 历史', hint: '历史 · 哲学 · 文学 · 社会观察' },
  { id: 'life', name: '生活 / 健康', hint: '医疗 · 健身 · 饮食 · 消费' },
  { id: 'learning', name: '学习 / 方法论', hint: '认知方法 · 学习技巧 · 思维模型' },
  { id: 'edu', name: '教育 / 家庭', hint: '升学 · 教育 · 亲子 · 家庭关系' },
  { id: 'inbox', name: '收件箱', hint: '没把握就放这里，不许硬分' }
] as const

export type KnowledgeBaseId = (typeof KNOWLEDGE_BASES)[number]['id']

/** 一张知识卡（轻快照） */
export interface KnowledgeCard {
  id: string
  title: string
  /** 一句话结论，≤30 字 */
  conclusion: string
  /** 知乎直答原文，可在知识卡详情中查看和编辑 */
  answer?: string
  /** 看山整理的 3–5 条要点，每条 ≤40 字 */
  points: string[]
  /** 1–2 句原文引用，注明「节选」 */
  excerpt: string
  source: {
    author: string
    platform: 'zhihu' | 'web'
    url: string
    /** 网页来源的站点名 */
    siteName?: string
    /** 网页来源的发布时间 */
    publishedAt?: string
    /** 网页来源的权威度 */
    authority?: number
    /** 保存当时的互动数，证明「当时可信」；网页来源记 0 */
    snapshot: { voteUp: number; comment: number; savedAt: number }
  }
  baseId: KnowledgeBaseId
  tags: string[]
  note: string
  /** 用户在桌宠里点「收藏」存下的卡，列表里带 ★ */
  starred?: boolean
  /** 归类置信度，低于阈值进收件箱 */
  confidence: number
  originalAlive: boolean
  createdAt: number
  updatedAt: number
}

/** 收藏文章来源：发现页 / 阅读器 / 手动添加 */
export type ReadingSource = 'discover' | 'reader' | 'manual'

export type TodoSource = 'user' | 'demo'

/**
 * 一条今日待办。
 *
 * `day` 是创建时一次性决定的归属自然日（本地时区），列表按它过滤；
 * 不用 createdAt 的时间范围，避免跨午夜与夏令时造成归属漂移。
 * 未完成的待办不结转，第二天不再出现在列表里（记录仍留在库中）。
 */
export interface TodoItem {
  id: string
  /** 归属自然日 YYYY-MM-DD（本地时区） */
  day: string
  title: string
  done: boolean
  /** 勾选完成的时间；未完成为 null */
  doneAt: number | null
  /** 提醒时刻（ms）；未设置为 null */
  remindAt: number | null
  /** 已经提醒过的时间；用于保证每条每天只提醒一次，桌宠重启也不重复 */
  remindedAt: number | null
  createdAt: number
  /** 手动排序位置，越大越靠后；旧记录缺失时按 createdAt 兜底 */
  order: number
  /** 数据来源：演示模式写入的示例条目可被整体清理 */
  source: TodoSource
}

/** 一条收藏文章（本地待读清单），同一 url 只保留一条 */
export interface ReadingItem {
  id: string
  url: string
  title: string
  author: string
  summary: string
  platform: 'zhihu' | 'web'
  source: ReadingSource
  addedAt: number
  /** 标记读完的时间；为空表示待读 */
  readAt: number | null
  /** 由该条目生成的知识卡 id，取消收藏不删除卡片 */
  cardId?: string
  /** 自动归类的知识库分类；缺失表示尚未归类，按收件箱展示 */
  baseId?: KnowledgeBaseId
}

/** 额度项，名字与 CLI quota 输出的 APIID 对齐 */
export type QuotaApiId =
  | 'hot_list'
  | 'zhihu_search'
  | 'global_search'
  | 'zhida_openai'
  | 'question_discovery'
  | 'knowledge'
  | 'user_data'
  | 'creator'
  | 'tools'

export interface QuotaItem {
  APIID: QuotaApiId
  APIName: string
  RemainingQuota: number
  TotalQuota: number
  TotalUsed: number
}
