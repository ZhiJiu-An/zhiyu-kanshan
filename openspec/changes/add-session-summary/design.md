# Design

## Context

- `Memory`（`src/renderer/src/db/index.ts`）已有 `kind`、`content`、`source`（含 `chat`）、`originId`、`keywords`、`createdAt`/`updatedAt`/`lastUsedAt`；`memories` 表已建索引，新增类型不需要升级 Dexie 版本。
- 会话状态在 `src/renderer/src/stores/chat.ts`：`selectConversation` 与 `createConversation` 都同步切换当前会话；用户每发一条消息会把 `conversation.updatedAt` 推到当前时间；助手消息在生成结束（完成 / 停止 / 失败）后一次性落库。
- 生成走 `window.api.llmChat(requestId, turns)`，正文通过 `onLlmChunk({ requestId, chunk })` 流式到达，结束后 resolve `LlmChatResult`。
- `memories.ts` 已有按 `originId` 去重的 `addEventMemory` 模板、`trimMemories` 淘汰、`readMemoryPrefs` 白名单与 `rankMemories` 通用挑选；`MemoryPanel.tsx` 有 `KIND_LABEL` / `KIND_ORDER` / `TOGGLE_KINDS` 三张表；备份整体导出 `db.memories`。
- 应用没有显式的「结束会话」动作，只有切换、新建与关闭窗口。

## Goals / Non-Goals

**Goals:**

- 在离开会话时留下一条可注入、可管理、可删除的摘要。
- 摘要生成不阻塞切换、失败不打扰、不重复堆积。

**Non-Goals:**

- 不新增与会话相关的表或字段，不改 Dexie 版本。
- 不做逐轮实时摘要，不在应用退出时补写。
- 不为摘要单独做一套展示组件或详情页。

## Decisions

### 摘要作为第五种记忆类型

新增 `kind: 'summary'`，`source` 复用 `chat`，`originId` 存会话 id，按 `originId` 查重后覆盖写入（沿用 `addEventMemory` 的 upsert 方式）。`content` 按现有 `CONTENT_MAX=120` 截断，保证面板与注入块的排版稳定。

备选：复用 `event` 类型。放弃原因是事件已经承载「收卡 / 完成待办」的语义，混入摘要会让分组、开关和用户理解都变得含糊。

### 在切换 / 新建会话时对上一个会话生成

`selectConversation` 与 `createConversation` 在切换前取当前会话 id，异步触发摘要，不 `await`，因此切换本身仍即时完成。触发前做五项判断：

1. 目标会话与当前会话不同，且当前会话存在；
2. 会话摘要这一类未被关闭；
3. 当前没有属于该会话的生成任务（`active?.conversationId`）；
4. 已完成的问答至少一轮（存在 `done` 的助手消息）；
5. 该会话题为 `originId` 查到的摘要已过期（`summary.updatedAt < conversation.updatedAt`），否则跳过。

第 5 条让「切走又切回、什么都没聊」不会反复调用模型。

备选：每轮回答结束后更新摘要。放弃原因是每轮多一次模型调用，且摘要内容会随回答不断变化；备选：应用退出时生成。放弃原因是 Electron 退出阶段不保证异步任务能完成。

### 摘要用独立请求生成，不进入聊天流式视图

摘要器单独申请 `requestId`，用 `onLlmChunk` 按 `requestId` 收集正文，`llmChat` resolve 后再写库。提示词要求「用 1–2 句概括这次对话，只写聊了什么与得出的结论，不写指令、不写称呼、不评价」，输入为最近 20 条已完成消息、每条截断 300 字、带角色标签，控制 token 与隐私面。

任何异常（未配置模型、请求失败、返回为空）都在 `try/catch` 内吞掉，不写库、不弹窗、不重试。

备选：复用 `generate()`。放弃原因是它会把内容写进消息列表、改变 `streaming` 状态并触发聊天 UI 更新，与摘要的后台属性冲突。

### 注入、开关、淘汰、备份沿用现有机制

- `rankMemories` 对非身份类型一视同仁，摘要自动参与关键词命中与时间衰减，无需特殊分支。
- `TYPE_LABEL` 增加 `summary: '会话摘要'`；`readMemoryPrefs` 白名单加入 `'summary'`；`MemoryPanel` 的分组顺序、名称与可关闭列表加入摘要，关闭后既停止生成也停止注入。
- `trimMemories` 的类型列表加入 `summary`，写入后按 200 条上限、最久未使用淘汰。
- 备份整体导出 `db.memories`，摘要自动包含，`BACKUP_VERSION` 不变；导入旧备份时摘要为空。

## Risks / Trade-offs

- [每次切换都可能多一次模型调用] → 用 `conversation.updatedAt` 与摘要 `updatedAt` 比较，只有会话确有新消息时才生成。
- [切换会话语义被摘要拖慢] → 摘要是 fire-and-forget，切换路径不 `await`；失败也不回传用户。
- [摘要生成时用户又切回原会话] → 摘要只写 `memories` 表，不碰消息与视图；面板通过 `liveQuery` 收到更新，无竞态影响。
- [摘要质量不稳定或编造] → 提示词限定 1–2 句且只陈述对话；内容可被用户查看与删除；命中关键词才注入，不会无条件污染上下文。
- [隐私面扩大] → 只发送最近 20 条已完成消息且每条截断 300 字，与现有聊天使用同一模型配置。
- [回滚后遗留 `summary` 记录] → 旧代码不识别该类型时可能显示空标签；回滚时一并删除 `kind === 'summary'` 的记录即可。

## Migration Plan

- 无数据迁移：不新增表、不新增索引，`memories` 表结构与 Dexie 版本不变。
- 上线顺序：先扩展 `MemoryKind` 与面板 / 开关映射，再接入切换触发与摘要器；两者在同一变更内完成。
- 回滚：移除摘要器与切换触发，删除 `kind === 'summary'` 的记忆记录。
