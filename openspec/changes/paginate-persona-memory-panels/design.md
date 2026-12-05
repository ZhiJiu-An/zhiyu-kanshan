# Design

## Context

伙伴页已经有外层 Tab（衣橱 / 性格 / 共同记忆），实现方式在 `PetPage.tsx`：`role="tablist"` + `aria-selected` + `tabIndex` + 键盘处理，面板用 `role="tabpanel"` 包裹。外层 Tab 的状态由页面级 `petTab` 控制。

「性格」内容在 `PersonaPanel.tsx` 内部自上而下排列：类型与四轴、样本口径、知识分布、八种锚点表；人格数据在面板挂载时的 `useEffect` 里加载。「共同记忆」内容在 `PetPage.tsx` 里由 `MemoryPanel`（订阅 Dexie `memories` 的 `liveQuery`）与「一起看过的卡」列表上下堆叠。

## Goals / Non-Goals

**Goals:**

- 两个模块都改为子页结构，每页只承载一类信息，首屏可见核心结论。
- 子页交互与外层 Tab 一致（语义、键盘、焦点），且切换不触发重复加载。
- 从性格卡跳转进入时稳定落在「类型」页。

**Non-Goals:**

- 不改外层三个 Tab 的名称与顺序。
- 不新增数据、不改变记忆分类开关与知识卡排序口径。
- 不做子页记忆（刷新或重进页面回到第一页）。

## Decisions

**1. 抽一个轻量 `SubTabs` 组件，两处复用**

新增 `src/renderer/src/app/components/SubTabs.tsx`：接收 `items`（key + 文案）、`active`、`onChange` 与 `idPrefix`，内部实现 `tablist`/`tab` 语义、`ArrowLeft/ArrowRight/Home/End` 键盘切换与 `tabIndex` 管理。理由：性格与共同记忆两处需要完全相同的交互，复制两份键盘逻辑容易产生可访问性差异；组件足够小，不引入额外抽象层。备选方案是直接内联两遍，放弃。

**2. 子页面板保留挂载，用 `hidden` 切换**

两个子页的 `tabpanel` 都渲染，非当前页加 `hidden`。理由：`MemoryPanel` 依赖 `liveQuery` 订阅，条件卸载会在每次切换时重新订阅并闪一下「正在翻找记忆…」；`hidden` 不占布局，滚动定位仍然准确。知识分布与锚点表是纯展示，保留挂载的代价可以忽略。

**3. 性格子页状态提升到 `PetPage`，共同记忆子页状态留在 `PetPage`**

`PersonaPanel` 改为受控：接收 `page` 与 `onPageChange`。理由：从性格卡跳转时（现有 `onOpenPersonality`）需要把子页重置到「类型」，受控状态让跳转逻辑集中在一处，不必给面板加命令式 ref。共同记忆的两页同属页面内容，状态直接放 `PetPage`。

**4. 子页划分与标题层级**

- 性格：「类型」（主/副人格、四轴、状态标签、样本口径）、「知识分布」（8 个知识库张数与占比）、「锚点」（八种类型表与说明）。
- 共同记忆：「记得的事」（`MemoryPanel`）、「一起看过的卡」（最近 5 张与空态）。

各页保留原有 `h2`/`h3` 文案，仅把「知识分布」「八种锚点性格」从同级标题改为子页页签，避免出现两级标题重复。

**5. 次级页签样式**

新增 `.subtabs` 样式：字号比外层 Tab 小一档、间距更紧、激活态用下划线 + 主色文字，不做背景块，避免与主 Tab 争夺视觉层级。窄屏下横向可滚动，不换行。

## Risks / Trade-offs

- [子页隐藏后，锚点表在首屏之外，用户可能找不到] → 页签文案直接使用「锚点」，与性格卡文案呼应。
- [两页都挂载使首屏 DOM 变大] → 只是静态列表，规模在几十个节点量级，可接受。
- [跳转后滚动定位依赖 `.personality-panel`] → 外层容器不变，仅内部结构变化，定位逻辑无需修改。

## Migration Plan

无数据迁移。仅前端结构与样式调整，回滚只需还原组件。

## Open Questions

无。