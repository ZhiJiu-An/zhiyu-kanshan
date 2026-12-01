# Proposal

## Why

知乎热榜每天只有 100 次额度，目前本机已消耗 90 次（剩余 10），用户会感觉「100 次莫名其妙就没了」。排查发现三个放大消耗与误导体验的问题：开发预览每刷新一次页面就真实请求一次 CLI；主窗口与桌宠窗口冷启动时可能并发请求同一接口；「刷新热榜」在 30 分钟缓存内实际不会刷新，也没有任何提示。同时，热榜与直答消耗额度后界面不会刷新剩余额度，用户只能靠重启页面才看到真实数字；直答子进程非零退出但无错误输出时还会被当作成功。

## What Changes

- 热榜请求增加主进程 TTL 缓存与并发去重（single-flight），主窗口、桌宠等多窗口共享，30 分钟内最多触发一次上游请求。
- 开发预览（`npm run dev:ui`）的 vite 中间件对热榜/搜索响应增加 30 分钟进程内缓存，页面热更新与重复刷新不再反复消耗真实额度。
- 「刷新热榜」在缓存有效期内复用缓存并展示数据更新时间，不再静默无效；缓存过期后才请求上游。
- 热榜、搜索、直答任一成功或失败后刷新剩余额度显示，无需离开或重进页面。
- 直答流式进程非零退出且 stderr 为空时抛出明确错误，界面展示失败并允许重试，不得静默标记完成。
- 抽出可复用的 TTL + 单飞缓存工具，并补充并发去重、TTL 过期、额度刷新回调的单元测试。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `discover-qa`: 新增热榜缓存与刷新语义、额度显示实时性、直答失败可重试的行为要求。

## Impact

- 主进程：`src/main/ipc.ts`、`src/main/zhihu-cli.ts`、`src/shared/contracts.ts`、`src/preload/index.ts`、`src/preload/index.d.ts`
- 渲染层：`src/renderer/src/next/discover/useDiscoverFeed.ts`、`useAsk.ts`、`DiscoverPage.tsx`、`src/renderer/src/db/index.ts`
- 开发工具：`vite.config.ui.ts`
- 测试：新增缓存工具单测，扩展现有测试文件
- 不改变配置格式、额度规则或任何用户已有数据；不新增依赖
