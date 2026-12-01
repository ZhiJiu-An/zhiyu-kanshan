/**
 * 桌宠的气泡文案：主人格决定主句，副人格只影响「最近」句。
 * 8 个锚点类型各一套；其余 8 种混合类型按气质组回落（design D7）。
 */
import { baseOfType, type Persona, type VoteBase } from '@/lib/persona'

/** 没有可用人格时的通用轻反应 */
export const GENERIC_LINES = ['嗯？', '我在呢', '双击我叫出主窗口', '右键有更多']

const TYPE_LINES: Record<string, string[]> = {
  ISTJ: ['我记着呢', '按步骤来就行', '这条我先归档了', '一步一步来'],
  INTP: ['这有点意思', '让我想想为什么', '还有别的解释吗', '先别急着下结论'],
  ESTJ: ['先挑最要紧的做', '我列了个顺序', '这样更快'],
  ENFP: ['这个挺好玩', '还有别的可能吗', '我又想到一个角度'],
  INFP: ['这条我读了两遍', '有点被打动', '我记下这句了'],
  ESFP: ['这个我见过', '试试就知道了', '来点新鲜的'],
  INTJ: ['结论是这样', '先看结构', '这两条能串起来'],
  ESFJ: ['你最近还好吗', '慢慢看，不着急', '记得休息一下']
}

type Group = 'NT' | 'NF' | 'SJ' | 'SP'

/** 8 个锚点类型：各自对应一个知识库，人格详情里作为参照表展示 */
export const ANCHOR_TYPES = Object.keys(TYPE_LINES).map((type) => ({
  type,
  base: baseOfType(type),
  line: TYPE_LINES[type][0]
}))

const GROUP_LINES: Record<Group, string[]> = {
  NT: ['先给结论', '结构比细节重要', '这个能拆成两层'],
  NF: ['我懂你的意思', '慢慢说', '这条挺有人味'],
  SJ: ['稳一点更好', '我按顺序来', '一步一步办'],
  SP: ['具体点说', '要不试试？', '眼前这个挺有意思']
}

/** 副人格的「最近」句，按类型反查对应的知识库 */
const RECENT_LINES: Record<VoteBase, string> = {
  tech: '最近你读了不少技术内容，我也跟着抠起细节了',
  product: '最近产品类的内容多，我说话都实在了些',
  business: '最近你读了很多商业内容，我也跟着务实起来了',
  emotion: '最近你在看关系的话题，我说话软了一点',
  humanities: '最近人文历史读得多，我爱绕远路了',
  life: '最近生活类的内容多，我变得更日常了',
  learning: '最近你在琢磨方法，我也跟着整理起来',
  edu: '最近教育家庭的话题多，我多了点耐心'
}

export function groupOf(type: string): Group {
  if (type[1] === 'N') return type[2] === 'F' ? 'NF' : 'NT'
  return type[3] === 'J' ? 'SJ' : 'SP'
}

function pickOne(list: string[]): string {
  return list[Math.floor(Math.random() * list.length)]
}

/** 主人格出主句；副人格与主人格不同时，有一半概率换成「最近」句 */
export function personaLine(p: Persona | null): string {
  const mainType = p?.main?.type
  if (!mainType) return pickOne(GENERIC_LINES)

  const mainLine = TYPE_LINES[mainType]
    ? pickOne(TYPE_LINES[mainType])
    : pickOne(GROUP_LINES[groupOf(mainType)])

  const recentType = p?.recent?.type
  if (recentType && recentType !== mainType) {
    const base = baseOfType(recentType)
    const line = base ? RECENT_LINES[base] : ''
    if (line && Math.random() < 0.5) return line
  }
  return mainLine
}

/** 仅供验证与调试：某类型会用哪一套文案 */
export function poolNameOf(type: string): string {
  if (TYPE_LINES[type]) return `type:${type}`
  return `group:${groupOf(type)}`
}
