# Tasks

## 1. 类型与纯计算层

- [x] 1.1 在 `src/shared/types.ts` 的 `TodoItem` 增加 `order: number`、`source: 'user' | 'demo'`，删除 `TodoView`、`BUILTIN_TODOS`、`BuiltinTodoId`，验证 `npm run typecheck` 能报出所有旧调用点
- [x] 1.2 在 `src/renderer/src/lib/todo.ts` 移除 `mergeBuiltins`，新增 `todoProgress(items)`（直接统计 `TodoItem[]`）、`orderBetween(prev, next)`、`nextOrder(items)`、`historyTodos(all, now)`、`moveTodoToToday(item, now, maxOrder)`，验证函数导出齐全且无未使用导出
- [x] 1.3 `createTodo` 写入 `order` 与 `source: 'user'`，并让 `sortTodos` 改为「未完成在前 → `order` 升序（缺失用 `createdAt`）→ `createdAt` 升序」，验证 `src/renderer/src/lib/todo.test.ts` 中排序相关用例更新后通过
- [x] 1.4 补充单测：区间取中值、精度耗尽重编号、往期未完成过滤、挪到今天的字段变更（`day` / `order` / `remindAt` / `remindedAt`），验证 `npm run test` 通过

## 2. 本地状态与数据读写

- [x] 2.1 在 `src/renderer/src/stores/app.ts` 增加 `editTodo(id, title)`、`reorderTodos(movedId, prev, next)`、`loadHistoryTodos()` / `historyTodos`、`moveTodoToToday(id)`，验证类型检查通过且每个 action 都在成功后同步本地状态
- [x] 2.2 `loadTodos` 读取今日数据后按新排序规则返回，验证切换页面再回来顺序不变
- [x] 2.3 `addTodo` 分配当日 `nextOrder`，并去掉对已删除类型（`TodoView`）的引用，验证新增两条待办后顺序与输入顺序一致

## 3. 今日待办卡片

- [x] 3.1 重写 `src/renderer/src/app/components/GoalCard.tsx`：只渲染 `TodoItem[]`，每行包含勾选、标题（双击或编辑按钮进入就地编辑，Enter 保存 / Esc 取消）、提醒按钮、删除按钮，验证四条操作各自生效并在刷新后保持
- [x] 3.2 为行加原生 `draggable` 拖拽排序，拖动时高亮落点，松手调用 `reorderTodos`，验证拖动后顺序持久化
- [x] 3.3 底部改为「今日完成 x / y 件」并新增右下角管理按钮；列表为空时不显示进度数字、改显示引导文案，验证空态与有数据两种状态文案正确
- [x] 3.4 在 `src/renderer/src/app/styles/style.css` 补齐新增元素的样式（拖拽手柄、落点高亮、演示标记、管理按钮、空态），验证样式使用现有蓝白变量且不影响 `.panel` 通用样式

## 4. 待办管理面板

- [x] 4.1 新增 `src/renderer/src/app/components/TodoManagerModal.tsx`，复用 `.overlay` / `.modal`，上半部分为今日待办（新增、删除、上移 / 下移），验证面板内改动关闭后立即反映到卡片
- [x] 4.2 面板下半部分列出往期未完成待办（按日期倒序），支持单条与全部「挪到今天」，验证挪动后从往期消失并出现在今日列表
- [x] 4.3 打开面板时调用 `loadHistory()`，无可挪条目时显示空态文案，验证空态与有数据两种展示

## 5. 页面接线

- [x] 5.1 更新 `src/renderer/src/app/pages/HomePage.tsx`：props 改为 `todos` + 进度 + 新增回调，删除 `TodoView` 与内置项点击逻辑，验证 `npm run typecheck` 通过
- [x] 5.2 更新 `src/renderer/src/app/Workspace.tsx`：去掉 `mergeBuiltins` 与 `todayReads` / `todayCards` 的待办派生，接入新 store action，验证今日卡片数据来自真实待办
- [x] 5.3 回归桌宠提醒：确认 `src/renderer/src/pet/PetApp.tsx` 仍能按 `remindAt` 冒泡，设置提醒后到点触发一次且不重复，验证手动设置一分钟后的提醒可收到冒泡

## 6. 演示模式示例待办

- [x] 6.1 新增 `src/renderer/src/lib/todoDemo.ts`：`seedDemoTodos(now)` 幂等写入带 `source: 'demo'` 的示例条目，`clearDemoTodos()` 只删 `source === 'demo'`，验证连续开启两次不叠加、关闭后用户条目仍在
- [x] 6.2 在 `src/renderer/src/app/SettingsPage.tsx` 的演示开关回调中接入写入 / 清理，并在切换后刷新今日待办，验证打开开关卡片出现示例条目、关闭后消失
- [x] 6.3 `src/renderer/src/mock/seed.ts` 补充示例待办（`source: 'demo'`），保持仅在浏览器预览且表为空时写入，验证 `npm run dev:ui` 下待办卡片有内容

## 7. 集成验证

- [x] 7.1 运行 `npm run typecheck && npm run lint && npm run test`，确认全部通过且未新增 lint 错误
- [x] 7.2 运行 `npm run build` 与 `TMPDIR=/private/tmp npx playwright test`，确认构建成功、三条冒烟测试通过
- [x] 7.3 手动走查：添加 / 勾选 / 编辑 / 拖动 / 删除 / 设提醒 / 往期挪到今天 / 演示模式开关八条路径各走一次，确认与规格一致

## 8. 待办闹钟独立通道

- [x] 8.1 在 `src/renderer/src/lib/todo.ts` 增加 `snoozeTodo(item, delayMs)`，把提醒顺延并清空 `remindedAt`，验证单测覆盖顺延后的时刻与可再次触发
- [x] 8.2 调整 `src/renderer/src/pet/PetApp.tsx` 的提醒循环：去掉专注模式 / 降低打扰 / 安静时段的拦截，只保留「待办闹钟」开关、非空闲顺延与 2 小时错过消账，验证注释与代码一致
- [x] 8.3 提醒气泡的「稍后再说」改为「5 分钟后再说」，写入顺延后的提醒并收起气泡，验证五分钟后同一条会再次进入到期判定
- [x] 8.4 更新设置页「待办闹钟」的说明文案，明确不占次数、不受专注模式与安静时段影响，验证文案与实际行为一致
## 9. 合并自 add-daily-todo-reminder（已实现，随本变更一并验收）

这组任务原属 `add-daily-todo-reminder`，实现已在工作区，规格与本变更合并后在此登记，避免两份清单互相矛盾。

- [x] 9.1 Dexie 升到 v4 新增 `todos: 'id, day, remindAt'`，v1–v3 的 `stores()` 定义原样保留，验证老库自动升级后原有数据完好
- [x] 9.2 `src/renderer/src/lib/backup.ts` 的 `BackupPayload` 纳入 `todos`，`BACKUP_VERSION` 升到 3，`collectBackup` / `parseBackup` / `applyBackup` / `clearLocalData` 四处同步，验证 `backup.test.ts` 的 v3 往返、v2 旧备份兼容、替换模式清空三条用例通过
- [x] 9.3 `src/shared/petConfig.ts` 增加 `todoReminder`（默认 `true`）并在 `normalizePetConfig` 兜底；`ConfigPatch` 的 zod schema 同步，验证老 `config.json` 读出来为开启
- [x] 9.4 `Stage` 联合类型增加 `'todo'`，`PetApp.tsx` 新增待办提醒气泡：展示标题与提醒时刻，提供「完成」与「5 分钟后再说」，验证桌面端与 `dev:ui` 下都能正常渲染
- [x] 9.5 气泡内「完成」写库并调 `window.api.notifySaved()`，经既有 `storeDirty` 通道让主窗口重读 todos，验证主窗口列表与进度即时更新
- [x] 9.6 提醒循环用 30 秒轮询而非一次性定时器，`remindedAt` 落库防重复；桌宠窗口不可见时跳过且不消账，恢复可见后立即判断一次，验证收起期间到点的提醒在唤出后仍会冒泡
- [x] 9.7 设置页「伙伴设置」增加「待办闹钟」开关，文案说明不占次数、不受专注模式与安静时段影响，验证关闭后待办不冒泡而热榜推荐不受影响

**已废弃**：原变更中的「系统内置项与用户待办的边界」要求（内置项派生、不可删）已由本变更的「真实条目」要求取代，相关代码 `BUILTIN_TODOS` / `mergeBuiltins` 一并删除，不再保留兼容。

## 10. 验证反馈的收尾（来自 verify-change 报告）

- [x] 10.1 在 `tests/e2e/todo.spec.ts` 增加待办主路径用例：添加 → 勾选 → 打开管理面板 → 展开已完成 → 删除 → 回到空态，验证 `npx playwright test` 四条用例全绿
- [x] 10.2 改写 `design.md` 决策 8 为「独立待办 sheet」，记录头部进度、吸顶添加、分组折叠与胶囊入口，与实现对齐
- [x] 10.3 在 `design.md` 决策 7 补记「窗口不可见时跳过且不消账、可见时立即判断」这条后加约束
- [x] 10.4 删除随「小目标」失去调用方的 `todayReadCount` 及其单测，验证 `npm run typecheck` 与 `npm run test` 通过
