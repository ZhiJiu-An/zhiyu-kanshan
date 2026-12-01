# Tasks

## 1. 数据层与纯函数

- [ ] 1.1 在 `src/shared/types.ts` 定义 `TodoItem`（`id`、`day`、`title`、`done`、`doneAt`、`remindAt`、`remindedAt`、`createdAt`）与 `BUILTIN_TODOS` 常量；`npm run typecheck` 通过
- [ ] 1.2 `src/renderer/src/db/index.ts` 升 v4 新增 `todos: 'id, day, remindAt'`，v1–v3 的 `stores()` 定义原样保留；在浏览器开发者工具确认老库自动升级后 `todos` 表存在且原有数据完好
- [ ] 1.3 新增 `src/renderer/src/lib/todo.ts` 纯函数：`todayKey()`、`mergeBuiltins()`（内置项合成并排在用户项前）、`dueTodos()`（取到期未提醒且未超时的项）、`isExpired()`（超过 2 小时算错过）、`sortTodos()`（未完成在前、有提醒时间的按时刻升序）
- [ ] 1.4 新增 `src/renderer/src/lib/todo.test.ts`：覆盖跨天归属、内置项不可删、到期判定、2 小时错过边界、已完成不触发、排序；`npx vitest run todo` 全绿

## 2. 备份契约同步

- [ ] 2.1 `src/renderer/src/lib/backup.ts` 的 `BackupPayload` 增加 `todos`，`BACKUP_VERSION` 升到 3，`collectBackup` / `parseBackup` / `applyBackup` / `clearLocalData` 四处同步处理该表
- [ ] 2.2 `parseBackup` 对不含 `todos` 的 v2 备份解析为空数组且不报错
- [ ] 2.3 `backup.test.ts` 补三条：v3 往返含 todos、v2 旧备份导入后 todos 为空、替换模式清空 todos；`npx vitest run backup` 全绿

## 3. Store 与 actions

- [ ] 3.1 `src/renderer/src/stores/app.ts` 增加 `todos` 状态与 `loadTodos` / `addTodo` / `toggleTodo` / `removeTodo` / `setTodoRemind` / `markTodoReminded` actions，全部只操作用户项，内置项由派生值合成
- [ ] 3.2 `addTodo` 拒绝空标题；`setTodoRemind` 拒绝早于当前时间的时刻并返回失败原因

## 4. 今日待办卡片（主窗口）

- [ ] 4.1 从 `pages/HomePage.tsx` 抽出 `components/GoalCard.tsx`，保持 `.goal-card` 现有 className、位置与视觉；抽出后首页 DOM 与抽出前一致
- [ ] 4.2 `GoalCard` 增加新增输入框、勾选、删除；内置项不渲染删除按钮与提醒入口，与用户项之间用浅分隔线分区
- [ ] 4.3 单条用户待办接入 `<input type="time">` 设置提醒；已设置的显示时刻并可清除；设置过去时刻时给出提示且不写入
- [ ] 4.4 底部进度文案改为「今日完成 N / M 件」，统计口径包含内置项与用户项
- [ ] 4.5 在 1440 / 1024 / 760 三档确认卡片不溢出、输入框与按钮不换行挤压

## 5. 桌宠提醒

- [ ] 5.1 `src/shared/petConfig.ts` 的 `PetConfig` 增加 `todoReminder: boolean`（默认 `true`），`normalizePetConfig` 兜底；`src/shared/contracts.ts` 的 `ConfigPatch` zod schema 同步增加该字段
- [ ] 5.2 `src/shared/contracts.ts` 的 `Stage`（桌宠气泡形态）增加 `'todo'`
- [ ] 5.3 `PetApp.tsx` 增加待办提醒调度 effect：30 秒轮询，命中后冒泡；受 `quiet` / `isMutedNow` / `inQuietHours` / `todoReminder` 四道闸拦截；**不调用 `recordSurface()`**，不占用 `petRhythm` 配额
- [ ] 5.4 冒泡前写 `remindedAt` 落库，保证桌宠重启不重复提醒；被拦截或超过 2 小时的提醒直接标记 `remindedAt` 跳过，不补发
- [ ] 5.5 新增 `todo` 气泡形态：显示待办标题 + 「完成」与「稍后再说」两个按钮，复用现有 `Btn` / `Head` / `Title` 部件
- [ ] 5.6 气泡内点「完成」后写库并调 `window.api.notifySaved()`，主窗口通过现有 `storeDirty` 通道同步；在 `dev:ui` 下开两个窗口确认同步生效

## 6. 设置页

- [ ] 6.1 「伙伴设置」增加「待办提醒」开关，默认开启，说明文案注明「桌面看山收起时不会提醒」
- [ ] 6.2 关闭该开关后待办不再提醒，热榜推荐冒泡不受影响；开关状态经 `config.json` 持久化并广播到浮宠

## 7. 集成验证

- [ ] 7.1 `npm run typecheck` 无类型错误
- [ ] 7.2 `npm test` 全绿，既有 88 条用例无回归
- [ ] 7.3 `npm run build` 主进程、预加载与渲染层均构建成功
- [ ] 7.4 端到端走查：新增待办 → 设提醒 → 到点桌宠冒泡 → 气泡内完成 → 主窗口同步显示已完成
- [ ] 7.5 免打扰验证：专注模式、安静时段、关闭待办提醒开关三种情况下均不冒泡，且事后不补发
- [ ] 7.6 配额独立验证：热榜配额用尽后，待办提醒仍能正常冒泡
- [ ] 7.7 备份往返：导出 → 重置 → 导入，待办的完成状态与提醒时间完整恢复

## Workflow follow-up

- 实现完成并验收后，按项目流程把 `daily-todo` 同步为主规格、将 `reading-workbench` 与 `kanshan-companion` 的修改合入主规格，并归档本变更。
