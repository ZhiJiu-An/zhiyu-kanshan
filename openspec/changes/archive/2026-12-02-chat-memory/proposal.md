# Proposal

## Why

看山现在每轮只带最近 12 条消息，跨会话就会忘掉用户的偏好、身份和近期事实，用户需要反复自我介绍。身份信息（桌宠名字、用户称呼）也只存在于本地设置里，没有进入对话上下文。长期记忆是让「陪伴感」成立的关键一层。

## What Changes

- 新增 `memories` 表（Dexie v6，不改动既有表结构），记忆分四类：偏好、事实、事件、身份。
- 偏好与事实由模型在回答末尾按固定格式提议，用户在消息下方点「记住」后才写入；不静默写入。
- 身份记忆随设置里的桌宠名字与用户称呼自动同步，改名就地更新、不留旧名，并进入系统提示。
- 事件记忆由应用动作自动写入（保存知识卡、完成待办），不经过模型。
- 伙伴页新增「看山记得的事」：按类型分组展示，可删除单条、可关闭某一类记忆。
- 每轮对话按关键词匹配 + 时间衰减本地挑选最多 8 条注入系统提示，不额外调用模型。
- 单类容量 200 条，超出按最久未使用淘汰；身份类不参与淘汰。
- 记忆纳入本地备份，备份版本升级到 v5，旧备份导入时记忆为空。

## Capabilities

### New Capabilities

- `chat-memory`: 长期记忆的写入规则、身份同步、注入策略、管理界面、容量淘汰与备份契约。

### Modified Capabilities

- （无）

## Impact

- 数据层：`src/renderer/src/db/index.ts` 新增 `memories` 表与 v6 版本；`src/renderer/src/lib/backup.ts` 升级版本与载荷。
- 聊天链路：`src/renderer/src/stores/chat.ts` 在生成结束解析记忆提议并落库；`src/renderer/src/lib/petPrompt.ts` 增加记忆注入段；`ChatMessageItem.tsx` 增加「记住这条」交互。
- 身份同步：`src/renderer/src/app/Workspace.tsx` 监听设置里的 `name` / `userName` 写入身份记忆；`personaPrompt.ts` 使用动态名字。
- 管理与事件：`PetPage.tsx` 新增记忆列表；存卡与完成待办的动作处写入事件记忆。
- 测试：`memories` 纯函数单测、聊天 store 解析/确认用例、备份往返用例、E2E 覆盖「提议 → 记住 → 新会话生效」。
