# Proposal

## Why

当前「我的知识」页是「顶部知乎收藏面板 + 收藏文章 / 知识卡两个 Tab」的结构，收藏文章与链接存在 localStorage，知识卡归档状态也存在 localStorage，和已定稿的设计（三平级 Tab、真实 IndexedDB 存储、归档落到卡片字段）不一致。同时页头与统计行过高，挤占正文，Tab 区域被压到首屏以下。

本次按定稿改造这一页，并保证页面只展示真实 Dexie / IPC 数据，不注入任何 mock 数据，改造后能直接看出真实还缺什么。

## What Changes

- **页面结构**：改为三个平级 Tab「收藏文章 / 知识卡 / 知乎收藏」，搜索框位于 Tab 行右侧，只过滤收藏文章与知识卡。
- **页头压缩**：把三个 Tab 上方的板块（页头 + 统计行）整体缩小到当前的约 1/2 高度，做法沿用发现页已有的紧凑页头样式，不改变全局排版。
- **收藏文章接入真实存储**：新增 Dexie 表 `readingItems`，来源为发现页收藏、阅读器收藏、手动添加链接；发现页新增「收藏文章」动作；首次启动只把旧 localStorage 的 `links`（真实 URL）迁移进来，指向预置演示正文的 `saved` 不迁移；迁移后 localStorage 不再作为数据源。
- **移除演示种子**：清掉 `defaults` 里的示例收藏、阅读进度与示例知识卡，收藏文章不再渲染 `articles` 预置内容。
- **收藏文章状态**：只保留「待读 / 已读」两态，打开原文不自动算已读，点「标记读完」才写 `readAt`；可取消收藏；移除个人备注；有摘要的条目可存成知识卡。
- **知识卡筛固定全集**：筛选改为「使用中 / 已归档」＋「全部 / 收件箱 / 8 个知识库」，收件箱显示使用中数量；卡片按创建时间倒序。
- **归档落库**：`KnowledgeCard` 增加 `archivedAt` 字段并写入 IndexedDB，移除 localStorage `archivedIds`；归档卡不参与知识人格计算，也不计入收件箱与知识库数量。
- **知乎收藏独立只读 Tab**：`window.api.favorites(50)`，只展示与跳转原文，不导入待读、不存卡、不搜索、不分页。
- **不注入 mock**：改造后所有列表只基于真实 IndexedDB / IPC 数据，空态如实说明缺什么；不新增任何演示条目。
- **真实缺口清单**：实现完成后输出一份「改完后真实缺什么」的清单（数据、接口、能力缺口）。

## Capabilities

### New Capabilities

- `my-knowledge`: 定义「我的知识」页的结构与数据边界，包含收藏文章（本地待读清单）、知识卡列表与归档、只读知乎收藏三个 Tab，以及页头压缩、空态与真实数据约束。

### Modified Capabilities

（无：本次不改变 discover-qa、global-search、knowledge-personality 的既定需求；归档排除只影响实现层传入的数据，不改变人格映射规则本身。）

## Impact

- 渲染层：`src/renderer/src/next/Workspace.tsx`（library 页结构与页头）、`KnowledgeLibrary.tsx`（三 Tab / 筛选 / 空态）、`FavoritesPanel.tsx`（并入知乎收藏 Tab 或改只读列表）、`bridge.ts`（`KnowledgeCard.archivedAt` 映射）、`styles/knowledge.css` / `styles/style.css`（页头与统计行压缩、只读知乎收藏列表样式）。
- 数据层：`src/renderer/src/db/index.ts` 新增 `readingItems` 表与版本升级；`src/renderer/src/stores/app.ts` 增加收藏文章读写与归档写入。
- 类型：`src/shared/types.ts` 的 `KnowledgeCard` 增加 `archivedAt`；新增 `ReadingItem` 类型。
- 人格：`src/renderer/src/lib/persona.ts` 计算时排除归档卡。
- 发现页 / 阅读器：发现页卡片详情新增「收藏文章」写入 `readingItems`；阅读器收藏改写 `readingItems` 而非 localStorage `saved`。
- 不改动主进程 IPC 契约（`favorites` 已支持 limit 参数）；不引入新依赖。
