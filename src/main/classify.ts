/**
 * 归类。绝不能占用直答额度（100 次/天，只留给用户问答）。
 * 走用户自己配的模型（DeepSeek / 百炼 / 本地 Ollama 都行）；没配或超时降级为关键词规则。
 */

import type { ClassifyResult } from '@shared/contracts'
import { extractTags, KEYWORDS } from '@shared/topics'
import { KNOWLEDGE_BASES } from '@shared/types'
import { loadConfig } from './config'
import { resolveLlmKey } from './secrets'

export function ruleClassify(title: string, text: string): ClassifyResult {
  const haystack = `${title} ${text}`.toLowerCase()
  let best = 'inbox'
  let bestScore = 0

  for (const [id, words] of Object.entries(KEYWORDS)) {
    const score = words.reduce((n, w) => (haystack.includes(w) ? n + 1 : n), 0)
    if (score > bestScore) {
      bestScore = score
      best = id
    }
  }

  // 关键词只命中 1 个 → 没把握，进收件箱
  const confidence = bestScore >= 2 ? 0.72 : 0.3
  if (confidence < 0.5) return { baseId: 'inbox', tags: extractTags(haystack), confidence }

  return { baseId: best, tags: extractTags(haystack), confidence }
}

/** 从模型输出里抠 JSON（有的模型会包 ```json 或加一句客套话） */
function pickJson(s: string): string {
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/)
  const body = fenced ? fenced[1] : s
  const start = body.indexOf('{')
  const end = body.lastIndexOf('}')
  return start >= 0 && end > start ? body.slice(start, end + 1) : body
}

export async function classify(title: string, text: string): Promise<ClassifyResult> {
  const { llm, customModels } = loadConfig()
  const apiKey = resolveLlmKey(llm, customModels)
  if (!llm.baseUrl || !llm.model) return ruleClassify(title, text)
  if (llm.provider !== 'ollama' && !apiKey) return ruleClassify(title, text)

  const baseList = KNOWLEDGE_BASES.map((b) => `${b.id}=${b.name}`).join('，')

  try {
    const res = await fetch(`${llm.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {})
      },
      body: JSON.stringify({
        model: llm.model,
        temperature: 0.2,
        ...(llm.provider === 'ollama' ? {} : { response_format: { type: 'json_object' } }),
        messages: [
          {
            role: 'system',
            content:
              '你是知识分类器。只输出 JSON：{"baseId":"...","tags":["..."],"confidence":0到1}。' +
              `可选 baseId：${baseList}。拿不准就输出 inbox，confidence 给低分。tags 3-5 个中文短词。`
          },
          { role: 'user', content: `标题：${title}\n\n正文：${text.slice(0, 1200)}` }
        ]
      }),
      signal: AbortSignal.timeout(llm.provider === 'ollama' ? 30000 : 10000)
    })
    if (!res.ok) throw new Error(String(res.status))
    const json = (await res.json()) as { choices: { message: { content: string } }[] }
    const parsed = JSON.parse(pickJson(json.choices[0].message.content)) as ClassifyResult
    if (!Array.isArray(parsed.tags)) parsed.tags = []
    if (typeof parsed.confidence !== 'number') parsed.confidence = 0.6
    if (parsed.confidence < 0.5) parsed.baseId = 'inbox'
    if (!KNOWLEDGE_BASES.some((b) => b.id === parsed.baseId)) parsed.baseId = 'inbox'
    return parsed
  } catch {
    return ruleClassify(title, text)
  }
}
