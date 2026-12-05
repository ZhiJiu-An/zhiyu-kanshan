# Design

## Context

见 `proposal.md`。当前实现的两个约束决定了改法：

- `PetAvatar` 只有一个视频槽，`alpha` / `videoFailed` 是组件级状态且不随 `src` 重置；待机以外全部走静态立绘 + `OVERLAY` 图标。
- `PetApp` 用单个 `setTimeout` 实现「8 分钟无操作 → sleeping」，任意 `mousedown` 重置；右键静音只写 `mutedUntil`，不驱动动画。
- `PetState` 是主进程与浮宠之间的共享状态，`growing` 同时被升级庆祝、待办完成与点击形象使用。

## Goals / Non-Goals

**Goals:**

- 皮肤 0 的浮宠按 6 个状态播放对应视频，行为可预期、可回退。
- 30 / 60 分钟两档无操作与静音触发互不打架，系统休眠或后台节流后仍准确。
- 素材体积、命名与加载方式不影响安装包与首屏。

**Non-Goals:**

- 不改主窗口伙伴页的形象（继续静态立绘）。
- 不为其他皮肤准备状态视频。
- 不改变气泡布局、窗口尺寸档位与拖拽定位逻辑。

## Decisions

### 1. 新增 `wave` / `yawn` 两个瞬态状态

`PetState` 增加 `'wave' | 'yawn'`。不复用 `growing`：它被升级庆祝与待办完成占用，且回 idle 是写死的 1.2 秒，会截断 3.17 秒的挥手视频。

替代方案：只在 `PetAvatar` 内部维护 wave 状态。否决，因为状态由主进程 IPC 推送，组件外也需要知道当前表现。

### 2. `PetAvatar` 改为「状态 → 视频源」表

```
idle     -> 0-idle.webm   (loop)
thinking -> 0-think.webm  (loop)
eating   -> 0-eat.webm    (loop)
sleeping -> 0-sleep.webm  (loop)
wave     -> 0-wave.webm   (once)
yawn     -> 0-yawn.webm   (once)
```

仅 `skin === 0 && animated && !reduced` 时播视频；`sharing` / `waiting` / `growing` 继续用待机视频 + 原有叠加图标。

切换 `src` 时必须重置 `alpha` 与 `videoFailed`：给 `<video>` 加 `key={src}` 或把探测状态按 `src` 存储，避免一个视频探测失败后把所有状态都判成「不支持透明通道」。探测沿用首帧左上角 alpha 的做法，单个源失败只影响该状态。

一次性动画以 `onEnded` 回 idle，并配一个 1.2 倍时长的兜底定时器，防止个别平台透明 webm 不触发 `ended`。

### 3. 无操作计时用轮询而非长 `setTimeout`

改用 30 秒间隔的 `setInterval` 比较 `Date.now() - lastActiveAt`：

- 系统休眠 / 后台节流不会让 60 分钟被无声拉长或提前触发；
- 任意 `mousedown` 只更新 `lastActiveAt`，不需要清理多个定时器。

阈值判断只在 `stage === 'idle'` 时生效：30 分钟 → `yawn`，60 分钟 → `sleeping`。展示气泡期间达到阈值不切换，回到 idle 后的下一轮轮询再判断。

替代方案：两个 `setTimeout`。否决，休眠唤醒后行为不可靠。

### 4. 静音与叫醒的优先级

- 右键「安静 30 分钟」：立即 `sleeping`，并记录 `mutedUntil`。
- 静音到期：若仍处于 `sleeping` 则回 `idle`，由静音到期定时器驱动，不等下一次点击。
- 点击叫醒优先：用户点击后回 `idle` 并重置 `lastActiveAt`，同一次静音不再把浮宠拉回睡眠（避免「刚点醒又睡」）。
- 睡眠期间出现待办提醒或搜索结果：允许临时展示，结束后若仍静音且未被点击，则回到睡眠。

`wave` / `yawn` 只从 `idle` 发起；`thinking` / `eating` 等显式动作可以打断它们。

### 5. 素材转码与命名

用 ffmpeg 转 VP9 + alpha（`-pix_fmt yuva420p`），宽度 360–480px，去除音轨，总量目标 < 5MB。原片保留在素材目录，只把转码结果放进 `public/pets/`：

```
0-idle.webm  待机
0-think.webm 思考点头
0-eat.webm   咀嚼
0-sleep.webm 太空小狗睡眠
0-wave.webm  挥手
0-yawn.webm  打哈欠
```

原文件名含空格、括号与中文，直接作为 URL 与打包路径容易出问题，统一改 ASCII。`0-idle.webm` 沿用现有路径，避免额外改动。

### 6. 容器与成像

视频是正方形，现有容器是 `600 / 680` 且 `object-fit: contain`，上下会有留白。因为当前待机视频同样如此，视觉基线不变，本轮不调整容器比例，避免牵动窗口尺寸、气泡锚点与拖拽定位。

## Risks / Trade-offs

- **探测状态串源** → 切换 `src` 时重置 `alpha` / `videoFailed`，失败只回退当前状态。
- **`ended` 不触发** → 一次性动画加 1.2 倍时长兜底回 idle。
- **素材体积** → 转码到 360–480px、< 5MB；原片不入包。
- **循环接缝** → 上线前逐个人工确认首尾帧，必要时微调裁剪。
- **方形视频留白** → 接受与现待机一致的留白，后续如需放大再统一调整容器。
- **静音到期与点击叫醒竞争** → 以点击为最高优先级，点击后同一次静音不再触发睡眠。
- **减少动效** → 全部状态回退静态立绘 + 叠加，不出现空白。

## Migration Plan

1. 转码 6 个素材到 `public/pets/`，替换 `0-idle.webm`。
2. 代码改动随版本发布，无数据迁移；旧版本回滚只需还原 `public/pets/` 与两个组件文件。
3. 验证：`npm run check`、逐状态人工回归（点击 / 搜索 / 喂食 / 静音 / 30 与 60 分钟阈值）、`openspec validate add-pet-state-animations`。
