# Proposal

## Why

皮肤 0 的太空人形象目前只有静态立绘 + 上下浮动，缺少「活着」的感觉。手上有同一角色的绿幕呼吸视频，转成透明动图后可作为待机动画，让浮宠更自然，也不改变现有画风。

## What Changes

- 新增透明背景的待机动画资源 `pets/0-idle.webm`（VP9 + alpha，480×544，24fps，约 4.2 秒循环），由绿幕 MP4 离线处理得到：裁掉开头 1 秒灯光渐暗、抠除绿幕、遮掉右下角水印、按 600:680 取景。
- `PetAvatar` 在「皮肤 0 + idle + 未开启减少动效」时用 `<video muted autoplay loop playsinline>` 播放该动画；其他皮肤、其他状态继续使用静态 webp。
- 开启减少动效或视频不可用时回退静态立绘，不出现空白。
- 不改窗口尺寸、点击区域与其他状态的形象表现。

## Capabilities

### New Capabilities

（无）

### Modified Capabilities

- `kanshan-companion`: 新增「待机呼吸动画」需求，定义播放范围、循环、减少动效与失败回退。

## Impact

- 新增 `src/renderer/public/pets/0-idle.webm`（约 0.6MB），不改现有 8 张 webp。
- `src/renderer/src/pet/PetAvatar.tsx`：按皮肤与状态决定渲染视频还是静态图，并监听 `html.reduce-motion`。
- 不新增依赖、不改 IPC、不涉及主进程与数据库。