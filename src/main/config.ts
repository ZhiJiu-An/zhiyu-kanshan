import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { DEFAULT_PET_CONFIG, normalizePetConfig, type PetConfig } from '@shared/petConfig'
import { app } from 'electron'

export type { PetConfig }

export type LlmProvider = 'deepseek' | 'dashscope' | 'openai' | 'ollama' | 'custom'

/** 浮宠位置：形象底部中点的屏幕 DIP 坐标 */
export interface PetPosition {
  x: number
  y: number
}

/**
 * 模型端点配置（不含密钥）。
 * Key 只从 .env 读取，见 src/main/secrets.ts，绝不写进 config.json。
 */
export interface LlmConfig {
  provider: LlmProvider
  baseUrl: string
  model: string
  /**
   * 用户在设置里点了「清除 Key」后置真：
   * 连 .env / 系统环境变量里的 Key 一起停用，直到重新填写并保存 Key。
   */
  envKeyDisabled?: boolean
}

/** 用户自己添加的模型端点，可保存多条并随时切换；同样不保存 Key */
export interface SavedModel {
  id: string
  label: string
  baseUrl: string
  model: string
}

/** 加密后的密钥：值是 safeStorage 加密结果的 base64，明文只在内存里短暂存在 */
export interface SecretBlobs {
  zhihu?: string
  llm?: string
  models?: Record<string, string>
}

export interface AppConfig {
  /** 归类用的模型（不占用知乎直答额度） */
  llm: LlmConfig
  /** 自定义模型列表 */
  customModels: SavedModel[]
  /** 桌宠的附加玩法开关：娱乐项，可整体关掉 */
  pet: PetConfig
  /** 浮宠上次停止的位置；null 表示还没拖过，用默认角落 */
  petPos: PetPosition | null
  /** 接口不可用时的演示开关：全部走本地快照 */
  demoMode: boolean
  /** 设置页保存的加密密钥；读取与解密只在 secrets.ts 里做 */
  secrets?: SecretBlobs
}

export const LLM_PRESETS: Record<Exclude<LlmProvider, 'custom'>, LlmConfig> = {
  deepseek: { provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  dashscope: {
    provider: 'dashscope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus'
  },
  openai: { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  ollama: { provider: 'ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' }
}

const DEFAULTS: AppConfig = {
  llm: { ...LLM_PRESETS.deepseek },
  customModels: [],
  pet: { ...DEFAULT_PET_CONFIG, quietHours: { ...DEFAULT_PET_CONFIG.quietHours } },
  petPos: null,
  demoMode: false
}

let rawCache: AppConfig | null = null
let cache: AppConfig | null = null

function configPath(): string {
  return join(app.getPath('userData'), 'config.json')
}

const LLM_PROVIDERS: LlmProvider[] = ['deepseek', 'dashscope', 'openai', 'ollama', 'custom']

function envValue(name: string): string {
  return process.env[name]?.trim() ?? ''
}

/**
 * 环境变量（含项目根 .env）优先于 config.json 里的端点设置：
 * 显式填写的项覆盖设置页保存的值，留空则保持原值。密钥不在这里处理。
 */
function applyEnv(cfg: AppConfig): AppConfig {
  const next: AppConfig = { ...cfg, llm: { ...cfg.llm } }

  const provider = LLM_PROVIDERS.find((p) => p === envValue('LLM_PROVIDER'))
  if (provider) {
    next.llm.provider = provider
    if (provider !== 'custom') {
      next.llm.baseUrl = LLM_PRESETS[provider].baseUrl
      next.llm.model = LLM_PRESETS[provider].model
    }
  }
  next.llm.baseUrl = envValue('LLM_BASE_URL') || next.llm.baseUrl
  next.llm.model = envValue('LLM_MODEL') || next.llm.model

  return next
}

/** 旧版本 config.json 可能带 apiKey，读入时一律丢弃，避免密钥继续落盘 */
function normalizeModels(value: unknown): SavedModel[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const m = item as Partial<SavedModel>
    if (typeof m.id !== 'string' || typeof m.baseUrl !== 'string' || typeof m.model !== 'string') return []
    return [{ id: m.id, label: m.label ?? m.model, baseUrl: m.baseUrl, model: m.model }]
  })
}

/** 只接受字符串形式的密文，其他脏数据一律丢掉 */
function normalizeSecrets(value: unknown): SecretBlobs | undefined {
  if (!value || typeof value !== 'object') return undefined
  const raw = value as SecretBlobs
  const next: SecretBlobs = {}
  if (typeof raw.zhihu === 'string' && raw.zhihu) next.zhihu = raw.zhihu
  if (typeof raw.llm === 'string' && raw.llm) next.llm = raw.llm
  if (raw.models && typeof raw.models === 'object') {
    const models = Object.entries(raw.models).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && Boolean(entry[1])
    )
    if (models.length) next.models = Object.fromEntries(models)
  }
  return Object.keys(next).length ? next : undefined
}

function normalizePetPos(value: unknown): PetPosition | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Partial<PetPosition>
  if (typeof v.x !== 'number' || typeof v.y !== 'number') return null
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) return null
  return { x: Math.round(v.x), y: Math.round(v.y) }
}

/** 只读磁盘上的配置，不做 env 覆盖；落盘时以它为基底，避免把 env 值写进 config.json */
export function readStoredConfig(): AppConfig {
  if (rawCache) return rawCache
  const p = configPath()
  let loaded: AppConfig = { ...DEFAULTS }
  try {
    if (existsSync(p)) {
      const raw = JSON.parse(readFileSync(p, 'utf-8')) as Partial<AppConfig> & Record<string, unknown>
      const llm = (raw.llm ?? {}) as Partial<LlmConfig>
      loaded = {
        demoMode: raw.demoMode === true,
        llm: {
          provider: LLM_PROVIDERS.includes(llm.provider as LlmProvider)
            ? (llm.provider as LlmProvider)
            : DEFAULTS.llm.provider,
          baseUrl: typeof llm.baseUrl === 'string' ? llm.baseUrl : DEFAULTS.llm.baseUrl,
          model: typeof llm.model === 'string' ? llm.model : DEFAULTS.llm.model,
          envKeyDisabled: llm.envKeyDisabled === true
        },
        customModels: normalizeModels(raw.customModels),
        pet: normalizePetConfig(raw.pet),
        petPos: normalizePetPos(raw.petPos),
        secrets: normalizeSecrets(raw.secrets)
      }
    }
  } catch {
    /* 损坏的配置按默认值走，不阻塞启动 */
  }
  rawCache = loaded
  return rawCache
}

/** 运行时生效配置：磁盘值再叠加环境变量（含 .env），env 优先 */
export function loadConfig(): AppConfig {
  if (cache) return cache
  cache = applyEnv(readStoredConfig())
  return cache
}

/** 允许只改 llm / pet / secrets 的某几个字段，所以这几项是 Partial */
export type ConfigInput = Omit<Partial<AppConfig>, 'llm' | 'pet' | 'secrets'> & {
  llm?: Partial<LlmConfig>
  pet?: Partial<PetConfig>
  secrets?: Partial<SecretBlobs>
}

export function saveConfig(patch: ConfigInput): AppConfig {
  const prev = readStoredConfig()
  const next: AppConfig = {
    demoMode: patch.demoMode ?? prev.demoMode,
    llm: {
      provider: patch.llm?.provider ?? prev.llm.provider,
      baseUrl: patch.llm?.baseUrl ?? prev.llm.baseUrl,
      model: patch.llm?.model ?? prev.llm.model,
      envKeyDisabled: patch.llm?.envKeyDisabled ?? prev.llm.envKeyDisabled
    },
    customModels: patch.customModels
      ? patch.customModels.map((m) => ({ id: m.id, label: m.label, baseUrl: m.baseUrl, model: m.model }))
      : prev.customModels,
    pet: { ...prev.pet, ...(patch.pet ?? {}) },
    petPos: patch.petPos !== undefined ? normalizePetPos(patch.petPos) : prev.petPos,
    secrets: patch.secrets
      ? {
          ...prev.secrets,
          ...patch.secrets,
          models: patch.secrets.models
            ? { ...(prev.secrets?.models ?? {}), ...patch.secrets.models }
            : prev.secrets?.models
        }
      : prev.secrets
  }
  // 空字符串代表「清除」：落盘前把空值去掉，别在 config.json 里留空壳
  if (next.secrets) {
    for (const key of ['zhihu', 'llm'] as const) if (!next.secrets[key]) delete next.secrets[key]
    if (next.secrets.models) {
      for (const [id, blob] of Object.entries(next.secrets.models)) {
        if (!blob) delete next.secrets.models[id]
      }
      if (!Object.keys(next.secrets.models).length) delete next.secrets.models
    }
    if (!Object.keys(next.secrets).length) next.secrets = undefined
  }
  const p = configPath()
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(next, null, 2), { mode: 0o600 })
  rawCache = next
  cache = applyEnv(next)
  return cache
}
