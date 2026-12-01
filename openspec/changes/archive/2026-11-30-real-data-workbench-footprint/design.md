# Design

## Context

两条页面的数据真源已经分成两半：阅读记录与知识卡在 Dexie（`readingItems.readAt`、`cards.createdAt`），而今日打卡、周历、到访天数、阅读分钟与今日目标在 `localStorage` 的 `kanshan-v1` 里，其中 `minutes` 在全库没有任何写入点。渲染层通过 `stores/app.ts` 访问 Dexie，主进程不持有数据库。详见 proposal.md。

## Goals / Non-Goals

**Goals:**

- 今日工作台与阅读足迹的所有统计都能从本地持久记录重新计算，重启不丢。
- 让「打卡」成为真实、可持久化的用户行为，而不是本地演示数组。
- 派生逻辑集中为纯函数，可单测、可被两个页面复用。

**Non-Goals:**

- 不新增主进程 IPC、preload API 或远端接口；数据真源仍是渲染层 IndexedDB。
- 不做阅读时长采集（外链阅读无法可靠计时），因此不保留「分钟」指标。
- 不迁移旧的演示打卡数据，也不保留任何演示兜底。

## Decisions

### 决策 1：到访记录落 Dexie 新表 `visits`，而不是继续用 localStorage

手写打卡是用户显式行为，无法从 `readAt` 推导。新增 `visits` 表（主键为本地自然日 `YYYY-MM-DD`，另存 `at` 时间戳），打卡时 `put`，同一天重复写入不会增加天数。相比继续用 localStorage，Dexie 与卡片、收藏同库，重启、换窗口、清缓存后的行为一致；相比纯派生，保留了「今天来打个招呼」这一交互语义。

### 决策 2：删除 `checks` / `minutes` / `goal`，并在本地 Store 迁移中清掉旧值

这三个字段在 `next/Workspace.tsx` 的本地 Store 里（`localStorage` 键 `kanshan-v1`），由组件自己的 `migrate` / `schemaVersion` 维护，`stores/app.ts` 没有 persist。为避免旧演示值“复活”，把 `schemaVersion` 升到 3，并在 `migrate` 中显式删除这三个键；`stores/app.ts` 只新增 `visits` 相关状态与动作。旧打卡数组不转换为 `visits` 记录：那是演示数据，转成真实统计会污染口径。

### 决策 3：「分钟有效阅读」替换为「连续阅读天数」

分钟数没有采集点，且当前阅读多跳转外链，无法可靠计时。用可由 `readingItems.readAt` 计算的连续阅读天数替代，横幅里的「N/15 分钟」相应改为「今日读完 N 篇 / 3 篇」。替代方案是新增阅读会话计时表，但需要定义有效阅读、切后台、单次上限等规则，超出「接真实数据」的范围。

连续天数口径：取最近一个有已读记录的本地日期为终点，向前逐日连续计数；没有已读记录为 0。最近一次阅读距今超过一天时，不再按今天补 0，而是显示该段连续长度。

### 决策 4：聚合逻辑集中在 `lib/activity.ts` 纯函数

提供 `dayKey(date)`、`uniqueDays(dates)`、`readDays(items)`、`visitDays(visits)`、`readingStreak(readDays, today)`、`todayReadCount(items, today)` 等纯函数；日历所需的「某日是否有到访/阅读」由集合查询得到。`persona.ts` 里的 `dayKey` 保持不动，避免影响人格计算。纯函数便于用现有 vitest 覆盖连续天数与同日去重边界。

### 决策 5：日历用「到访 + 阅读」双来源标记

单元格同时表达两种事实：有到访（打卡）与有阅读（`readAt`）。同日两者都有时合并显示一个更实的标记，并在点击时列出当天到访与完成阅读数；既无到访也无阅读的日期点击提示「当天没有记录」。图例同步改成「到访 / 阅读」。

## Risks / Trade-offs

- [旧用户的演示打卡消失] → 这是有意为之（BREAKING），页面回到真实 0；用真实空态而不是补假数据。
- [连续天数的口径与用户直觉不同] → 指标名改为「连续阅读」，并在旁边加一行口径说明；不采用「日历连续登录」语义。
- [本地时区跨午夜导致日界误差] → 统一用本地 `YYYY-MM-DD` 作为日键，与现有 `persona` 的日界一致。
- [Dexie 升级失败] → v3 只新增表、不改旧表结构，回滚代码不会破坏已有数据。

## Migration Plan

1. Dexie 升到 version 3，仅新增 `visits` 表，旧表与索引保持不变。
2. 本地 Store `schemaVersion` 升到 3，`migrate` 删除 `checks`、`minutes`、`goal`；其余字段原样保留。
3. 发布后首次打开：数据库升级 + 旧持久化字段清理各执行一次；不需要回填历史打卡。
4. 回滚：代码回退后 `visits` 表闲置即可，不影响旧版本读写。
