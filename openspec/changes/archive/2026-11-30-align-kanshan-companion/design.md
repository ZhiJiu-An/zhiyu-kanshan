# 技术设计：看山伙伴双端对齐

## 背景

现状与动机见 `proposal.md`。与本设计相关的既有约束：

- 应用内页面在主窗口渲染，数据在主渲染进程；桌面浮宠是独立窗口 `pet.html`，加载 `PetApp`。
- 真实成长数据在 `src/renderer/src/lib/petEnergy.ts`，存于本地键值库；知识卡存于 IndexedDB。
- 页面当前把成长值写进 `localStorage` 的 `kanshan-v1`，浮宠读不到，也不该读。
- 宠物相关配置已由主进程持有（`pet.feed` / `pet.energy`），设置页通过 `window.api.setConfig` 写入；浮宠通过读取配置获得开关。
- 浮宠窗口尺寸由 `src/main/windows.ts` 的两个常量决定，`petResize` 负责在 214×244 与 380×486 之间切换。

## 目标 / 非目标

**目标：**

- 成长、形象、记忆在两端只有一份来源。
- 皮肤选择跨进程一致，衣橱的应用动作真正落到桌面。
- 设置页的四个空转开关全部有消费方。
- 浮宠视觉与主应用同一套设计语言。

**非目标：**

- 不新增数据表，不迁移历史数据。
- 不改人格计算、人格文案与推荐排序。
- 不恢复 SVG 线稿的逐帧细节（眨眼、张嘴、小鱼），改用图片 + 覆盖层。
- 不改动发现页、知识库、收藏详情的既有流程。

## 决策

### 1. 用一个 `PetSnapshot` 收敛所有派生值

新增 `src/renderer/src/lib/petSnapshot.ts`，输入 `petEnergy` 与知识卡，输出：

```
{ satiety, energyLeft, earned, cardCount, level, progress, memories[] }
```

- `level = 1 + floor(earned / 5)`，`progress = earned % 5`。
- `memories` 取最近 5 张卡（标题、收录时间、所属库），空数组即真实空态。
- 页面不再读 `kanshan-v1` 的 `xp / food / energy / memories`，只有 `name / skin / personality / goal / quiet / muted / reduced / reminders` 等偏好继续留在本地。

替代方案是给 `petEnergy` 加更多字段，但那会让存储层承担展示语义，且共同记忆与能量无关，因此选择独立的派生层。

**刷新时机：** 进入伙伴页、`onStoreDirty` 触发、窗口重新可见时重算。全部是已有事件，不新增轮询。

### 2. 皮肤存主进程配置，不存 localStorage

`pet.html` 是独立渲染进程，不能假设与主窗口共享同一份 localStorage；即使当前同源，也不该依赖这个隐含前提。

因此把当前皮肤加入主进程配置（`pet.skin`），与 `pet.feed` / `pet.energy` 同级：

- 伙伴页「应用装扮」→ `setConfig({ pet: { ...pet, skin } })`。
- 浮宠启动与收到配置变更时读取 `pet.skin` 渲染。
- 设置页读取同一字段，不需要新增界面。

替代方案是用 IPC 单独广播皮肤事件，但配置已经是主进程的既有单一出口，复用它比新开通道更简单。

### 3. 共享 `PetAvatar`，`Kanshan` 退场

新增共享组件 `PetAvatar`：

```
props: { skin: number, state: PetState, size?: number, onClick?, interactive? }
渲染: <img src={`./pets/${skin}.webp`}> + 状态覆盖层（思考点 / Zzz / 小鱼 / 火花）
```

- 覆盖层用绝对定位的 SVG 或字符元素，不复刻整只动物。
- 状态动画由根节点 class 驱动，`reduce-motion` 下全部禁用。
- 页面形象卡与浮宠本体都换用它，`Kanshan.tsx` 不再被引用后删除。

替代方案是继续维护 SVG 并给它加换装，但 8 套皮肤已经是位图，SVG 换装需要重画 8 份，成本远高于覆盖层。

### 4. 页面结构按「一形象 + 三 Tab」重排

- 页头复用 `Heading`，与发现页一致。
- 左列：形象卡（皮肤背景、试穿标识、应用/取消、喂食、摸摸头、当前状态）。
- 右列：三个指标卡（饱食度、待用能量、知识卡数）+ Tab（衣橱 / 性格 / 共同记忆）。
- 衣橱：8 张皮肤卡，选中态读 `pet.skin`，试穿读页面本地 `preview`。
- 共同记忆：直接渲染 `snapshot.memories`，空态给「去发现页收一张卡」入口。
- 喂食按钮调用 `feedOnce()`，与浮宠、设置页共用同一规则，不再本地加减口粮。

### 5. 浮宠对齐与窗口稳定

- `msg` 阶段改走紧凑窗口，与 `teaser` 同级，避免 380×486 下只剩一行字。
- 主按钮改用主色变量，正文 12px，字体与主应用统一为 Noto Sans SC（`pet.html` 引入同一字体或回落系统字体栈）。
- 删除未被使用的 `done` 阶段，减少状态机分支。
- 侧栏入口的文案改为查询真实可见性：主进程暴露「浮宠是否可见」，或在 `hidePet/showPet` 后回写状态，避免本地 `petVisible` 与窗口实际状态脱节。

### 6. 设置接线

| 设置项 | 消费方 |
|---|---|
| `quiet` | 浮宠冒泡调度：为真时不发起主动冒泡，点击仍可互动 |
| `muted` | 浮宠声音 + 右键「静音 30 分钟」写同一状态，双向同步 |
| `reminders` | 冒泡间隔：每天一次 ≈ 长间隔，每天三次 ≈ 中等间隔，关闭则不调度 |
| `reduced` | 主窗口与浮宠窗口的根节点都加 `reduce-motion` |

偏好仍保存在本地，但浮宠需要能读到：通过主进程配置或启动时下发的同一份快照传入 `pet.html`，避免浮宠直接读主窗口 localStorage。

### 7. 可访问性

- Tab 容器 `role="tablist"`，按钮 `role="tab"` + `aria-selected`，面板 `role="tabpanel"`。
- 皮肤卡 `aria-pressed`，试穿态只用视觉与 `aria-pressed` 表达。
- 浮宠气泡 `aria-live="polite"`。
- `PetAvatar` 可聚焦，Enter / Space 触发与点击相同的互动。

## 风险 / 权衡

- [浮宠与主窗口偏好不同步] → 偏好统一经主进程配置下发，浮宠不读 localStorage；配置变更后广播一次。
- [图片皮肤丢失 SVG 的微动效] → 用覆盖层保留思考、进食、休息、开心的可辨识状态；接受表情细节减少。
- [共同记忆每次进入都要查库] → 只取最近 5 条，走已有索引；与 `onStoreDirty` 合并刷新，避免额外轮询。
- [删除 `Kanshan.tsx` 影响其他引用] → 先全局确认引用点只有浮宠，再删除；页面改用 `PetAvatar` 后一并替换。
- [窗口尺寸切换造成闪烁] → `msg` 与 `teaser` 共用同一尺寸，切换时不改变窗口大小。

## 迁移计划

1. 先落 `petSnapshot` 与 `PetAvatar`，保持旧界面可用。
2. 切换伙伴页数据与形象，移除 `kanshan-v1` 中成长字段的读取。
3. 接入主进程皮肤配置与浮宠渲染。
4. 接线设置项，最后补可访问性。
5. 回滚策略：每一步都可独立回退；数据未迁移，回退只需还原代码，用户历史知识卡与能量不受影响。
