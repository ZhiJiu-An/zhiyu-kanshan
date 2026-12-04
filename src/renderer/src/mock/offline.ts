/**
 * 静态部署（无 dev server）时的离线演示数据。
 *
 * 只在浏览器预览层使用：桌面端走 preload 的真实接口，不会经过这里。
 * 目的：把产物直接丢到静态托管时，热榜 / 搜索 / 直答 / 聊天仍然有内容可看。
 */
import type { GlobalSearchItem, HotItem, KnowledgeBaseId, QuotaItem, SearchItem } from '@shared/types'

interface Seed {
  title: string
  summary: string
  topic?: KnowledgeBaseId
}

const POOL: Seed[] = [
  {
    title: '为什么大模型开始卷「小」了？',
    summary: '参数规模不再是唯一指标，推理成本、延迟和隐私正在把模型推向更小的尺寸。',
    topic: 'tech'
  },
  {
    title: '新能源车企的下一场竞争在补能网络',
    summary: '当续航差距缩小，补能体验成为用户决策里权重更高的变量。',
    topic: 'business'
  },
  {
    title: '如何用间隔重复真正记住读过的东西',
    summary: '把「读」变成「取」，在快要忘记时主动回忆，比反复重读有效得多。',
    topic: 'learning'
  },
  {
    title: '睡眠不足为什么会让情绪变差',
    summary: '缺觉会削弱前额叶对杏仁核的调控，让人更容易被小事点燃。',
    topic: 'life'
  },
  {
    title: '知识管理工具越用越乱，问题出在哪',
    summary: '多数混乱不是工具不够强，而是缺少「什么时候该收、什么时候该丢」的规则。',
    topic: 'product'
  },
  {
    title: '从《人类简史》看共同想象如何组织协作',
    summary: '货币、国家、公司都是被共同相信的故事，它们让陌生人之间的大规模协作成为可能。',
    topic: 'humanities'
  },
  {
    title: '为什么我们总在高估一天的产出',
    summary: '规划谬误让人按「最顺利的一天」估算，而真实的一天总有打断与切换成本。',
    topic: 'learning'
  },
  {
    title: '普通人如何建立自己的信息筛选系统',
    summary: '先决定不看什么，再决定看什么；信息源要少而稳定。',
    topic: 'product'
  },
  {
    title: '长期主义在职业选择里到底意味着什么',
    summary: '长期不是熬时间，而是选择能累积的赛道与可复用的能力。',
    topic: 'business'
  },
  {
    title: '为什么写作能反过来整理思路',
    summary: '写作迫使模糊的判断变成可检验的句子。',
    topic: 'learning'
  },
  {
    title: '睡眠与记忆巩固：一夜之间发生了什么',
    summary: '慢波睡眠阶段，海马体把白天的经历重放到皮层长期存储。',
    topic: 'life'
  },
  {
    title: '端侧 AI 会不会取代一部分云端推理',
    summary: '隐私与延迟是端侧的优势，但复杂任务仍需要更大的模型与更完整的工具链。',
    topic: 'tech'
  }
]

export const OFFLINE_REASON = '静态部署演示数据，未连接真实接口'

/** 热榜：按 limit 截取示例条目 */
export function offlineHot(limit: number): HotItem[] {
  const n = Math.max(1, Math.min(limit, POOL.length))
  return POOL.slice(0, n).map((s, i) => ({
    Title: s.title,
    Url: `https://www.zhihu.com/question/demo${1001 + i}`,
    ThumbnailUrl: '',
    Summary: s.summary,
    ...(s.topic ? { topic: s.topic } : {})
  }))
}

/** 站内搜索：第一条带上关键词，其余用示例条目补足 */
export function offlineSearch(query: string, count: number): SearchItem[] {
  const q = query.trim() || '知识管理'
  const n = Math.max(1, Math.min(count, POOL.length))
  const now = Date.now()
  return POOL.slice(0, n).map((s, i) => ({
    Title: i === 0 ? `${q}：先看这几个结论` : s.title,
    Headline: i === 0 ? `围绕「${q}」整理的一组示例结果，用于静态部署演示` : s.summary,
    ContentType: 'Answer',
    ContentID: String(9001 + i),
    AuthorSignature: '看山演示',
    ContentText: s.summary,
    Url: `https://www.zhihu.com/question/demo${2001 + i}`,
    CommentCount: 12 + i * 3,
    VoteUpCount: 128 + i * 47,
    AuthorName: '知乎用户',
    AuthorAvatar: '',
    AuthorBadge: '',
    AuthorBadgeText: '',
    EditTime: now - i * 86_400_000,
    CreateTime: now - (i + 3) * 86_400_000,
    AuthorityLevel: 0.8,
    RankingScore: 100 - i
  }))
}

/** 全网搜索：换成站点名让对方看起来像网页结果 */
export function offlineGlobalSearch(query: string, count: number): GlobalSearchItem[] {
  const q = query.trim() || '知识管理'
  const n = Math.max(1, Math.min(count, POOL.length))
  const now = Date.now()
  return POOL.slice(0, n).map((s, i) => ({
    Title: i === 0 ? `${q}：一份可以直接照着做的清单` : s.title,
    Url: `https://example.com/kanshan/demo/${3001 + i}`,
    Summary: i === 0 ? `围绕「${q}」整理的示例网页结果，用于静态部署演示。` : s.summary,
    SiteName: 'example.com',
    PublishTime: new Date(now - i * 86_400_000).toISOString(),
    ...(s.topic ? { topic: s.topic } : {})
  }))
}

/** 额度：给一组好看的数字，避免设置页红成一片 */
export function offlineQuota(): QuotaItem[] {
  return [
    { APIID: 'hot_list', APIName: '热榜', RemainingQuota: 168, TotalQuota: 200, TotalUsed: 32 },
    { APIID: 'zhihu_search', APIName: '知乎搜索', RemainingQuota: 84, TotalQuota: 100, TotalUsed: 16 },
    { APIID: 'global_search', APIName: '全网搜索', RemainingQuota: 42, TotalQuota: 50, TotalUsed: 8 },
    { APIID: 'zhida_openai', APIName: '知乎直答', RemainingQuota: 18, TotalQuota: 20, TotalUsed: 2 }
  ]
}

/** 直答：拼一段结构化的示例回答 */
export function offlineAnswer(query: string): string {
  const q = query.replace(/^用三句话说清楚：/, '').trim() || '这个问题'
  return [
    `关于「${q}」，可以按三层来看：`,
    '',
    '1. 先确认自己已经知道的结论，避免把重复信息当成新发现。',
    '2. 再看反面证据，尤其是那些能推翻直觉的案例。',
    '3. 最后只留下一句可执行的话，方便下次直接取用。',
    '',
    '（当前为静态部署演示，回答由前端示例数据生成，不调用真实模型。）'
  ].join('\n')
}

/** 聊天：带上看山语气的示例回复 */
export function offlineLlmReply(lastUser: string): string {
  const q = lastUser.replace(/\s+/g, ' ').trim().slice(0, 40)
  return `我在。${q ? `关于「${q}」，` : ''}不用一次想清楚，先写下一个能被验证的小结论，我们下一轮再补细节。（当前为静态部署演示回复，桌面端会接入真实模型。）`
}

/** 把文本切成小块，模拟流式输出 */
export function chunkText(text: string, size = 6): string[] {
  const chars = Array.from(text)
  const pieces: string[] = []
  for (let i = 0; i < chars.length; i += size) pieces.push(chars.slice(i, i + size).join(''))
  return pieces
}

export function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}