# Proposal

## Why

「今日工作台」和「阅读足迹」的大部分统计仍来自 `localStorage` 里的演示字段：今日打卡、周历、累计到访、阅读分钟与今日小目标都不来自真实记录，其中「分钟有效阅读」全库没有任何写入来源，永远显示 0。真实数据其实已经存在本地 IndexedDB（`readingItems.readAt`、`cards.createdAt`），现在把这两页接上真实数据，去掉最后一批评测用的假统计。

## What Changes

- 新增本地「到访记录」持久化（Dexie 新表 `visits`），今日打卡改为写入数据库；旧 `localStorage.checks` 不再作为任何统计的数据源。
- 今日工作台：打卡按钮、周历与「累计到访」都读真实到访记录；「给今天一个小目标」按当天真实读完文章数与当天新增知识卡数判断，移除写死的「+20」奖励；底部「今日有效阅读 N/15 分钟」改为「今日读完 N 篇 / 3 篇」。
- 阅读足迹：天来访改为真实到访天数；无数据来源的「分钟有效阅读」替换为「连续阅读天数」（由已读文章的 `readAt` 派生）；阅读日历同时标记「到访日」与「有阅读行为的日子」，点击日期显示真实当天记录。
- **BREAKING**：从本地 Store 删除 `checks`、`minutes`、`goal` 三个演示字段；已有用户数据不迁移为统计，只忽略旧值。
- 两页所有统计 MUST 来自 IndexedDB，不再出现 mock/写死数字，也不再保留 `[MOCK]` 注释。

## Capabilities

### New Capabilities

- `reading-workbench`: 定义今日工作台与阅读足迹的统计口径、到访记录持久化、日历标记与真实空态。

### Modified Capabilities

（无）

## Impact

- 渲染层：`src/renderer/src/next/Workspace.tsx`（首页与足迹两块）、`src/renderer/src/stores/app.ts`（Store 字段与到访 actions）、`src/renderer/src/db/index.ts`（v3 表）、新增 `src/renderer/src/lib/activity.ts`（日期与连续天数派生）。
- 测试：新增 `activity` 派生函数单测；现有 persona/bridge 测试不受影响。
- 不涉及主进程 IPC、preload、`@shared/types` 与知乎接口；不引入远端后端。
