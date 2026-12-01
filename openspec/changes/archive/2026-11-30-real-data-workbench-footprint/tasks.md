# Tasks

## 1. 数据层

- [x] 1.1 在 `src/renderer/src/db/index.ts` 升到 version 3，新增 `visits` 表（主键 `day`，字段 `at`），旧表与索引不变。验证：`npm run build` 通过，首次启动不触发数据清空
- [x] 1.2 在 `src/renderer/src/next/Workspace.tsx` 的本地 Store（`localStorage` 键 `kanshan-v1`）删除 `checks`、`minutes`、`goal` 字段与对应演示写入，`schemaVersion` 升到 3 并在 `migrate` 中删除旧三个键；移除设置页里以「分钟」为单位的每日阅读目标。在 `src/renderer/src/stores/app.ts` 新增 `visits` 状态与 `loadVisits` / `checkInToday` actions。验证：`npx tsc --noEmit -p tsconfig.web.json` 通过，刷新后 localStorage 中不再出现这三个键

## 2. 派生函数与单测

- [x] 2.1 新建 `src/renderer/src/lib/activity.ts`，实现 `dayKey`、`uniqueDays`、`readDays`、`visitDays`、`readingStreak`、`todayReadCount`。验证：新增 `activity` 单测，覆盖同日去重、跨月、连续中断、无记录为 0
- [x] 2.2 运行 `npm test`，确认新增单测与现有 persona/bridge 测试全部通过

## 3. 今日工作台接入

- [x] 3.1 首页打卡按钮、周历与「累计到访」改读 `visits`，重复点击同一天不增加天数；移除 `[MOCK]` 注释。验证：同一天点击两次后累计天数不变
- [x] 3.2 小目标两项改为按当天真实已读数与当天新增知识卡判定，去掉写死的「+20」奖励；底部「N/15 分钟」改为「今日读完 N 篇 / 3 篇」。验证：只读一篇并收一张卡时两项完成状态正确，页面无写死数字

## 4. 阅读足迹接入

- [x] 4.1 统计行改为到访天数、连续阅读天数、完成阅读、知识收获四个真实指标，移除分钟数。验证：本地无已读记录时连续阅读显示 0
- [x] 4.2 日历按到访日与阅读日双来源标记，点击日期显示当天真实到访与完成阅读数，空白日期提示无记录；图例同步为「到访 / 阅读」。验证：只有已读、没有打卡的日期显示为阅读日

## 5. 验证

- [x] 5.1 运行 `npx tsc --noEmit -p tsconfig.web.json`、`npm test`、`npm run build`，确认全部通过
- [x] 5.2 在 dev 环境依次验证：全新数据下两页统计为 0；打卡后周历/到访/日历更新；标记读完文章后足迹与日历更新；重启应用后数据仍在。截图留档

## Workflow follow-up

- 样式与文案如与现有视觉不协调，在实现阶段微调，不新增需求。
- 完成后按项目流程归档本变更。
