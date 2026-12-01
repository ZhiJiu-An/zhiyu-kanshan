# Proposal

## Why

今日工作台右下角的「今日待办」原先固定挂着两条系统内置项（读一篇文章 / 留下一点收获），完成状态由当天行为自动推导，用户既不能勾选也不能编辑删除。这两条看起来像预置的演示内容，用户真正想记的事只能排在它们后面，完成进度也被它们稀释。同时演示模式开启后这张卡片仍是空的，演示时没有可展示的待办。

待办的基础设施（数据表、备份、桌宠提醒气泡、设置开关）此前已在 `add-daily-todo-reminder` 中实现并落在工作区，但该变更从未提交、也未归档，其中「内置项」的一半设计已被本变更取代。两个变更维护同一份规格会出现互相矛盾的条目，因此把 `add-daily-todo-reminder` 的有效内容合并进本变更，作为唯一事实来源。

## What Changes

- 移除两条内置伪待办及整套派生逻辑（`BUILTIN_TODOS`、`TodoView`、`mergeBuiltins`），待办列表只显示用户自己创建的条目。
- 待办项补齐真实能力：添加、勾选完成 / 取消完成、删除、就地编辑标题、设置当天提醒时刻。
- 支持拖动排序，顺序去重后持久化，重启与切换页面保持一致。
- 卡片右下角新增管理入口，打开模态框集中完成添加、删除、排序，并列出往期未完成待办，可一键挪到今天。
- 进度与空态改为只统计真实待办：没有待办时给出引导文案，不再出现恒定的 2 条占位。
- **BREAKING**（对本地数据的兼容性影响可控）：`TodoItem` 新增 `order` 与 `source` 字段，旧记录的 `order` 由 `createdAt` 派生、`source` 视为 `user`，不做破坏性迁移。
- 演示模式：开启时写入一批带演示标记的示例待办，关闭时只清理这些示例，用户自己添加的待办不受影响。

以下内容自 `add-daily-todo-reminder` 合并而来，实现已在工作区，本变更一并接管其规格与验收：

- **数据层**：Dexie v4 的 `todos` 表（`id, day, remindAt` 索引），按自然日归属，不结转。
- **备份契约**：备份升到 v3 并纳入 `todos`，v2 旧备份仍可导入（待办为空）。
- **桌宠闹钟**：每条待办可设当天提醒，到点由桌面看山冒泡通知，气泡内可「完成」或「5 分钟后再说」。
- **独立通道**：待办闹钟不占用内容推荐配额，也不被专注模式、静音、安静时段拦截，只由设置页的「待办闹钟」开关控制。
- **跨窗口同步**：在桌宠气泡里完成待办后，主窗口通过既有 `storeDirty` 通道同步。

## Capabilities

### New Capabilities

- `today-todo`: 今日工作台的待办清单——条目的创建、完成、删除、标题编辑、拖动排序、当天提醒与往期未完成处理、演示模式下示例待办的写入与清理，以及待办进入本地备份的契约。

### Modified Capabilities

- `reading-workbench`: 移除「今日小目标真实判定」这一要求，工作台不再展示由当天行为派生的两条内置目标；阅读与知识卡统计仍由真实记录计算。
- `kanshan-companion`: 主动冒泡拆成两条来源——内容推荐受专注模式、静音、安静时段与提醒频率约束；待办闹钟作为独立通道，只受自身开关控制。

## Impact

- 共享类型：`src/shared/types.ts`（`TodoItem` 增字段，删除 `TodoView`、`BUILTIN_TODOS`、`BuiltinTodoId`）
- 纯计算层：`src/renderer/src/lib/todo.ts`（排序、跨天查询、提醒到期、顺延）与 `src/renderer/src/lib/todo.test.ts`、`src/renderer/src/lib/todoDemo.ts`（示例待办写入与清理）
- 本地存储：`src/renderer/src/db/index.ts`（v4 `todos` 表）、`src/renderer/src/stores/app.ts`（待办 action 扩展）、`src/renderer/src/lib/backup.ts`（v3 纳入 `todos`）
- 界面：`src/renderer/src/app/components/GoalCard.tsx`（重写为待办清单）、`TodoManagerModal.tsx`、`pages/HomePage.tsx`、`Workspace.tsx`、`styles/style.css`
- 演示模式：`SettingsPage.tsx`（开关联动写入 / 清理示例待办）、`src/renderer/src/mock/seed.ts`（浏览器预览示例）
- 桌宠：`src/renderer/src/pet/PetApp.tsx`（闹钟调度与 `todo` 气泡形态）、`src/shared/petConfig.ts`（`todoReminder`）、`src/shared/contracts.ts`（`Stage` 增 `todo`）