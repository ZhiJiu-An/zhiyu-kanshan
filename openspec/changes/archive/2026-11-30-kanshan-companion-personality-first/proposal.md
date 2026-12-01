# Proposal

## Why

伙伴页当前把「饱食度 / 待用能量 / 知识卡」三个数字放在最显眼的位置，而这只伙伴最独特的东西——它从用户阅读里长出来的性格——要切到「性格」Tab 才能看到。用户希望一眼先看到「它是谁」，再看到「它吃得怎么样」。本轮先只调界面，用 mock 数据验证布局方向，不接人格计算。

## What Changes

- 伙伴页右列顶部新增「性格卡」，位于饱食度等指标之前，同时展示主性格与副性格（含类型字母、样本量与一句话描述）。
- 主性格 / 副性格均可点击，点击后切换到现有的「性格」Tab 并聚焦到人格详情面板（不新开页面、不新增路由）。
- 性格卡数据本轮使用前端 mock，字段形状与 `lib/persona.ts` 的 `PersonaBlock` 对齐，便于后续替换为真实 `persona.main` / `persona.recent`。
- 饱食度、待用能量、知识卡三个指标卡保留，位置下移到性格卡之后；喂食入口与数值规则不变。
- 不改 `lib/persona.ts` 计算逻辑、不改数据库表结构、不改桌宠气泡。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `kanshan-companion`: 调整伙伴页信息层级，新增「性格前置展示与进入详情」需求，并修改「伙伴页指标与喂食入口」中关于指标区位置的描述。

## Impact

- 前端页面：`src/renderer/src/next/Workspace.tsx`（伙伴页右列布局、性格卡、点击切换 Tab）
- 前端组件：可复用 `src/renderer/src/next/PersonaPanel.tsx` 作为详情目标；可能需要新增一个轻量的性格卡组件
- 样式：`src/renderer/src/next/styles/style.css` 新增性格卡样式
- 数据：新增 mock 常量（主/副性格），不触碰 Dexie、不触碰 `lib/persona.ts`
- 无新增依赖、无后端 / IPC 变更
