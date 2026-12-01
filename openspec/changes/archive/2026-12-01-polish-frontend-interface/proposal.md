# Proposal

## Why

当前渲染层界面（`src/renderer/src/next/`）延续了早期高密度稿的排版：正文与辅助文字普遍只有 8–12px，信息层级靠颜色深浅区分，页面容器与卡片间距在不同页面各自为政，1440 / 1024 / 760 三档宽度下部分卡片挤压、表格与统计块溢出。功能已联通真实数据，视觉却没有跟上，导致可读性与一致性不足。此时统一排版与响应式行为，成本最低且不影响任何数据逻辑。

## What Changes

- 统一字号与层级：建立一套页面级字号阶梯（标题 / 区块标题 / 正文 / 辅助 / 微标签），正文与可点击元素不小于可读下限，弱化文字仍保留对比度。
- 统一页面骨架：统一 `main` 容器内外边距、页头（overline + h1 + 副标题 + 右侧操作）对齐方式、区块标题与卡片间距节奏，使五个主页面（今日工作台、发现与问答、我的知识、看山伙伴、阅读足迹）与设置页观感一致。
- 收紧卡片密度：重排首页右栏卡片内边距与信息行距；统一 `.article-grid`、`.stat-row`、`.quick-links`、`.skin-grid` 在不同宽度下的列数与最小宽度，避免文字换行挤压。
- 统一响应式断点：以 1440 / 1024 / 760 三档为验收宽度，收敛现有 1550 / 1200 / 1000 / 760 的零散规则，保证三档下无横向溢出、侧栏与主区不重叠。
- 统一状态外观：空态、加载态、禁用态使用同一套排版与色调（沿用现有浅灰 / 蓝色体系）。
- 明确不改动：保留浅灰底色 `#f6f7f9`、白色 218px 侧栏、蓝色主色 `#4269dc`、圆角卡片、柔和阴影、Noto Sans SC 字体与看山插画/图标，不引入新的视觉体系。

## Capabilities

### New Capabilities

- `interface-layout`: 规定渲染层各页面的字号阶梯、间距节奏、卡片密度、页面容器与响应式断点行为，以及空态 / 加载态的统一呈现；只约束视觉呈现与布局，不涉及数据来源与业务逻辑。

### Modified Capabilities

无。现有 `reading-workbench`、`discover-qa`、`my-knowledge`、`kanshan-companion`、`global-search`、`knowledge-personality`、`saved-article-detail` 均描述数据与交互行为，本次不改变其需求。

## Impact

- 代码：主要改动 `src/renderer/src/next/styles/style.css` 与 `styles/knowledge.css`；`Workspace.tsx`、`DiscoverPage.tsx`、`SettingsPage.tsx`、`KnowledgeLibrary.tsx`、`FavoritesPanel.tsx`、`PersonaPanel.tsx`、`PersonalityHighlight.tsx`、`ZhihuToolbox.tsx` 仅允许调整 className 与包裹层级，不改数据读取、状态管理与事件逻辑。
- 不涉及：Zustand store、Dexie schema、主进程 IPC、`lib/activity.ts` 统计口径、测试断言。
- 验收：1440 / 1024 / 760 三档宽度逐页检查无横向溢出、无元素重叠、字号层级清晰；现有 `npm run typecheck` 与 `npm test` 保持通过。
