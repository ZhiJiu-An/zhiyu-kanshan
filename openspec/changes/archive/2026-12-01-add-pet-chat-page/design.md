# Design

## Context

- 模型配置与密钥已经在主进程：`src/main/config.ts` 的 `llm` 段（provider / baseUrl / model）与 `src/main/secrets.ts` 的 `resolveLlmKey`，渲染层拿不到明文 Key。
- 现有唯一调用点是 `src/main/classify.ts:50`：一次 `POST {baseUrl}/chat/completions`，10 秒超时（ollama 30 秒），失败降级为关键词规则。
- 流式转发已有先例：`src/main/ipc.ts:143` 把知乎直答的 `answerStream` 逐段 `wc.send(ipc.answerChunk)`，结束时发 `answerDone`。
- 本地库为 Dexie v4：`cards` / `readingItems` / `visits` / `todos` / `kv` / `quota` / `audit`；备份为 v3，显式列举所有表。
- 导航是 `workspaceStore.ts` 的 `Page` 联合类型加 `NAV` 数组，`Workspace.tsx` 按页分发。
- 渲染层没有 Markdown 解析依赖。

## Goals / Non-Goals

**Goals**

- 一次对话能跑通：发送 → 逐字输出 → 停止 → 刷新后内容仍在 → 切会话不串。
- 主进程持有密钥，流式数据经 IPC 转发，渲染层无法直接访问模型。
- 没配置模型时不发请求，页面直接给出去设置的引导，而不是报错。
- 新页面在三档窗口宽度下与既有页面一致，不出现横向滚动。

**Non-Goals**

- 不做浮窗、不做人格数据接入、不做记忆与引用卡（各自单独立项）。
- 不做多轮摘要压缩；本期用固定窗口截断。
- 不做重试队列与离线补发。

## Decisions

### 1. 先做页面，不做独立浮窗

浮窗需要新的窗口档位、跟随定位与独立的生命周期管理，而对话内核（消息流、流式状态、持久化）在两种载体里完全一样。先把内核在一个页面里跑稳，浮窗阶段只搬 UI 外壳，不重写逻辑。

页面放在侧边栏「发现与问答」之后，命名「和看山聊天」，与「看山伙伴」（养宠、皮肤、人格）区分：前者是说话的地方，后者是设置的地方。

### 2. 模型客户端抽到 `src/main/llm.ts`，classify 复用

`classify` 里的请求逻辑（baseUrl 规整、Bearer 头、ollama 不走 `response_format`、超时、失败降级）抽成公共模块，对外两个方法：

- `chatOnce(messages, opts)`：非流式，返回整段文本；`classify` 与后续气泡台词用它。
- `chatStream(messages, opts)`：异步迭代器，逐段产出增量文本。

两者共用一个内部 `request()` 组装 URL、头与请求体，避免两套逻辑漂移。错误统一归一为四类：`unconfigured` / `auth` / `timeout` / `error`，调用方据此决定提示文案。

**取舍**：不引入 `openai` SDK。当前只需要一个兼容端点，`fetch` 足够，且 SDK 会多出几百 KB 与版本跟随成本。

### 3. 流式走 IPC 转发，四个通道

| 通道 | 方向 | 载荷 |
| --- | --- | --- |
| `llm:chat` | invoke | `{ conversationId, requestId, messages }` → `{ ok, error? }` |
| `llm:chunk` | send | `{ requestId, chunk }` |
| `llm:done` | send | `{ requestId, error?, usage? }` |
| `llm:cancel` | invoke | `{ requestId }` |

沿用 `answerChunk` / `answerDone` 的写法：主进程按 `requestId` 维护一个 `AbortController` 表，`llm:cancel` 从表里取出并中止。多个窗口同时发起时靠 `requestId` 区分，互不串流。

**理由**：渲染层永远不接触 Key；主进程已经承担了所有对外请求，保持一致。

### 4. 会话与消息的存储形状

```ts
interface Conversation {
  id: string
  title: string          // 首条用户消息截断，可重命名
  model: string          // 创建该会话时使用的模型，便于回溯
  createdAt: number
  updatedAt: number
  messageCount: number
}

interface ChatMessage {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
  /** 助手消息的生成状态；用户消息恒为 done */
  status: 'pending' | 'streaming' | 'done' | 'stopped' | 'failed'
  /** 失败原因归一后的枚举 */
  error?: 'unconfigured' | 'auth' | 'timeout' | 'error'
}
```

索引：`conversations: 'id, updatedAt'`，`messages: 'id, conversationId, createdAt'`。消息按会话查询走 `where('conversationId').equals(id).sortBy('createdAt')`。

**流式写入策略**：生成过程中只在内存里追加，不逐段写库（避免 IndexedDB 高频写）；`done` / `stopped` / `failed` 时一次性落库。若应用在生成中被关闭，重启后该会话里不存在这条未落库的消息——这是可接受的，强一致要以写放大为代价。

### 5. 上下文固定最近 12 条

`buildContext(messages)` 取当前会话最近 12 条已完成消息（不含失败与中断），追加到 system prompt 之后。超出部分直接丢弃，不做摘要。

**理由**：摘要需要额外一次模型调用与额外的存储字段，属于阶段 6 的事；先固定窗口，代价可控（12 条短对话约 2–4k tokens）。

### 6. 默认人格是常量提示词，但走独立函数

`lib/petPrompt.ts` 导出 `systemPrompt(): string`，本期返回固定常量：看山的身份、三条语气约束（短句优先、不说“作为 AI”、不确定就说不确定）。后续接四轴人格时只改这个函数的实现，调用方不动。

这样本期可以独立验收人格效果，也不会因为人格数据样本不足而让空会话看起来很奇怪。

### 7. Markdown 渲染与链接安全

新增 `react-markdown` + `remark-gfm`，渲染时 `skipHtml`（不执行原始 HTML），`a` 元素统一拦截点击后走 `window.api.openExternal`（沿用 `src/main/links.ts` 白名单），链接文本保持可见但不直接导航。

**取舍**：不做代码高亮（`rehype-highlight` 会显著增包），代码块用等宽字体与浅底呈现即可；需要高亮时再单独立项。

### 8. 删除会话用硬删除 + 二次确认

软删除与恢复需要 `deletedAt` 索引与额外 UI，本期价值不高。删除时弹确认框，明确“对话内容将一并删除”。

### 9. 未配置模型时不发请求

进入页面时读一次 `window.api.getConfig()`，若 `llm.baseUrl` 或 `llm.model` 为空、或非 ollama 且无 Key，则输入框禁用并显示「去设置里配置模型」按钮（跳转设置页的模型标签）。避免用户敲完一段话才看到 401。

### 10. 浏览器预览复用同一套 UI，模型请求走 Vite 中间件

`npm run dev:ui` 下没有 `window.api`，由 `installMockApi()` 挂一个浏览器实现。热榜、搜索、直答已经通过 `/__api/<route>` 转给本机 `zhihu-cli`（中间件在 `vite.config.ui.ts`），聊天沿用同一形状：

- 新增 `/__api/llm`：把渲染层传来的 messages 转发到 `.env` 里配置的模型端点，响应按 SSE 原样透传。
- Key 只从开发服务器的环境变量读取（`LLM_API_KEY` / `DEEPSEEK_API_KEY` 等），不写进前端产物，也不落在 localStorage。
- `mock/api.ts` 侧的 `llmChat` 用 `fetch` + `ReadableStream` 读取分块，复用该文件已有的 chunk/done handler 集合，使页面代码在两种环境下完全一致。
- 静态打开 `dist-ui` 时没有中间件，此时按现有约定提示「浏览器预览需要 dev server」。

**理由**：聊天页的全部逻辑（会话、消息、流式渲染、Markdown）都与运行环境无关，只有「请求从哪出」这一层不同。把这层收敛到 `window.api` 与 mock 的对称实现里，主窗口和 Web 就不需要两套页面。

## Risks / Trade-offs

- **SSE 分帧出错**：不同服务端可能一次推多个 `data:` 段或带心跳行。解析时按行切分、忽略空行与非 `data:` 行、遇到 `[DONE]` 结束，并补单测覆盖。
- **生成中关闭应用导致丢消息**：已明确接受；会话标题与用户消息仍保留，不会出现半条助手消息。
- **包体增加**：`react-markdown` + `remark-gfm` 约 60KB gzip，可接受。
- **长回答滚动性能**：消息列表按条渲染，不做虚拟滚动；单会话 200 条以内实测流畅，超过再考虑虚拟化。

## Migration Plan

1. Dexie v5 只新增两张表，v1–v4 的 `stores()` 定义原样保留，老库自动升级。
2. 备份 v3 → v4：`parseBackup` 对 v3 旧文件把两张新表解析为空数组，不报错。
3. 无配置文件迁移；人格与模型设置沿用现有 `config.json`。

## Open Questions

无。人格接入、记忆、引用卡、浮窗已明确放在后续变更。