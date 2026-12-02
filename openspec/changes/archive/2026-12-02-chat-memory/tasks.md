# Tasks

## 1. 记忆数据层

- [x] 1.1 在 `src/renderer/src/db/index.ts` 新增 `Memory` 类型与 v6 `memories` 表（v1–v5 不变），`npm run typecheck` 通过
- [x] 1.2 新建 `src/renderer/src/lib/memories.ts`：`upsertIdentityMemory`、`addEventMemory`（按来源去重）、`deleteMemory`、`trimMemories`（每类 200、LRU、身份不淘汰）、`rankMemories`（身份必带、关键词 + 时间衰减、最多 8 条）、`extractMemoryOffer`（解析 `[[记忆:偏好]]` 格式并剥离正文）；新增 `memories.test.ts` 覆盖以上函数，`npx vitest run src/renderer/src/lib/memories.test.ts` 通过

## 2. 身份同步与上下文注入

- [x] 2.1 `src/renderer/src/app/Workspace.tsx` 在 `name` / `userName` 变化及首次挂载时写入身份记忆；`personaPrompt.ts` 的 `systemPrompt` 增加身份参数并去掉硬编码名字；`buildContext` 增加记忆段（人格之后、引用块之前，不占 12 条），`npx vitest run src/renderer/src/lib/petPrompt.test.ts` 通过
- [x] 2.2 `stores/chat.ts` 发送与重试前读取记忆、按开关过滤并调用 `rankMemories`，选中项更新 `lastUsedAt`；在 `chat.test.ts` 补「有记忆时请求包含记忆段且历史仍为 12 条」「无匹配记忆时不增加段」两条用例，`npx vitest run src/renderer/src/stores/chat.test.ts` 通过

## 3. 提议与确认

- [x] 3.1 `db` 的 `ChatMessage` 增加可选 `memoryOffer`；`stores/chat.ts` 在生成结束时用 `extractMemoryOffer` 剥离提议并随消息落库，解析失败按普通文本处理；补「提议被剥离且存入 message」「格式不合法不产生提议」两条 store 用例
- [x] 3.2 `ChatMessageItem.tsx` 增加提议展示与「记住这条」按钮，确认后写入偏好/事实记忆并把消息标记为已记住；已记住或忽略后不再显示按钮，`npm run typecheck` 通过

## 4. 管理与分类开关

- [x] 4.1 `PetPage.tsx` 新增「看山记得的事」区块：按类型分组、展示时间与来源、支持删除单条；`kv` 增加 `memoryPrefs` 分类开关并加入 `BACKUP_KV_KEYS`，关闭的类型不再注入或提议，`npm run typecheck` 通过
- [x] 4.2 `stores/app.ts` 的 `addCard` / `settleCard` 与 `toggleTodo` 完成时调用 `addEventMemory`，同来源不重复；补一条 store 用例断言存卡后产生事件记忆、重复完成待办不新增

## 5. 备份与 E2E

- [x] 5.1 `backup.ts` 升级到 `BACKUP_VERSION=5`，`BackupPayload` 增加 `memories`，收集/解析/导入/统计/清空全部覆盖；v4 旧备份缺字段时补空数组；在 `backup.test.ts` 补往返与旧备份两条用例，`npx vitest run src/renderer/src/lib/backup.test.ts` 通过
- [x] 5.2 新增 `tests/e2e/memory.spec.ts`：向 IndexedDB 播种四类记忆 → 伙伴页列表按类型展示 → 删除一条后消失 → 重启后保留；`TMPDIR=/private/tmp npx playwright test tests/e2e/memory.spec.ts` 通过

## 6. 全量回归与手动走查

- [x] 6.1 跑 `npm run typecheck`、`npm run lint`（0 error）、`npm test`、`npm run build`、`TMPDIR=/private/tmp npx playwright test`，全部通过
- [x] 6.2 手动走查：改桌宠名/用户称呼后对话生效；模型提议后点「记住这条」出现在伙伴页；关闭偏好类后不再提议；删除记忆后新会话不再出现；导出导入后记忆完整

## Workflow follow-up

- 用户确认走查通过后，归档 `chat-memory` 并按需提交代码。
