# Design

## Context

当前「我的知识」页由三段拼成：`Workspace.tsx` 的 `Heading`（页头）→ `FavoritesPanel`（顶部知乎收藏面板）→ `KnowledgeLibrary`（`stat-row` + 两个 Tab）。数据来源混杂：

- 收藏文章：`articles`（预置演示正文）按 localStorage `saved` 过滤，手动链接存在 `links`，备注在 `linkNotes`，已读在 `read` / `readLinks`。
- 知识卡：来自 Dexie `cards`，但归档状态是 localStorage `archivedIds`，在 `Workspace` 里合成为 `archived` 布尔值。
- 知乎收藏：`window.api.favorites(20)`，只读。

约束：不改主进程 IPC 契约（`favorites(limit)` 已够用）；沿用现有视觉 token 与 `knowledge.css`；不新增依赖；不注入任何 mock 条目。

## Goals / Non-Goals

**Goals:**

- 三个平级 Tab；页头 + 统计行压缩到当前约一半高。
- 收藏文章落到真实 `readingItems` 表，旧手动链接与归档状态一次性迁移。
- 知识卡筛选用固定 8 库 + 收件箱 + 状态；归档写入卡片字段并排除出人格。
- 知乎收藏作为独立只读 Tab；所有列表只读真实数据，空态如实说明。
- 完成后输出真实缺口清单。

**Non-Goals:**

- 不做文章正文抓取、站内真实阅读器、知乎收藏导入。
- 不改变人格映射与防抖规则，只改传入的数据集合。
- 不做跨设备同步、分页加载知乎收藏。
- 不改发现页的问答、搜索与额度逻辑。

## Decisions

### D1. 用 Dexie `readingItems` 承载收藏文章

新增 `ReadingItem`（`src/shared/types.ts`）与 `db.version(2).stores({ readingItems: 'id, url, addedAt, readAt' })`。字段：`id / url / title / author / summary / platform / source('discover'|'reader'|'manual') / addedAt / readAt|null / cardId?`。

替代方案是继续用 localStorage：迁移成本低，但跨窗口（桌宠窗）与备份导出都读不到，也无法索引。选 Dexie 与知识卡一致。

去重按 `url`：写入前 `where('url').equals(url).first()`，存在则提示「已在待读」，不新增。

### D2. 迁移只搬真实链接，不搬预置文章

一次性迁移（kv 标记 `readingItemsMigrated`）：

- `links`（用户手动添加的 URL）→ `readingItems`。
- `archivedIds` → 逐张写 `cards.archivedAt`。
- `saved` / `read` / `progress` 指向 `data.ts` 的 `articles`，属于演示正文，**不迁移**；迁移后这些 key 不再被读取。

理由：迁移预置示例等于把 mock 重新注入真实库，与「不注入 mock」冲突。旧演示收藏消失是可接受的取舍，记录在风险里。

### D3. 页头压缩用页面级作用域，不改全局

在 library 页外包一层 `.library-page`，照搬发现页已有的紧凑写法新增作用域规则：

- `.library-page .page-heading`：`margin-bottom` 10px、`h1` 18px、`p` 9px、overline 6px。
- `.library-page .stat-row`：`margin-bottom` 12px、`gap` 12px、`strong` 16px、`span` 9px、图标 16px。

不改 `.page-heading` / `.stat-row` 基础规则，避免影响首页与其他页；窄屏下保留自适应，不强行压到不可读。

### D4. 三 Tab 与搜索范围

`KnowledgeLibrary` 接收 `section` 为三个 Tab 之一；`stat-row` 固定在 Tab 行上方（仍归页头板块，一起压缩）。`FavoritesPanel` 改为只在「知乎收藏」Tab 内渲染，不再常驻页首。搜索框仍在 Tab 行右侧，只在收藏文章 / 知识卡内过滤。

### D5. 知识卡筛选固定全集

状态筛选 `使用中 / 已归档`；知识库筛选 `全部 / 收件箱 / KNOWLEDGE_BASES 8 项`，不再用 `new Set(cards.map(tag))` 动态生成。收件箱显示使用中数量；排序直接用 `db.cards.orderBy('createdAt').reverse()` 的结果，列表不再二次排序。

### D6. 归档写入 `archivedAt`

`KnowledgeCard` 增加 `archivedAt?: number | null`；`stores/app.ts` 增加 `archiveCard(id, archived)`：写库、更新内存、`refreshPersona`。`toUiCard` 以 `Boolean(c.archivedAt)` 作为 `archived`。删除 `Store.archivedIds` 及其合成 effect。人格侧在 `loadPersona` / `refreshPersona` 读库后过滤 `!archivedAt`。

### D7. 发现页补「收藏文章」入口

`DetailDrawer` 增加「收藏文章」按钮，调用一个 `addReadingItem` 动作写 `readingItems`（标题、链接、作者、摘要、来源 `discover`），并与「存知识卡」并列、互不替代。卡片网格是否也放入口作为次要项，可在实现时按空间决定。

### D8. 移除收藏文章的演示种子

`Workspace` 的 `defaults` 改 `saved: []`、`progress: {}`、`cards: []`、`links: []`，并停止在 library 渲染 `articles`。首页阅读器与首页卡片仍用 `articles`（既有演示边界），但不再向收藏文章注入默认条目。

### D9. 知乎收藏只读复用

保留 `FavoritesPanel` 组件，取 `favorites(50)`；仅标题、作者、摘要、打开原文。失败 / 演示模式沿用现有回落与说明，不新增写入路径。

## Risks / Trade-offs

- 旧演示收藏不迁移 → 老用户会看到收藏文章变空。属于刻意取舍，用空态引导重新收藏。
- `readingItems` 没有正文抓取 → 条目只有标题 / 摘要 / 外链，不能站内读全文。这是下一阶段的真实缺口。
- 阅读器仍是预置正文 → 从阅读器收藏会写入演示文章的标题与摘要。实现时在阅读器收藏点标注来源，缺口清单中列出。
- 固定 8 库会出现空分类 → 需要空态而不是隐藏，符合「固定全集」要求。
- 页头压缩可能在极窄屏过挤 → 用媒体查询在窄屏回退到接近原尺寸。
- Dexie 升到 version 2 后不可回退到旧版本 → 只做加法（新表、新字段），旧版本仍可读 `cards`。

## Migration Plan

1. `db.version(2)` 仅新增 `readingItems` 表，`cards` 结构不变。
2. 应用启动后执行一次性迁移：`links` → `readingItems`；`archivedIds` → `cards.archivedAt`；写入 kv `readingItemsMigrated = true`。
3. 迁移完成后 library 只读 `readingItems` / `cards`；旧 localStorage 键保留但不再读取，避免误删其余设置。
4. 回滚策略：数据为加法式新增，移除界面读取即可回到现状；不降级 Dexie 版本。
