# Design

## Context

聊天装配目前在 `petPrompt.buildContext` 完成：人格系统提示 → 引用块 → 最近 12 条 → 本次输入。设置里的桌宠名字与用户称呼存在 localStorage 的 `kanshan-v1`（`workspaceStore`），系统提示里的名字仍是硬编码。备份当前为 v4，只覆盖既有表与 kv 白名单。数据库最高为 v5（`conversations` / `messages`）。

## Goals / Non-Goals

**Goals:**

- 记忆读写、注入与展示自成一层，不改动已有的消息表结构。
- 模型提议格式简单、可容错；解析失败不影响回答正文。
- 身份同步与事件写入都不阻塞主流程。

**Non-Goals:**

- 不做向量检索或额外的 embedding 调用。
- 不做记忆的跨设备合并与冲突解决。
- 不在桌宠浮宠窗口内提供记忆管理界面（管理只在伙伴页）。

## Decisions

### 1. `memories` 表与 Dexie v6

新增 `MemoryKind = 'preference' | 'fact' | 'event' | 'identity'`，表结构：

```
memories: 'id, kind, source, originId, createdAt, updatedAt, lastUsedAt, *keywords'
```

字段：`id`、`kind`、`content`、`source`（`petName` / `userName` / `card` / `todo` / `chat`）、`originId`（去重用，如卡片 id）、`keywords`（本地分词结果）、三个时间戳。v6 只新增此表，v1–v5 保持不变。

备选：复用现有 `kv` 存 JSON 数组。无法按类型/时间索引，也难以做 LRU 淘汰，放弃。

### 2. 提议协议与解析

要求模型在回答最后一行输出：

```
[[记忆:偏好]] 先看结论再看推导
```

写入聊天 store 的解析函数 `extractMemoryOffer(text)`：命中最后一行固定前缀才视为提议，剥离该行后再落库正文；类型仅接受「偏好」「事实」。解析结果存到消息的可选字段 `memoryOffer?: { kind; content; accepted?: boolean }`，不新增表、不升级备份格式。

备选：JSON 代码块。模型更易输出多余文字导致解析失败，且会污染 Markdown 展示，放弃。

### 3. 注入：本地排序 + 独立系统段

新增纯函数 `rankMemories(all, query, disabledKinds, now, limit = 8)`：身份类无条件入选；其余按「关键词命中（查询与记忆内容的 2 字以上公共片段）+ 时间衰减 + 最近使用」打分排序。选中条目的 `lastUsedAt` 在发送后更新。注入文本每条截断（约 120 字），总长控制在约 800 字，作为独立 system 段放在人格提示之后、引用块之前，不占 12 条消息窗口。

### 4. 身份记忆与动态名字

`Workspace` 在 `name` / `userName` 变化时（含首次挂载）调用 `upsertIdentityMemory(source, value)`，按 `source` 覆盖同一条记录。`systemPrompt` 增加 `identity` 参数，用当前名字替换硬编码的「看山」/默认称呼；名字来源读身份记忆（失败时回退设置值），保证桌宠窗口的请求也使用最新名字。

### 5. 事件记忆

`addEventMemory(source, originId, content)` 按 `source + originId` 去重：存在则只更新 `updatedAt`。调用点：`stores/app.addCard` / `settleCard`（卡片标题）与 `toggleTodo` 完成时（待办标题）。调用为异步且吞掉异常，记忆失败不影响主操作。

### 6. 管理与分类开关

伙伴页新增「看山记得的事」区块：按类型分组、显示内容与更新时间、支持删除；分类开关存 `kv` 的 `memoryPrefs`（记录被关闭的类型列表），并加入 `BACKUP_KV_KEYS`。关闭的类型不再注入、不再接受新提议，但已有内容保留在列表。

备选：开关放 localStorage 设置。无法随备份迁移，放弃。

### 7. 容量与备份

写入后若某类超过 200 条，按 `lastUsedAt` 升序删除（身份类排除）。备份升到 v5：`BackupPayload` 增加 `memories`，`parseBackup` 对 v4 及更早缺失该字段时补空数组，`applyBackup` 事务加入 `memories` 表并在统计里增加条数。

## Risks / Trade-offs

- [模型不按格式输出提议] → 解析失败按普通文本展示，不产生记忆，不影响回答；提示词里给出唯一示例。
- [记忆噪音与隐私] → 偏好/事实必须用户点击才写入；列表可删、分类可关；注入只发送本地选中的短文本。
- [关键词匹配对中文效果一般] → 使用 2 字公共片段 + 时间衰减的轻量方案，先保证可用与零额外成本；后续可替换排序函数。
- [注入块过长抬高成本] → 单条与总长双重截断，默认最多 8 条。
- [双窗口身份不同步] → 身份记忆写 Dexie，桌宠窗口每次请求前读取，天然共享；管理操作只在主窗口发生。

## Migration Plan

新增表对旧数据无迁移成本。备份 v5 兼容 v4 导入；回滚时旧代码忽略 `memories` 表，不破坏既有数据。
