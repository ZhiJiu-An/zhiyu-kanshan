# Tasks

## 1. 数据模型与面板

- [x] 1.1 `MemoryKind` 增加 `summary`，并新增摘要写入函数：按 `originId`（会话 id）查重后覆盖，内容截断 120 字、刷新关键词与更新时间，写入后参与 200 条淘汰；验证：`memories.test.ts` 新增用例，同一会话连续写入两次只剩一条且内容为最新
- [x] 1.2 让 `TYPE_LABEL`、`readMemoryPrefs` 白名单与 `trimMemories` 支持 `summary`；验证：`memories.test.ts` 覆盖关闭摘要后不参与注入、超过 200 条按最久未用淘汰
- [x] 1.3 `MemoryPanel` 增加「会话摘要」分组与关闭开关，来源仍显示「对话」；验证：有摘要时分组可见、可删除单条，关闭后开关显示「已关」

## 2. 摘要生成

- [x] 2.1 新增摘要器：独立 `requestId` 收集流式正文，提示词限定 1–2 句、只陈述对话内容，输入为最近 20 条已完成消息且每条截断 300 字，异常与空返回静默跳过；验证：单测注入 mock `llmChat` 与 chunk 后写入一条摘要，`ok:false` 或空文本时不写库
- [x] 2.2 在 `selectConversation` 与 `createConversation` 切换前触发摘要，并实现五项守卫（会话不同、开关未关、无该会话生成任务、至少一轮完成问答、摘要在会话更新后过期）；验证：`chat.test.ts` 覆盖切换时生成、无新消息不重复生成、生成中跳过、关闭开关跳过、空会话不生成
- [x] 2.3 摘要生成不 `await`、不改动消息与 `streaming` 状态；验证：`chat.test.ts` 断言切换结果立即返回，消息列表不变

## 3. 注入与集成

- [x] 3.1 验证摘要参与注入：新会话提到上次话题且命中摘要关键词时，系统提示包含该条摘要；未命中或关闭开关时不注入；验证：`chat.test.ts` 或 `memories.test.ts` 断言请求内容
- [x] 3.2 验证备份：导出再导入后摘要完整恢复，导入不含摘要的旧备份不报错；验证：`backup.test.ts` 通过
- [x] 3.3 运行 `npm run check`，类型检查、lint 与全部测试通过

## Workflow follow-up

- 实现完成并验证后归档变更，同步 `openspec/specs/chat-memory/spec.md` 的分类、摘要生成、注入与管理要求。
