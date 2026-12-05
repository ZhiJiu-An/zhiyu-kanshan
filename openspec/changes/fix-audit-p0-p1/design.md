# Design

## Context

见 `proposal.md` 与 `docs/看山·知隅_代码审查与修复清单_v1.0.md`。当前架构：Electron 主进程负责窗口、配置、知乎 CLI 与 LLM 调用；渲染层用 zustand 管状态、Dexie 管知识数据、localStorage 只应放偏好；同一套渲染代码通过 mock API 在浏览器预览中运行。修复必须保持现有数据格式与交互不变，且不能引入新的运行时依赖。

## Goals / Non-Goals

**Goals:**

- 用最小改动封住窗口导航与子进程失败两条安全/稳定性缺口。
- 让所有"保存/迁移/删除/导入"路径要么完整成功，要么可重试，不产生静默的数据偏差。
- 让发现页与聊天页的异步结果都与"最新一次用户操作"对齐。
- 主窗与桌宠窗的数据视图保持一致。

**Non-Goals:**

- 不重构页面结构，不引入 Redux/React Query 等新状态方案。
- 不处理 P2 中的渲染性能、重复代码、可访问性与测试补全。
- 不改动知识卡、收藏、会话的持久化结构；不迁移数据库版本。
- 不改变顶栏搜索"跳转到发现页搜索"的产品定位。

## Decisions

### 1. 窗口导航统一走一个硬化函数

在 `src/main/windows.ts` 增加 `hardenWindow(win)`，对主窗和桌宠窗同时注册：

- `will-navigate`：仅允许应用自身入口 URL（开发态 dev server 地址、生产态 `file://` 下的 index），其余 `preventDefault()` 并交给 `openExternalSafe`。
- `setWindowOpenHandler`：一律 `{ action: 'deny' }`，https 链接转外部浏览器。

同时在 `PetChatPanel` 的 Markdown 渲染处补 `a` 组件覆盖（与 `ChatMessageItem` 一致），形成"渲染层不产生站内链接跳转 + 主进程兜底"的双层防护。备选方案是只加 CSP，但 CSP 无法覆盖 `will-navigate` 到外部站点的情况。

### 2. 直答流复用统一子进程生命周期

`zhihu-cli.ts` 把 `answerStream` 的 spawn 逻辑对齐 `run()`：监听 `error`、设置超时（默认 120s，超时 kill 并回传失败）、退出码非 0 时回传失败；错误只上报一次，避免 error + close 双触发。`ipc.ts` 所有 `webContents.send` 前统一判断 `sender.isDestroyed()`。

### 3. 配置区分 raw 与 effective

`config.ts` 内部保留两份视图：

- `readStoredConfig()`：只读磁盘，不含环境变量。
- `loadConfig()`：`readStoredConfig() + applyEnv()`，供运行时使用。

`saveConfig()` 以 `readStoredConfig()` 为基底合并补丁后落盘，环境变量覆盖不再写回。密钥仍走现有 secrets 流程，仅调整写盘基底。备选方案是保存后立即删除 env 键，但会造成并发保存时误删用户值，不采用。

### 4. 本地存储只写偏好

`Workspace` 的 `STORAGE` 持久化改用 `JSON.stringify(s, replacer)`，排除 `cards`（及其他可从 IndexedDB 派生的大字段）；读取与迁移逻辑仍兼容旧结构。知识卡仍由 `stores/app.ts` 从 Dexie 派生，`Store.cards` 仅作为内存缓存。

### 5. 异步请求用单调递增 requestId

- `useDiscoverFeed`：`loadHot` 与 `searchZhihu` 各自维护递增 id，写状态前比对；搜索去掉"进行中直接 return"，改为允许并发并以最后一次为准，必要时给出"正在搜索"的可见反馈。
- `useAsk`：已有 `reqRef`，error 分支补 `requestId !== reqRef.current` 判断。
- `chat.ts`：`sendMessage` 入口同步置 `sending`，`generate` 结束或失败后复位；生成开始时记录 `conversationId`，消息写库始终带该 id，写 UI 状态前比对 `currentId`。

备选方案是 AbortController，但 CLI 与 mock 的流式接口没有统一的取消信号，requestId 更小侵入。

### 6. 保存知识卡：先落库，再更新内存

`addCard` 改为：

1. `db.cards.put(card)`
2. 无条件 `set({ cards: [...cards, card] })`
3. 能量/配置等副作用放独立 `try/catch`，失败只记日志

这样调用方拿到成功结果，不会重复创建；`buildCard` 的 id 仍保持唯一。重复检测继续用内存 `cards`，但 `addCard` 返回后调用方立即看到新卡，避免同一次会话内重复点击。

### 7. 收藏归类失败与成功可区分

`category.ts` 的 `classifyCategory` 出错时返回 `null`（不再伪造 `inbox`），调用方负责展示兜底分类；`favorites.ts` 只在返回非空时写缓存。现有 `favorites.test.ts` 中"失败永久缓存 inbox"的断言改为"失败不写缓存、下次重试"。

### 8. 知识卡编辑用卸载兜底保存

`CardModal` 内部维护 `note/answer` 草稿，`useEffect` 的 cleanup 在组件卸载时对比初始值，有变化则调用现有 `onSaveNote/onSaveAnswer`。同时保留 `onBlur` 即时保存。这样 Esc、遮罩、关闭按钮三种路径都能落库。

### 9. 删除卡片、导入备份的联动

- `deleteCard` 在同一 Dexie 事务中删除卡片并清空 `readingItems.cardId === id` 的引用，再更新两张内存表。
- `SettingsPage` 导入成功后无条件调用 `reloadAll()`；偏好是否存在只决定是否同步 `Store`。
- `bridge.ts` 的日期改用本地 `dayKey`（复用 `lib/activity` 的实现），不再用 `toISOString()`。

### 10. 主进程广播与桌面入口

- `storeDirty` 改为遍历 `BrowserWindow.getAllWindows()` 广播，主窗与桌宠窗都能刷新。
- `app.on('activate')` 直接 `focusMain()`：存在主窗就 show/focus，不存在才创建。
- 托盘图标从 `resources/icon.png` 加载；加载失败时保留 `createEmpty()` 但不阻塞启动。
- mock API：`hot/search/quota` 补与 favorites 一致的 `try/catch` 离线回落；`classify` 接收 `(title, text)` 并按两段文本匹配。

### 11. 知识库搜索回车不做改动

复核后，「我的知识」页内搜索框只做即时过滤，没有提交行为；按回车跳页的是顶栏全局搜索，属于既有产品定位（用于搜索知乎内容）。本变更不修改这一行为，任务中标记为"复核结论"，避免误改。

## Risks / Trade-offs

- [窗口导航白名单写错会挡住应用自身刷新] → 白名单同时覆盖 dev server 与 `file://` 两种入口，并在开发态手工验证刷新。
- [chat 状态改造可能影响现有 32 个单测] → 先补/改测试再改实现，保持 store 对外方法签名不变。
- [localStorage 排除 cards 后，旧版本读取路径变化] → 读取仍兼容旧结构，迁移函数保持不变；仅写路径裁剪。
- [requestId 并发允许搜索并发，可能增加一次请求] → 以最后一次为准，用户可见结果正确；额度消耗可接受。
- [归类失败不再缓存会重复请求] → 仅在失败时重试，成功仍缓存，长期请求量可控。

## Migration Plan

1. 代码分批提交：主进程安全/配置 → 数据一致性 → 异步竞态 → UI 细节。
2. 每批完成后运行 `npm run check`；最后统一跑浏览器回归（发现、知识库、聊天、桌宠、设置）。
3. 无数据库结构变更，回滚只需回退代码；localStorage 旧数据可直接被新版本读取。
