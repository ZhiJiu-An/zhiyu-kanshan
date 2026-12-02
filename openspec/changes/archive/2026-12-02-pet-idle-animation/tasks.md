# Tasks

## 1. 素材

- [x] 1.1 由 `01_待机呼吸.mp4` 生成 `src/renderer/public/pets/0-idle.webm`：裁掉开头 1 秒、抹水印、抠绿幕、补面罩玻璃、裁成 600:680、编码 VP9 alpha，验证：抽帧合成后背景透明、无绿边、无水印，文件小于 1MB

## 2. 渲染

- [x] 2.1 `PetAvatar.tsx` 在「皮肤 0 + idle + 未减少动效」时把 `<video muted autoPlay loop playsInline>` 叠在静态图之上，其余情况只显示 `<img>`，视频加载失败自动回到静态图，验证：`npm run typecheck` 通过
- [x] 2.2 `PetAvatar.tsx` 监听 `html.reduce-motion` 切换视频与静态图，验证：开启减少动效后待机为静态立绘

## 3. 集成检查

- [x] 3.1 运行 `npm run typecheck && npm run lint && npm test`，验证：均通过
- [x] 3.2 手动走查：皮肤 0 待机循环播放且无绿边；切到其他皮肤为静态图；说话/思考/进食时不出动画；开启减少动效回退静态，验证：逐条观察通过

## Workflow follow-up

- 用户确认走查通过后归档本变更，并把 delta 同步进 `kanshan-companion` 主规格。