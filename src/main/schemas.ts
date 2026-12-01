import { z } from 'zod'

/**
 * 主进程专用：所有 IPC 入参的校验 schema。
 * 放在 main 下，避免 zod 被打进 preload（沙箱模式下 preload 只能 require electron）。
 */
export const HotArgs = z.object({ limit: z.number().int().min(1).max(30).default(10) })

export const SearchArgs = z.object({
  query: z.string().min(1),
  count: z.number().int().min(1).max(20).default(10),
  scope: z.enum(['zhihu', 'global']).default('zhihu')
})

export const AnswerArgs = z.object({
  query: z.string().min(1),
  model: z.enum(['zhida-fast-1p5', 'zhida-thinking-1p5', 'zhida-agent']).default('zhida-fast-1p5'),
  requestId: z.string()
})

export const ClassifyArgs = z.object({
  title: z.string(),
  text: z.string()
})

/** 聊天：messages 原样转给模型端点，超出窗口的截断在渲染层完成 */
export const LlmChatArgs = z.object({
  requestId: z.string().min(1),
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string()
      })
    )
    .min(1)
})

export const LlmCancelArgs = z.object({ requestId: z.string().min(1) })

export const ConfigPatch = z.object({
  demoMode: z.boolean().optional(),
  /** 手动填写的密钥：仅在主进程内转交 secrets.ts 加密保存，不落明文 */
  accessSecret: z.string().optional(),
  pet: z
    .object({
      feed: z.boolean().optional(),
      energy: z.boolean().optional(),
      skin: z.number().int().min(0).max(7).optional(),
      quiet: z.boolean().optional(),
      muted: z.boolean().optional(),
      mutedUntil: z.number().nullable().optional(),
      quietHours: z
        .object({
          enabled: z.boolean(),
          start: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
          end: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/)
        })
        .optional(),
      reminders: z.enum(['high', 'low', 'off']).optional(),
      reduced: z.boolean().optional(),
      todoReminder: z.boolean().optional()
    })
    .optional(),
  llm: z
    .object({
      provider: z.enum(['deepseek', 'dashscope', 'openai', 'ollama', 'custom']).optional(),
      baseUrl: z.string().optional(),
      model: z.string().optional(),
      /** 只用于加密保存，不会持久化到 config.json */
      apiKey: z.string().optional()
    })
    .optional(),
  /** 自定义模型列表：整表覆盖；apiKey 由主进程加密保存，config.json 不含明文 */
  customModels: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string(),
        baseUrl: z.string(),
        model: z.string(),
        apiKey: z.string().optional()
      })
    )
    .optional()
})
