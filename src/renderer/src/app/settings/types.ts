/**
 * 设置页共享的类型与常量。
 * 状态与副作用留在 SettingsPage，子组件只负责各自区块的渲染。
 */

import type { PetQuietHours, PetReminders } from '@shared/petConfig'
import { Cpu, PawPrint, ShieldCheck, UserRound } from 'lucide-react'

export type Provider = 'deepseek' | 'dashscope' | 'openai' | 'ollama' | 'custom'

export const PRESETS: Record<
  Exclude<Provider, 'custom'>,
  { label: string; baseUrl: string; model: string; hint: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hint: '便宜、中文好，归类够用'
  },
  dashscope: {
    label: '阿里百炼',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    hint: '通义千问，也可填 qwen3-vl-plus 之类'
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: '需要能访问外网'
  },
  ollama: {
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    hint: '本机跑，不需要 Key；先 ollama pull 好模型'
  }
}

export const TABS = [
  { id: 'pet', label: '伙伴设置', desc: '名字、状态与陪伴方式', icon: PawPrint },
  { id: 'personal', label: '个人设置', desc: '动效、备份与本地数据', icon: UserRound },
  { id: 'zhihu', label: '知乎配置', desc: '账号密钥与今日额度', icon: ShieldCheck },
  { id: 'model', label: '模型配置', desc: '内容归类使用的模型', icon: Cpu }
] as const

export type TabId = (typeof TABS)[number]['id']

export interface LocalSettings {
  name: string
  userName: string
  quiet: boolean
  muted: boolean
  reduced: boolean
  reminders: PetReminders
  quietHours: PetQuietHours
  todoReminder: boolean
}

export interface BackendConfig {
  demoMode: boolean
  hasSecret: boolean
  hasLlmKey: boolean
  pet: {
    feed: boolean
    energy: boolean
    skin?: number
    quiet?: boolean
    muted?: boolean
    reminders?: PetReminders
    quietHours?: PetQuietHours
    reduced?: boolean
    todoReminder?: boolean
  }
  llm: { provider: string; baseUrl: string; model: string }
  customModels?: SavedModelView[]
}

/** 主进程返回的自定义模型（不含 Key 本身） */
export interface SavedModelView {
  id: string
  label: string
  baseUrl: string
  model: string
  hasKey: boolean
}

export interface ModelForm {
  id: string
  label: string
  baseUrl: string
  model: string
  apiKey: string
}

export type PetPrefPatch = {
  quiet?: boolean
  muted?: boolean
  reduced?: boolean
  reminders?: PetReminders
  quietHours?: PetQuietHours
  todoReminder?: boolean
}
