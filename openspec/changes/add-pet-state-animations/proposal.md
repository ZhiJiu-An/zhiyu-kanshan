# Proposal

## Why

桌面浮宠目前只有待机是动态的：思考、进食、睡眠、升级等状态仍是「静态立绘 + 叠加图标」，玩家一眼看不出它在做什么。配套的 6 段透明状态视频已经做好，继续用叠加图标表达只会浪费素材，也让「长时间不理它会打哈欠、会睡着」这类陪伴感出不来。

## What Changes

- 皮肤 0（宇航员）的浮宠按状态切换透明 WebM，替代静态立绘 + 叠加图标：
  - `idle` → 待机
  - `thinking` → 思考点头（2 秒循环）
  - `eating` → 咀嚼
  - `sleeping` → 睡眠（循环）
  - 新增 `wave` → 挥手（播一次）
  - 新增 `yawn` → 打哈欠（播一次）
- 触发规则：
  - 点击形象（`idle` / 问候态）播一次挥手，结束回待机；不再复用 `growing`，避免截断视频并污染升级庆祝
  - 浮宠内搜索与「发现」开始的进行中都进入 `thinking`
  - 30 分钟无操作 → 打哈欠一次 → 回待机
  - 60 分钟无操作 → 睡眠循环
  - 右键「安静 30 分钟」静音 → 立即进入睡眠；静音到期 → 自动回待机
  - 任意点击叫醒，并重置 30 / 60 分钟计时
- 素材转码到 360–480px 宽、总量控制在 5MB 内，文件名改为 ASCII（如 `0-wave.webm`）。
- **BREAKING（规格层面）**：修订 `kanshan-companion` 的两条既有要求——「形象双端一致」与「待机呼吸动画」——把「只有 idle 播视频、其他状态必须静态 + 叠加层」改成「浮宠按状态播视频，伙伴页仍用静态立绘」。

## Capabilities

### New Capabilities

无。这是浮宠既有表现的增强，不引入新的能力边界。

### Modified Capabilities

- `kanshan-companion`：「形象双端一致」放宽为允许浮宠按状态切换视频；「待机呼吸动画」扩展为「状态动画」，定义 6 个状态的素材、触发优先级与降级回退。

## Impact

- `src/shared/contracts.ts`：`PetState` 增加 `wave`、`yawn` 两个瞬态状态
- `src/renderer/src/pet/PetAvatar.tsx`：从单视频改为按状态选源；切换 src 时重置透明通道探测与失败标记；调整方形视频的容器比例
- `src/renderer/src/pet/PetApp.tsx`：`openDiscover` 补 `thinking`；点击形象改播 `wave`；30 分钟 / 60 分钟双档计时；静音进入睡眠与到期唤醒
- `public/pets/`：新增或替换 6 个转码后的 webm
- 主窗口伙伴页 `PetPage` 保持 `animated={false}` 的静态立绘，不受影响
