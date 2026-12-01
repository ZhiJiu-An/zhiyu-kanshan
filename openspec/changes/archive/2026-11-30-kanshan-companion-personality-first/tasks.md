# Tasks

## 1. 性格卡组件与 mock

- [x] 1.1 新建 `src/renderer/src/next/PersonalityHighlight.tsx`，接收 `main`、`recent`、`demo`、`onOpen`，用 `PersonaBlock` 形状渲染主性格类型、副性格类型与样本量，文件内定义 `[MOCK]` 主/副性格常量。验证：`npx tsc --noEmit -p tsconfig.web.json` 通过
- [x] 1.2 组件内实现空态与兜底：`main` 为空显示「观察中 · 满 8 张生成」；`recent.fallback` 为真时显示主性格类型并标注「沿用」；使用 mock 时显示「演示」小标签

## 2. 伙伴页布局接入

- [x] 2.1 在 `Workspace.tsx` 把 `<PersonalityHighlight>` 放进 `.pet-metrics` 网格首位，数据取 `persona?.main` / `persona?.recent`，缺失时回落到 mock。验证：性格卡与饱食度、待用能量、知识卡同排且同尺寸
- [x] 2.2 实现 `onOpen`：`setPetTab('性格')` 后在下一帧对 `#pet-panel-性格` 调 `scrollIntoView`，开启减少动效时用 `behavior: 'auto'`。验证：点击性格卡切到「性格」Tab 且详情面板进入视口
- [x] 2.3 整张性格卡用 `<button>` 承载，补充可访问名称与焦点样式。验证：仅用 Tab + Enter 能完成同样的跳转

## 3. 样式

- [x] 3.1 在 `src/renderer/src/next/styles/style.css` 把 `.pet-metrics` 改为四列，新增 `.personality-highlight` 样式使四张卡宽高一致，含悬停与聚焦态。验证：dev 截图中四卡同排、文字不溢出

## 4. 验证

- [x] 4.1 运行 `npx tsc --noEmit -p tsconfig.web.json` 与 `npm run build`，确认无类型错误、构建成功
- [x] 4.2 在 dev 环境截图确认：性格卡与三项指标同排同尺寸，点击性格卡进入「性格」Tab 并滚动到人格详情

## 5. 用锚点类型替换表达偏好

- [x] 5.1 删除 `PersonaPanel` 的「表达偏好」下拉、示例句与 `personality` / `onPersonality` 入参，同时移除 `Store.personality` 字段；首页伙伴卡改用 `persona.main.type`。验证：`npx tsc --noEmit -p tsconfig.web.json` 通过
- [x] 5.2 从 `lib/personaCopy.ts` 导出 `ANCHOR_TYPES`，在性格详情底部渲染 8 个锚点类型（类型字母、对应知识库、一句代表文案），主人格命中时标「当前」。验证：截图中 8 项完整展示，混合类型不出现错误标记
- [x] 5.3 补充 `.anchor-types` 样式并运行 `npm run build`。验证：构建成功，两列网格在详情面板宽度内不溢出

## Workflow follow-up

- 本轮已按纯前端 mock 完成界面调整，等待用户看过样式后再决定是否继续。
- 后续接入真实数据时，删除 `PersonalityHighlight` 内的 mock 兜底分支，并去掉「演示」标签。
