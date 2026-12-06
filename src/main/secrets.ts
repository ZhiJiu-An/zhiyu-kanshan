import { dirname, join, resolve } from 'node:path'
import { app, safeStorage } from 'electron'
import { type LlmProvider, loadConfig, saveConfig } from './config'
import { loadEnvFile } from './env'

/**
 * 密钥的唯一入口。
 *
 * - 读取优先级：`.env` / 环境变量 → 本次会话内存 → safeStorage 加密后的本地存储；
 * - 设置页保存时，用系统钥匙串（macOS Keychain / Windows DPAPI）加密后写入 config.json，
 *   应用不会再写 `.env`，避免安装目录无写权限与多写入方冲突；
 * - 其他模块一律通过这里取 Key，不直接访问 process.env 或 config.json。
 */
const ENV_CANDIDATES = [
  resolve(process.cwd(), '.env'),
  resolve(join(dirname(app.getPath('exe')), '.env')),
  resolve(join(app.getPath('userData'), '.env')),
  // 打包版：随 extraResources 一起放进 Resources 的默认 .env
  resolve(join(process.resourcesPath, '.env'))
]

for (const file of ENV_CANDIDATES) loadEnvFile(file)

const PROVIDER_ENV: Partial<Record<LlmProvider, string>> = {
  deepseek: 'DEEPSEEK_API_KEY',
  dashscope: 'DASHSCOPE_API_KEY',
  openai: 'OPENAI_API_KEY'
}

const MODEL_ENV_PREFIX = 'LLM_KEY_'

/** 本次会话解出来的明文，避免每次读取都走一遍解密 */
const memory: { zhihu?: string; llm?: string; models: Record<string, string> } = { models: {} }

function env(name: string): string {
  return process.env[name]?.trim() ?? ''
}

/** 自定义模型按 id 区分的环境变量名，保留给高级用户手工覆盖 */
function modelEnvName(id: string): string {
  return MODEL_ENV_PREFIX + id.replace(/[^A-Za-z0-9]/g, '_').toUpperCase()
}

function decrypt(blob?: string): string {
  if (!blob) return ''
  try {
    if (!safeStorage.isEncryptionAvailable()) return ''
    return safeStorage.decryptString(Buffer.from(blob, 'base64')).trim()
  } catch {
    return ''
  }
}

function encrypt(value: string): string {
  if (!value) return ''
  try {
    if (safeStorage.isEncryptionAvailable()) return safeStorage.encryptString(value).toString('base64')
  } catch {
    /* 系统钥匙串不可用时退回仅本会话内存，不落明文 */
  }
  console.warn('[secrets] 系统钥匙串不可用，密钥只在本次会话内有效')
  return ''
}

function storedZhihu(): string {
  return decrypt(loadConfig().secrets?.zhihu)
}

function storedLlm(): string {
  return decrypt(loadConfig().secrets?.llm)
}

/** 知乎开放平台 Access Secret */
export function zhihuSecret(): string {
  return env('ZHIHU_ACCESS_SECRET') || memory.zhihu || storedZhihu()
}

export function hasZhihuSecret(): boolean {
  return Boolean(zhihuSecret())
}

/**
 * 通用模型 Key：优先环境变量（LLM_API_KEY，其次厂商变量），
 * 再回退到设置页保存并加密的本地 Key。
 */
export function envLlmKey(provider: LlmProvider | string): string {
  return env('LLM_API_KEY') || env(PROVIDER_ENV[provider as LlmProvider] ?? '')
}

/**
 * 「清除 Key」后 envKeyDisabled 为真：环境变量也一并停用。
 * 否则用户会发现清完还能聊天——Key 其实来自 .env。
 */
function envDisabled(): boolean {
  return loadConfig().llm.envKeyDisabled === true
}

export function llmApiKey(provider: LlmProvider | string): string {
  const fromEnv = envDisabled() ? '' : envLlmKey(provider)
  return fromEnv || memory.llm || storedLlm()
}

export function hasLlmApiKey(provider: LlmProvider | string): boolean {
  return Boolean(llmApiKey(provider))
}

export function modelApiKey(id: string): string {
  const local = memory.models[id] || decrypt(loadConfig().secrets?.models?.[id])
  return (envDisabled() ? '' : env(modelEnvName(id))) || local
}

interface LlmLike {
  provider: LlmProvider | string
  baseUrl: string
  model: string
}

interface ModelLike {
  id: string
  baseUrl: string
  model: string
}

/** 当前模型真正要用的 Key：自定义模型优先按 id 取，再退回通用 Key */
export function resolveLlmKey(llm: LlmLike, models: ModelLike[] = []): string {
  if (llm.provider === 'custom') {
    const hit = models.find((m) => m.baseUrl === llm.baseUrl && m.model === llm.model)
    const key = hit ? modelApiKey(hit.id) : ''
    return key || llmApiKey('custom')
  }
  return llmApiKey(llm.provider)
}

export function setZhihuSecret(value: string): void {
  memory.zhihu = value
  const blob = encrypt(value)
  if (blob) saveConfig({ secrets: { zhihu: blob } })
}

export function setLlmApiKey(value: string): void {
  memory.llm = value
  // 重新填写 Key 就恢复读取（包括 .env）
  if (value) saveConfig({ llm: { envKeyDisabled: false }, secrets: { llm: encrypt(value) } })
}

/**
 * 清除模型 Key：本机保存的、.env / 系统环境变量里的都停用。
 * 不清空 .env 文件本身（那是用户的文件），而是记一个停用标记；重新保存 Key 后恢复。
 */
export function clearLlmApiKey(): void {
  memory.llm = ''
  const cfg = loadConfig()
  saveConfig({ llm: { envKeyDisabled: true }, secrets: { llm: '' } })
  // 自定义模型各自的 Key 也一起清掉，避免清了主 Key 还能用模型 Key 聊天
  for (const m of cfg.customModels) setModelApiKey(m.id, '')
}

export function setModelApiKey(id: string, value: string): void {
  memory.models[id] = value
  // 空串表示删除：saveConfig 落盘时会把空值清掉
  saveConfig({
    llm: value ? { envKeyDisabled: false } : undefined,
    secrets: { models: { [id]: encrypt(value) } }
  })
}
