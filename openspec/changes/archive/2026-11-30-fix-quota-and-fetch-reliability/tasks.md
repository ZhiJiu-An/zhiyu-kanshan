# Tasks

## 1. 共享缓存工具

- [x] 1.1 新建 `src/shared/ttlCache.ts`，实现 `createTtlCache<T>(ttlMs)` 的 TTL 缓存与同 key 并发合并，返回 `{ value, at, cached }`；验证：新增 `src/shared/ttlCache.test.ts`，覆盖并发只调用 loader 一次、TTL 过期后重新加载、loader 抛错不写缓存三个用例并通过 `npx vitest run src/shared/ttlCache.test.ts`
- [x] 1.2 将 `vitest.config.mts` 的 `include` 扩展为 `src/**/*.test.ts`，确保主进程/shared 测试可被发现；验证：`npm test` 能执行并通过新增用例且原有 45 项仍通过

## 2. 主进程热榜缓存

- [x] 2.1 在 `src/main/ipc.ts` 用 `createTtlCache(30 分钟)` 包装 `ipc.hot` 的上游调用，并让响应携带 `fetchedAt`（缓存命中时为首次拉取时间）；验证：`npm run typecheck` 通过，且连续调用两次 IPC 热榜只触发一次 `zhihu-cli hot`
- [x] 2.2 在 `src/shared/contracts.ts`、`src/preload/index.ts`、`src/renderer/src/mock/api.ts` 补齐热榜响应的 `fetchedAt` 类型与 mock 值；验证：`npm run typecheck` 通过，浏览器预览热榜仍正常渲染

## 3. 开发预览缓存

- [x] 3.1 在 `vite.config.ui.ts` 的 `/__api/hot`、`/__api/search` 用 `createTtlCache` 缓存成功响应（热榜 30 分钟、搜索 5 分钟）；验证：启动 `npm run dev:ui` 后连续请求两次 `/__api/hot`，`zhihu-cli quota` 的热榜剩余额度只减少一次

## 4. 渲染层刷新与更新时间

- [x] 4.1 `useDiscoverFeed` 接收并保存响应里的 `fetchedAt`，`loadHot` 结束后调用 `quotaRef.current?.()`；验证：发现页热榜加载后剩余额度自动更新，无需重新进入页面
- [x] 4.2 `DiscoverPage` 在热榜标题旁展示「更新于 HH:mm」，缓存有效期内点击刷新只重渲染并保留该时间；验证：`npm run typecheck` 通过，30 分钟内连续刷新页面额度不下降且时间文案不跳变
- [x] 4.3 `useAsk` 在直答结束的 `finally` 中调用 `useApp.getState().loadQuota()`；验证：发起一次直答（成功或失败）后直答剩余额度立即变化

## 5. 直答失败可见

- [x] 5.1 修改 `src/main/zhihu-cli.ts` 的 `answerStream`：子进程 `code !== 0` 且 stderr 为空时抛出 `zhihu-cli 退出码 N` 错误，不再静默结束；验证：临时把 CLI 指向一个 `exit 1` 的脚本发起直答，回答面板显示失败原因与重试入口，恢复脚本后重试成功

## 6. 集成验证

- [x] 6.1 运行 `npm run typecheck` 与 `npm test`，确认类型检查与全部单测通过
- [x] 6.2 在 `npm run dev:ui` 下连续刷新发现页与设置页至少 3 次，对比 `zhihu-cli quota` 前后热榜剩余额度不减少，并截图确认「更新于」展示正常、1440/1024/760 无布局溢出
- [x] 6.3 在 Electron 中同时启动主窗口与桌宠且热榜缓存过期，确认只产生一次 `hot` 请求（额度只减 1），直答一次后额度显示立即刷新

## Workflow follow-up

- 评审通过后归档本变更，并运行 `openspec verify` 确认实现与规格一致。
