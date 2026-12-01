/**
 * 浏览器预览的演示数据。
 *
 * Web 端和桌面端的 IndexedDB 按源隔离，不可能自动同步；这里在首次打开
 * `npm run dev:ui` 时写入一批示例知识卡、收藏文章、足迹与桌宠能量，
 * 让「今日 / 我的知识 / 看山伙伴 / 阅读足迹」都有内容可看。
 *
 * 只在表为空时写入，不会覆盖浏览器里已有的数据；Electron 下不会执行。
 */
import type { KnowledgeBaseId, KnowledgeCard, ReadingItem, TodoItem } from '@shared/types'
import { db, type VisitRow } from '@/db'
import { buildCard } from '@/lib/card'
import { createTodo } from '@/lib/todo'

const DAY = 24 * 60 * 60 * 1000

interface SeedCard {
  title: string
  url: string
  baseId: KnowledgeBaseId
  tags: string[]
  summary: string
  answer: string
  points: string[]
  daysAgo: number
}

const CARDS: SeedCard[] = [
  {
    title: '为什么大模型开始卷「小」了？',
    url: 'https://www.zhihu.com/question/000000001',
    baseId: 'tech',
    tags: ['大模型', '端侧推理'],
    summary: '参数规模不再是唯一指标，推理成本、延迟和隐私正在把模型推向更小的尺寸。',
    answer:
      '结论：小模型不是退步，而是把推理从云端挪到离用户更近的地方。端侧模型能降低延迟与调用成本，也避免敏感数据出设备。真正的分水岭是「单位成本下的可用质量」，而不是参数量。',
    points: ['端侧推理降低延迟与调用成本', '隐私敏感场景更愿意用小模型', '竞争焦点转向单位成本下的质量'],
    daysAgo: 9
  },
  {
    title: '新能源车企的下一场竞争在补能网络',
    url: 'https://www.zhihu.com/question/000000002',
    baseId: 'business',
    tags: ['新能源', '基础设施'],
    summary: '当续航差距缩小，补能体验成为用户决策里权重更高的变量。',
    answer:
      '价格战之后，车企拼的是补能网络密度与充电效率。自建超充既是服务，也是锁定用户的资产；但重资产投入会拉长回报周期，最终考验的是资金与选址能力。',
    points: ['补能体验正在替代续航成为决策点', '自建超充是服务也是用户锁定', '重资产模式考验资金与选址'],
    daysAgo: 8
  },
  {
    title: '如何用间隔重复真正记住读过的东西',
    url: 'https://www.zhihu.com/question/000000003',
    baseId: 'learning',
    tags: ['学习方法', '记忆'],
    summary: '把「读」变成「取」，在快要忘记时主动回忆，比反复重读有效得多。',
    answer:
      '间隔重复的核心不是重复，而是在遗忘临界点做主动回忆。做法是给每条笔记配一个可回答的问题，按 1 天、3 天、7 天、21 天回看；答不上来就缩短间隔，而不是重新通读原文。',
    points: ['主动回忆优于重复阅读', '在遗忘临界点复习效率最高', '给笔记配问题，按间隔回看'],
    daysAgo: 6
  },
  {
    title: '睡眠不足为什么会让情绪变差',
    url: 'https://www.zhihu.com/question/000000004',
    baseId: 'life',
    tags: ['睡眠', '情绪'],
    summary: '缺觉会削弱前额叶对杏仁核的调控，让人更容易被小事点燃。',
    answer:
      '睡眠不足时，负责抑制冲动的前额叶活动下降，而处理威胁的杏仁核更敏感，情绪反应被放大。长期缺觉还会打乱皮质醇节律，让恢复变得更慢。优先保证固定起床时间，比单纯早睡更容易坚持。',
    points: ['缺觉削弱前额叶的抑制作用', '杏仁核对负面刺激更敏感', '固定起床时间比强迫早睡更有效'],
    daysAgo: 5
  },
  {
    title: '知识管理工具越用越乱，问题出在哪',
    url: 'https://www.zhihu.com/question/000000005',
    baseId: 'product',
    tags: ['知识管理', '工具'],
    summary: '多数混乱不是工具不够强，而是缺少「什么时候该收、什么时候该丢」的规则。',
    answer:
      '知识库膨胀的根源是没有入口标准：什么都收，分类就会失效。更可行的做法是先定义少量稳定主题，收集时只记一句结论与来源，每周固定时间做一次合并或删除，让结构跟着使用频率长出来。',
    points: ['混乱来自没有收集标准', '主题保持少量且稳定', '每周固定合并与删除'],
    daysAgo: 3
  },
  {
    title: '从《人类简史》看共同想象如何组织协作',
    url: 'https://www.zhihu.com/question/000000006',
    baseId: 'humanities',
    tags: ['历史', '组织'],
    summary: '货币、国家、公司都是被共同相信的故事，它们让陌生人之间的大规模协作成为可能。',
    answer:
      '大规模协作依赖的不只是血缘或面对面信任，而是共同相信的虚构秩序。它的力量来自多数人同时认可，脆弱性也来自同一处：一旦信念松动，制度成本会迅速上升。',
    points: ['共同想象支撑陌生人协作', '制度本质是被广泛相信的故事', '信念松动时制度成本上升'],
    daysAgo: 2
  },
  {
    title: '为什么我们总在高估一天的产出',
    url: 'https://www.zhihu.com/question/000000007',
    baseId: 'learning',
    tags: ['时间管理', '认知偏差'],
    summary: '规划谬误让人按「最顺利的一天」估算，而真实的一天总有打断与切换成本。',
    answer:
      '高估一天、低估一年，来自规划谬误与切换成本。更靠谱的估算方式是记录一周真实完成量，再按 60% 折算排期；给任务留出缓冲，比把日程排满更能提高完成率。',
    points: ['按最顺利情况估算会系统性乐观', '任务切换有隐性成本', '用历史完成量而非想象来排期'],
    daysAgo: 1
  }
]

function makeCards(): KnowledgeCard[] {
  const now = Date.now()
  return CARDS.map((item, i) => {
    const at = now - item.daysAgo * DAY
    const base = buildCard({
      title: item.title,
      url: item.url,
      author: '知乎',
      summary: item.summary,
      answer: item.answer
    })
    return {
      ...base,
      id: `preview-card-${i + 1}`,
      baseId: item.baseId,
      tags: item.tags,
      points: item.points,
      confidence: 0.86,
      createdAt: at,
      updatedAt: at
    }
  })
}

const READING: Omit<ReadingItem, 'addedAt' | 'readAt'>[] = [
  {
    id: 'preview-read-1',
    url: 'https://www.zhihu.com/question/000000101',
    title: '普通人如何建立自己的信息筛选系统',
    author: '知乎',
    summary: '先决定不看什么，再决定看什么；信息源要少而稳定。',
    platform: 'zhihu',
    source: 'discover'
  },
  {
    id: 'preview-read-2',
    url: 'https://www.zhihu.com/question/000000102',
    title: '长期主义在职业选择里到底意味着什么',
    author: '知乎',
    summary: '长期不是熬时间，而是选择能累积的赛道与可复用的能力。',
    platform: 'zhihu',
    source: 'discover'
  },
  {
    id: 'preview-read-3',
    url: 'https://example.com/articles/focus',
    title: 'Deep Work: 在碎片时代保住整块时间',
    author: 'example.com',
    summary: '把深度工作安排进日程，而不是等它自然发生。',
    platform: 'web',
    source: 'reader'
  },
  {
    id: 'preview-read-4',
    url: 'https://www.zhihu.com/question/000000104',
    title: '为什么写作能反过来整理思路',
    author: '知乎',
    summary: '写作迫使模糊的判断变成可检验的句子。',
    platform: 'zhihu',
    source: 'discover'
  },
  {
    id: 'preview-read-5',
    url: 'https://example.com/articles/sleep',
    title: '睡眠与记忆巩固：一夜之间发生了什么',
    author: 'example.com',
    summary: '慢波睡眠阶段，海马体把白天的经历重放到皮层长期存储。',
    platform: 'web',
    source: 'manual'
  }
]

function makeReadings(): ReadingItem[] {
  const now = Date.now()
  return READING.map((item, i) => ({
    ...item,
    addedAt: now - (i + 2) * DAY,
    readAt: i < 3 ? now - i * DAY : null
  }))
}

function makeVisits(): VisitRow[] {
  const now = Date.now()
  const rows: VisitRow[] = []
  for (let i = 0; i < 7; i++) {
    if (i === 4) continue
    const d = new Date(now - i * DAY)
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    rows.push({ day, at: d.getTime() })
  }
  return rows
}

/** 浏览器预览的示例待办：带演示标记，和用户自己添加的条目区分得开 */
function makeTodos(): TodoItem[] {
  const now = Date.now()
  return ['把收藏夹里放了很久的一篇读完', '给今天读到的内容写一句结论'].map((title, i) => ({
    ...createTodo(title, now + i, now + i * 1024),
    id: `preview-todo-${i + 1}`,
    source: 'demo' as const
  }))
}

/** 幂等：只在对应表为空时写入，避免覆盖预览里已有的数据 */
export async function seedPreviewData(): Promise<void> {
  try {
    const [cards, readings, visits, todos] = await Promise.all([
      db.cards.count(),
      db.readingItems.count(),
      db.visits.count(),
      db.todos.count()
    ])
    if (cards === 0) await db.cards.bulkPut(makeCards())
    if (readings === 0) await db.readingItems.bulkPut(makeReadings())
    if (visits === 0) await db.visits.bulkPut(makeVisits())
    if (todos === 0) await db.todos.bulkPut(makeTodos())

    const energy = await db.kv.get('petEnergy')
    if (!energy) {
      await db.kv.put({
        key: 'petEnergy',
        value: { satiety: 7, earned: 13, fed: 4, updatedAt: Date.now() },
        at: Date.now()
      })
    }
  } catch (e) {
    console.warn('[preview] 示例数据写入失败', e)
  }
}
