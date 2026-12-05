# Tasks

## 1. 应用外壳安全与配置

- [x] 1.1 在 `src/main/windows.ts` 增加 `hardenWindow(win)`，主窗与桌宠窗统一拦截 `will-navigate` 与 `setWindowOpenHandler`；仅放行应用自身入口，外部链接走系统浏览器。验证：开发态刷新窗口仍正常；点击回答内链接不离开应用。
- [x] 1.2 在 `PetChatPanel` 的 Markdown 渲染中覆盖 `a` 组件，链接改走 `window.api.openExternal`，与主聊天页保持一致。验证：桌宠面板点击链接不导航。
- [x] 1.3 重构 `src/main/zhihu-cli.ts` 的 `answerStream`：监听子进程 `error`、增加 120s 超时与 kill、错误只上报一次；`src/main/ipc.ts` 所有流式 `send` 前判断窗口未销毁。验证：CLI 路径不存在时发起直答，主进程不崩溃且界面出现失败提示。
- [x] 1.4 拆分 `src/main/config.ts` 的 raw 与 effective 配置：新增只读磁盘的 `readStoredConfig()`，`loadConfig()` 再做 env 覆盖，`saveConfig()` 以 raw 为基底落盘。验证：设置 `LLM_BASE_URL` 后切换静音，`config.json` 不含该端点。

## 2. 数据一致性

- [x] 2.1 `stores/app.ts` 的 `addCard` 改为先 `db.cards.put`、后无条件更新内存，能量与配置副作用单独 try/catch 忽略失败。验证：模拟能量写入失败时卡片仍出现在列表，且不提示保存失败。
- [x] 2.2 `lib/migrate.ts` 迁移收藏文章时沿用旧条目 id（或建立映射），使旧 `readLinks` 能回填 `readAt`。验证：新增迁移单测，旧已读条目迁移后仍为已读。
- [x] 2.3 `lib/category.ts` 归类失败返回 `null`，`lib/favorites.ts` 仅在成功时写缓存；调整 `favorites.test.ts` 中断言"失败永久缓存 inbox"的用例。验证：配置模型前同步收藏不写缓存，再次同步可更新分类。
- [x] 2.4 `stores/app.ts` 的 `deleteCard` 同步清除 `readingItems.cardId` 引用并更新内存列表。验证：删除卡片后收藏文章不再显示"已生成知识卡"，可重新生成。
- [x] 2.5 `CardModal` 使用内部草稿，卸载时对比初始值并调用 `onSaveNote/onSaveAnswer`，覆盖 Esc、遮罩、关闭按钮三种关闭方式。验证：编辑后按 Esc 再打开，内容保留。
- [x] 2.6 `SettingsPage` 导入备份成功后无条件调用 `reloadAll()`，偏好存在与否只影响偏好同步。验证：导入仅含知识数据的备份后列表立即更新。
- [x] 2.7 `app/bridge.ts` 的卡片日期改用本地 `dayKey`，不再使用 `toISOString().slice(0,10)`。验证：新增/调整单测，固定时间戳在 Asia/Shanghai 下得到本地日期。

## 3. 异步竞态

- [x] 3.1 `discover/useAsk.ts` 的失败分支比对 `requestId`，旧请求失败不再改写新问题状态。验证：新增单测或手工模拟 A 请求失败晚于 B 请求开始，B 状态不受影响。
- [x] 3.2 `discover/useDiscoverFeed.ts` 为热榜与搜索增加递增 requestId，去掉搜索进行中的静默 return，只落最新请求结果。验证：先触发搜索再返回热榜，列表仍为搜索结果；连续两次搜索都能更新。
- [x] 3.3 `stores/chat.ts` 在 `sendMessage` 入口同步设置发送中标记并在结束/失败后复位，覆盖生成前的 await 空窗。验证：快速双击发送只产生一条用户消息与一次请求。
- [x] 3.4 `stores/chat.ts` 生成过程按会话隔离：写库固定使用发起时的会话 id，写 UI 状态前比对当前会话，切回旧会话能读取完成结果。验证：生成中切换 A→B，B 不出现 A 的消息，切回 A 可见回答。

## 4. 界面与桌面入口

- [x] 4.1 `DiscoverPage` 的自由问答保存改为成功后才置 `freeSaved`，失败保持可重试。验证：模拟保存失败后按钮仍可点击并重试。
- [x] 4.2 `Workspace` 持久化 `Store` 时排除 `cards` 等可从 IndexedDB 派生的大字段，读取仍兼容旧结构。验证：大量卡片下修改偏好不出现"本地存储失败"提示。
- [x] 4.3 `src/main/ipc.ts` 的 `storeDirty` 广播到全部窗口，桌宠窗监听后即时刷新会话与成长数据。验证：主窗发送消息后打开桌宠面板可见最新会话。
- [x] 4.4 `src/main/index.ts` 的 `activate` 直接聚焦已存在的主窗，仅在不存在时创建。验证：隐藏主窗后点击 Dock 可恢复。
- [x] 4.5 `src/main/tray.ts` 使用 `resources/icon.png` 作为托盘图标，加载失败时回退空图标且不阻塞启动。验证：托盘出现可见图标。
- [x] 4.6 `src/renderer/src/mock/api.ts` 为热榜/搜索/额度补离线回落 `try/catch`，`classify` 接收 `(title, text)` 并按两段文本匹配。验证：断开 dev 代理后预览仍展示离线数据，归类结果与桌面端一致。
- [x] 4.7 复核「我的知识」页内搜索：确认其无提交行为，回车跳页来自顶栏全局搜索，属于预期定位，本变更不修改；在验收记录中注明结论。
  - 复核结论（2026-12-05）：`KnowledgeLibrary` 的页内搜索仅在本地过滤，无提交/跳页逻辑；回车跳页发生在 `Workspace` 顶栏 `onSubmitSearch`，会切到发现页并带关键词发起搜索，属于全局搜索的预期行为，保持现状。

## 5. 验证与收尾

- [x] 5.1 运行 `npm run check`，类型检查、lint 与全部单测通过（含本变更新增/调整用例）。
- [x] 5.2 浏览器回归：发现页热榜/搜索/直答/保存知识卡，确认无竞态与重复卡、失败可重试。
  - 结果（2026-12-05，http://localhost:5174）：热榜真实接口渲染 30 条分页、搜索返回 10 条结果、直答流式生成完整、保存知识卡后按钮置灰且侧栏计数 5→6（未重复入库），无白屏与控制台错误。
- [x] 5.3 浏览器回归：知识库编辑/删除/导入、聊天连发与切换会话、桌宠面板刷新、设置页配置持久化。
  - 结果：知识卡编辑直答/一句话、删除（修复 v7 `cardId` 索引后 6→5 且无报错）通过；聊天快速双击只产生一条用户消息与一次请求，切走再切回回答完整；桌宠右键→闲聊可打开面板并输入；说话风格保存后刷新仍生效。导入因浏览器自动化无法驱动系统文件选择器而未能在页面上闭环，`parseBackup`/`applyBackup` 合并/替换/回滚由 41 个单测覆盖。
- [x] 5.4 运行 `openspec validate fix-audit-p0-p1 --strict`，确认变更文档有效。
  - 结果：`Change 'fix-audit-p0-p1' is valid`。

## Workflow follow-up

- 归档前确认所有 P2 项仍在 `docs/看山·知隅_代码审查与修复清单_v1.0.md` 中登记，未被误删。
