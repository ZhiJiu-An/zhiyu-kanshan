# Tasks

## 1. 本地文案池

- [x] 1.1 新建 `src/renderer/src/lib/petGreeting.ts`：名句（含出处）、鼓励长句、五个时段的问候三组数据，以及 `timeBucketOf()` 与 `clickLine()`（加权抽取、连续不重复），验证：文件可被 vitest 导入且导出这两个函数
- [x] 1.2 新建 `src/renderer/src/lib/petGreeting.test.ts`：覆盖时段边界、连续 40 次抽取长度不小于 15 且不连续重复、名句带出处，验证：`npx vitest run src/renderer/src/lib/petGreeting.test.ts` 全部通过

## 2. 个性化预取

- [x] 2.1 新建 `src/renderer/src/lib/petGreetingLlm.ts`：复用 `getConfig` / `llmChat` / `onLlmChunk` / `llmCancel`，实现排除演示模式的就绪判断、8 秒超时取消、单请求并发、60 秒最小间隔、30 分钟缓存、长度与天气类禁用词校验，验证：导出 `prefetchGreeting()` 与 `takeGreeting()`，`npm run typecheck` 通过
- [x] 2.2 新建 `src/renderer/src/lib/petGreetingLlm.test.ts`：mock `window.api` 覆盖成功入缓存、超时取消、未配置与演示模式不发请求、提示词不含聊天记录与记忆、取用后再次触发预取，验证：`npx vitest run src/renderer/src/lib/petGreetingLlm.test.ts` 全部通过

## 3. 气泡接入

- [x] 3.1 `PetApp.tsx` 增加 `lineNote` 状态，`msg` 气泡正文改为 `pre-wrap` 并渲染出处（11px 灰色），`reset()` 与 `say()` 清空该状态，验证：`npm run typecheck` 通过，长句与出处不溢出 `compact` 窗口
- [x] 3.2 `PetApp.tsx` 点击逻辑改为：idle 时优先用 `takeGreeting()`，否则立即显示 `clickLine()` 并调用 `prefetchGreeting()`；显示时长按类型取 6.5–7 秒；发现 / 搜索 / 聊天态与其他阶段行为不变，验证：类型检查通过，单测通过，手动点击确认即时出句
- [x] 3.3 `PetApp.tsx` 移除双击打开主窗口，`msg` 阶段再次点击直接换下一句，验证：双击不再唤起主窗口，连续点击每次都有新句子

## 4. 集成检查

- [x] 4.1 运行 `npm run typecheck && npm run lint`，验证：均通过，新增文件无告警
- [x] 4.2 运行 `npm test`，验证：全量用例通过
- [x] 4.3 手动走查：idle 点击出 15 字以上长句且名句带出处；连续点击每次换句且不重复；双击不打开主窗口；悬停暂停收起；深夜只出深夜问候；发现 / 搜索 / 聊天态点击仍收起；详情态不被中断；未配置与演示模式只出本地句；配置模型后第二次点击出现个性化句且无错误提示，验证：逐条观察通过

## Workflow follow-up

- 用户确认走查通过后归档本变更，并把 delta 同步进 `kanshan-companion` 主规格。
- 需要时提交代码与规格变更。
