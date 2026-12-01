# 提案：看山伙伴双端对齐

## Why

「看山伙伴」目前有两套互相矛盾的实现：应用内页面读 localStorage 里的假数据（xp / food / energy / memories），桌面浮宠读 IndexedDB 里的真实成长；页面展示 webp 皮肤，浮宠展示 SVG 线稿；设置页的专注、静音、提醒频率、减少动效只写偏好，没有任何消费方。用户在同一只伙伴身上看到两套等级、两套形象、两次喂食入口，而改了设置却看不到任何变化。

## 变更内容

- 统一成长数据：饱食度、待用能量、累计收卡数、等级、共同记忆全部派生自 `petEnergy` 与知识卡，应用内页面不再读取 `kanshan-v1` 中的 xp / food / energy / memories。
- 统一形象：新增共享头像组件，页面与桌面浮宠都用 `public/pets/0..7.webp`，思考点 / Zzz / 小鱼 / 火花以覆盖层表达状态；皮肤选择存入主进程配置，衣橱「应用装扮」真正作用于桌面。
- 重排伙伴页：页头与发现页一致；左侧形象卡（应用装扮 / 取消试穿 / 摸摸头 / 真实喂食），右侧衣橱、性格、共同记忆三个 Tab；指标改为饱食度 / 待用能量 / 知识卡数。
- 共同记忆展示最近 5 张知识卡的标题、时间和所属库，真实空态不再回落到硬编码文案。
- 浮宠视觉与主应用对齐：主按钮使用主色、字号 12px、字体 Noto Sans SC；`msg` 使用小窗避免窗口尺寸跳变；移除未使用的 `done` 阶段；侧栏「收起 / 唤出看山」查询真实窗口可见性。
- 设置接线：专注模式暂停主动冒泡；静音与浮宠右键静音统一为同一状态；提醒频率决定冒泡间隔；减少动效同时作用于浮宠窗口。
- 可访问性：Tab 补 `role=tablist` / `aria-selected`，皮肤卡补 `aria-pressed`，气泡补 `aria-live`，形象可键盘触发。

## 能力

### 新增能力

- `kanshan-companion`：看山伙伴的双端一致行为——成长数据派生、形象与皮肤共享、共同记忆、桌宠主动行为与设置接线、窗口显隐。

### 修改的能力

无。人格计算与人格文案的现有需求不变，本变更只调整伙伴页与浮宠的表达方式。

## 影响

- 应用内页面：`src/renderer/src/next/Workspace.tsx`、`src/renderer/src/next/styles/style.css`
- 桌面浮宠：`src/renderer/src/pet/PetApp.tsx`，`src/renderer/src/pet/Kanshan.tsx` 的引用退场
- 设置：`src/renderer/src/next/SettingsPage.tsx`
- 新增：`src/renderer/src/lib/petSnapshot.ts`、共享 `PetAvatar` 组件
- 主进程：`src/main/ipc.ts` 与 preload 增加皮肤读写、浮宠窗口可见性查询
- 数据：复用 `petEnergy` 与知识卡，不新增数据表，不做迁移
