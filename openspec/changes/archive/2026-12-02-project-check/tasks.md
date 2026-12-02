# Tasks

## 1. 检查规则与数据采集

- [x] 1.1 新建 `src/renderer/src/lib/healthCheck.ts`：定义 `CheckLevel` / `HealthItem` / 字段最小表与 `evaluateHealth(snapshot)` 纯函数；验证：`npx vitest run healthCheck` 覆盖通过、提醒、失败三级的判定用例
- [x] 1.2 新建 `src/renderer/src/lib/healthCollect.ts`：用 `Promise.allSettled` 并行采集各表 `count()` 与限量抽样、`kanshan-v1` 原文、`window.api.getConfig` 与 `petVisible`；验证：单测注入假 db/api，模拟单表抛错时其余项仍返回结果
- [x] 1.3 补 `healthCheck.test.ts`：覆盖偏好缺失/损坏/版本落后、模型未配置/地址非法、知乎密钥缺失、待办缺 `day`、待读缺 `url`、浮宠隐藏；验证：`npm test` 全部通过且新增用例覆盖上述分支

## 2. 检查页与导航

- [x] 2.1 `workspaceStore.ts` 的 `Page` 增加 `check`，`components/Sidebar.tsx` 增加「项目检查」入口；验证：`npm run typecheck` 通过，侧栏点击后主内容区切换到检查页
- [x] 2.2 `Workspace.tsx` 增加 `goSettings(tab)` 与 `check` 页路由，复用现有 `openModelSettings` 的跳转方式；验证：从检查页点「模型配置」「知乎配置」分别落在对应标签，移动端侧栏自动收起
- [x] 2.3 新建 `src/renderer/src/app/pages/CheckPage.tsx`：未运行时展示待检查项与「开始检查」，运行中逐项显示状态，完成后显示汇总数量与检查时间；验证：`npm run dev` 手工走查空态 → 运行 → 完成三个状态

## 3. 结果分级与修复入口

- [x] 3.1 检查页按失败 → 提醒 → 通过排序渲染，汇总区显示三类数量；验证：构造至少一条失败与一条提醒时，失败项排在最前，汇总数量与列表一致
- [x] 3.2 把 `fix.action` 映射到设置标签跳转，`backup` 映射到复用 `lib/backup.ts` 的 `collectBackup` + `downloadJson`；验证：点击跳转落点正确，点击导出生成 `kanshan-backup-*.json`
- [x] 3.3 无应用内入口的问题只显示文字建议（如重启应用、先导出再重置），不渲染无效按钮；验证：隐藏浮宠后运行检查，该项只有文字建议与提醒级结论

## 4. 工程健康检查流程

- [x] 4.1 依次执行 `npm run typecheck`、`npm run lint`、`npm test`，记录 error 数与 warning 数；验证：三条命令均退出码 0，且 lint error 为 0，warning 数量与基线（115）比较后记录差异
- [x] 4.2 执行 `openspec validate --specs`；验证：14 个能力全部通过，无失败项
- [x] 4.3 汇总本次工程检查的问题清单与修复顺序（阻断项在前、新增 warning 在后），在完成汇报中给出命令、结果与待修复项；验证：汇报内容与实际命令输出一致

## 5. 集成验收

- [x] 5.1 运行完整 `npm run typecheck && npm run lint && npm test`；验证：全部通过且未新增 lint warning
- [x] 5.2 手工走查检查页在 1440px、1024px、760px 三档宽度下的布局；验证：无横向滚动条、无元素重叠，符合 `interface-layout` 的响应式约束
- [x] 5.3 执行 `openspec validate project-check`；验证：变更校验通过，无 warning

## Workflow follow-up

- 实现与验收完成后，按项目评审要求归档本变更，并确认归档后的主规格可正常读取。