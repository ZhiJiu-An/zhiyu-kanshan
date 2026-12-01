# Tasks

## 1. 模型客户端与流式通道

- [x] 1.1 新增 `src/main/llm.ts`：内部 `request()` 统一组装 baseUrl、Bearer 头与请求体，导出 `chatOnce(messages, opts)` 与 `chatStream(messages, opts)`；ollama 不加 `response_format`，超时沿用 10 秒 / 30 秒。验证 `npm run typecheck` 通过
- [x] 1.2 `src/main/classify.ts` 改为调用 `chatOnce`，删除本地 fetch 逻辑，行为与关键词降级保持不变。验证 `npm run test` 中人格与分类相关用例通过
- [x] 1.3 `chatStream` 解析 SSE：按行切分、忽略空行与注释、只取 `data:` 行、遇 `[DONE]` 结束、增量拼 `delta.content`。验证 `src/main/llm.test.ts` 覆盖单段、多段、心跳行、异常分帧四种输入
- [x] 1.4 错误归一为 `unconfigured` / `auth` / `timeout` / `error` 四类，并在单测中断言 401、超时、网络错误各自的归类结果

## 2. 契约与 IPC

- [x] 2.1 `src/shared/contracts.ts` 增加 `llmChat` / `llmChunk` / `llmDone` / `llmCancel` 四个通道常量与消息载荷类型（`ChatTurn`、`LlmChunkPayload`、`LlmDonePayload`、`LlmErrorKind`）
- [x] 2.2 `src/main/ipc.ts` 注册四个通道：`llm:chat` 用 `AbortController` 表按 `requestId` 管理，逐段 `send(llmChunk)`，结束 `send(llmDone)`；`llm:cancel` 中止并从表里移除。验证两个窗口同时发起时互不串流
- [x] 2.3 `src/preload/index.ts` 暴露 `llmChat` / `llmCancel` / `onLlmChunk` / `onLlmDone`，返回取消订阅函数；`src/renderer/src/mock/api.ts` 补同名桩实现，保证 `dev:ui` 不报错

## 3. 数据层与备份

- [x] 3.1 `src/renderer/src/db/index.ts` 升到 v5，新增 `conversations: 'id, updatedAt'` 与 `messages: 'id, conversationId, createdAt'`，v1–v4 定义原样保留。验证老库升级后既有数据完好
- [x] 3.2 `src/renderer/src/lib/backup.ts` 的 `BackupPayload` 纳入两张表，`BACKUP_VERSION` 升到 4；`collectBackup` / `parseBackup` / `applyBackup` / `clearLocalData` 四处同步处理。验证 `backup.test.ts` 补 v4 往返、v3 旧备份兼容、替换模式清空三条用例
- [x] 3.3 新增 `src/renderer/src/stores/chat.ts`：`conversations` / `currentId` / `messages` 状态，以及 `loadConversations` / `createConversation` / `renameConversation` / `deleteConversation` / `sendMessage` / `stopGenerating`。验证每个 action 成功后本地状态与库一致

## 4. 页面与会话管理

- [x] 4.1 `workspaceStore.ts` 的 `Page` 增加 `chat`，`NAV` 在「发现与问答」之后插入「和看山聊天」，`Workspace.tsx` 分发到新页面。验证侧边栏顺序与图标与既有风格一致
- [x] 4.2 新增 `app/pages/ChatPage.tsx` 与 `app/chat/` 子组件：会话侧栏（新建、重命名、删除）、消息区、输入区；窄窗时会话侧栏收为抽屉。验证 1440 / 1024 / 760 三档无横向滚动
- [x] 4.3 会话删除弹二次确认，确认文案说明消息会一并删除；重命名使用行内编辑，Enter 保存、Esc 取消。验证两种操作后列表与库同步

## 5. 消息与流式交互

- [x] 5.1 `sendMessage` 先写入用户消息与助手占位，再调 `window.api.llmChat`；订阅 `onLlmChunk` 逐段追加、`onLlmDone` 落库并清理订阅。验证发送后立即出现两条消息、文本逐段增长
- [x] 5.2 停止生成：`stopGenerating` 调 `llm:cancel`，把该条标记为 `stopped` 并保留已生成内容，输入区恢复可用。验证停止后不再追加文本
- [x] 5.3 上下文组装 `buildContext(messages)` 只取当前会话最近 12 条 `done` 或 `stopped` 消息，加系统提示词（`lib/petPrompt.ts`）与本次输入。验证单测覆盖「超窗口截断」与「不跨会话」
- [x] 5.4 空输入与生成中的重复提交都被拦截：空标题不发送，生成中提交按钮置灰。验证边界输入无请求产生
- [x] 5.5 消息列表固定在底部、新消息自动滚动到底；切换会话时恢复各自滚动位置。验证来回切换不跳动

## 6. Markdown 与链接安全

- [x] 6.1 新增依赖 `react-markdown` 与 `remark-gfm`；消息组件以 `skipHtml` 渲染，`a` 元素点击改走 `window.api.openExternal`。验证回答中的列表、表格、代码块正常呈现，HTML 不执行
- [x] 6.2 代码块用等宽字体与浅底样式，长行可横向滚动，不做语法高亮。验证 760px 宽度下不撑破消息区

## 7. 未配置模型与错误呈现

- [x] 7.1 进入页面读 `getConfig()` 判断配置是否完整；缺失时禁用提交并显示「去设置里配置模型」，点击跳转设置页模型标签。验证未配置时发送不产生请求
- [x] 7.2 `unconfigured` / `auth` / `timeout` / `error` 四类错误在消息上给出不同提示：去配置、Key 无效、响应超时（可重试）、网络或额度问题（可重试）。验证每类错误都能复现并显示对应文案

## 8. 测试与集成验证

- [x] 8.1 单测：`src/main/llm.test.ts`（SSE 与错误分类）、`src/renderer/src/lib/petPrompt.test.ts`（提示词必含三条约束）、`src/renderer/src/stores/chat.test.ts`（上下文截断与会话隔离）。验证 `npx vitest run` 全绿
- [x] 8.2 新增 `tests/e2e/chat.spec.ts`：进入聊天页 → 新建会话 → 发送一条消息（用桩模型返回固定文本）→ 断言流式渲染与消息落库 → 重启应用后消息仍在
- [x] 8.3 运行 `npm run typecheck && npm run lint && npm run test && npm run build`，确认全部通过且未新增 lint 错误
- [x] 8.4 运行 `TMPDIR=/private/tmp npx playwright test`，确认既有三条冒烟用例与新增聊天用例全部通过
- [x] 8.5 手动走查：三档宽度布局、停止生成、删会话确认、未配置模型引导、外链打开、重启后消息仍在
## 9. 浏览器预览（dev:ui）

- [x] 9.1 在 `vite.config.ui.ts` 的 `__api` 中间件里新增 `/__api/llm`：接收 messages 与模型参数，转发到 `.env` 配置的端点，响应以 SSE 原样透传；密钥只从服务端环境变量读取。验证在浏览器里能看到逐段到达的 `data:` 分片
- [x] 9.2 `src/renderer/src/mock/api.ts` 补 `llmChat` / `llmCancel` / `onLlmChunk` / `onLlmDone`：用 `fetch` + `ReadableStream` 读分块，复用文件里已有的 chunk/done handler 集合与 `requestId` 机制。验证页面代码在 Electron 与浏览器两种环境下无需分支
- [x] 9.3 静态打开 `dist-ui` 或中间件未启动时，按现有 `devGet` 的约定提示「浏览器预览需要 dev server」，不出现静默失败
- [x] 9.4 手动验证：`npm run dev:ui` 下完成一次流式对话、刷新页面后消息仍在；开发者工具里确认看不到模型密钥
