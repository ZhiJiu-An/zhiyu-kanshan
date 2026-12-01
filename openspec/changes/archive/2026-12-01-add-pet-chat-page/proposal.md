# Proposal

## Why

应用目前没有「和看山说话」的出口。LLM 只在 `src/main/classify.ts` 里给内容打知识库标签，桌宠说的话全部来自 `src/renderer/src/lib/personaCopy.ts` 的固定模板（`personaLine` 只会说「我记着呢」这类句子）。人格算出来了却没有出口，用户也没法追问、没法把一次对话沉淀下来。

v0.2 从这件事重新开始：新增一个和看山聊天的界面，先把「能聊、聊得住、聊完还在」做扎实。发现与问答、知乎直答保持原样——它们解决的是「找内容和要方案」，与「和陪伴对象说话」是两件事，混在一起两边都会变差。

## What Changes

- 侧边栏新增一级页面「和看山聊天」，包含会话列表与消息流。
- 抽公共模型客户端 `src/main/llm.ts`，支持流式（SSE）与非流式两种调用；现有 `classify` 改为调用它，行为与降级策略不变。
- 新增四个流式 IPC 通道（发起 / 分段 / 结束 / 取消），沿用知乎直答已有的“主进程转发、渲染层不持密钥”模式。
- Dexie 升到 v5，新增 `conversations` 与 `messages` 两张表；本地备份升到 v4 并纳入对话数据，旧备份仍可导入。
- 消息以 Markdown 渲染（新增 `react-markdown` + `remark-gfm`），禁用原始 HTML，外链统一走既有白名单。
- 会话支持新建、切换、重命名、删除；上下文固定携带最近 12 条消息。
- 人格本期使用内置基线提示词（`lib/petPrompt.ts` 中的常量），不接四轴人格数据；注入点单独抽函数，后续换来源即可。
- 桌面主窗口与浏览器预览（`npm run dev:ui`）同时可用：浏览器侧经 `vite.config.ui.ts` 的 `/__api/llm` 流式转发到真实模型，密钥只留在开发服务器的环境变量里，不进前端包。

## Capabilities

### New Capabilities

- `pet-chat`: 和看山聊天——页面入口与会话管理、消息发送与流式输出、上下文范围、Markdown 与链接安全、未配置模型时的引导、对话进入本地备份。

### Modified Capabilities

无。发现与问答、知乎直答、桌宠气泡行为均不变。

## Impact

- 主进程：新增 `src/main/llm.ts`（流式客户端）；`src/main/classify.ts` 改为调用它；`src/main/ipc.ts` 新增四个通道；`src/preload/index.ts` 暴露对应方法
- 共享契约：`src/shared/contracts.ts` 增加 `llmChat` / `llmChunk` / `llmDone` / `llmCancel` 与消息载荷类型
- 数据层：`src/renderer/src/db/index.ts` 升 v5；`src/renderer/src/lib/backup.ts` 升 v4 并纳入两张新表
- 渲染层：新增 `src/renderer/src/app/pages/ChatPage.tsx`、`src/renderer/src/app/chat/`（消息列表、输入区、Markdown 渲染、会话侧栏）、`src/renderer/src/stores/chat.ts`（会话与消息状态）、`src/renderer/src/lib/petPrompt.ts`
- 导航：`src/renderer/src/app/workspaceStore.ts` 的 `Page` 联合类型与导航项、`Workspace.tsx` 的页面分发
- 依赖：新增 `react-markdown`、`remark-gfm`
- Web 预览：`vite.config.ui.ts` 新增 `/__api/llm` 流式转发中间件，`src/renderer/src/mock/api.ts` 补 `llmChat` / `llmCancel` / `onLlmChunk` / `onLlmDone` 的浏览器实现
- 测试：新增 `src/main/llm.test.ts`（SSE 分帧、错误归一化、取消）、`src/renderer/src/lib/petPrompt.test.ts`、`src/renderer/src/stores/chat.test.ts`（上下文截取）、`tests/e2e/chat.spec.ts`（发送与流式渲染主路径）

## Out of Scope（留给后续阶段）

- 桌宠浮窗聊天（复用本页消息内核，单独变更）
- 人格接入四轴数据与设置页「说话风格」切换
- 引用知识卡、全网搜索注入
- 长期记忆与滚动摘要
- 会话软删除与恢复、对话搜索