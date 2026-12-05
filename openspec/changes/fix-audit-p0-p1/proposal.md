# Proposal

## Why

项目功能已基本完成，但整体审查发现 20 项会直接影响数据正确性、安全边界或日常使用的问题：外部链接可替换应用窗口、直答子进程异常会让主进程失稳、知识卡保存/迁移/删除存在数据不一致、问答与聊天存在请求竞态。现在集中修复，避免带着已知缺陷收尾。

## What Changes

- **应用外壳安全与健壮性**：主窗与桌宠窗统一拦截页面内导航和外开窗口；直答子进程补齐 `error`/超时处理与窗口存活判断；环境变量覆盖不再写回 `config.json`；localStorage 只保存偏好；修复 Dock 激活与托盘图标。
- **发现页请求隔离**：热榜、搜索、直答统一"最新请求生效"，旧请求的返回或失败不得覆盖新结果；保存知识卡失败后允许重试。
- **知识数据一致性**：知识卡保存不再"半成功"或产生重复卡；旧数据迁移保留已读状态；收藏归类失败不再永久缓存为收件箱；知识卡编辑在关闭弹窗时落库；删除卡片同步清理收藏文章引用；导入备份后立即刷新列表；卡片日期按本地时区。
- **聊天与桌宠**：生成中禁止重复发送，切换会话不串消息、不丢回答；主窗数据变更同步通知桌宠窗口。
- **页面内搜索边界**：在「我的知识」搜索框回车只过滤当前页，不再跳转发现页。
- **演示环境对齐**：mock 的热榜/搜索补齐离线回落，归类签名与桌面端一致。

**BREAKING**：无。数据格式与外部接口保持不变；仅修正错误行为。

## Capabilities

### New Capabilities

- `app-runtime-safety`: 应用外壳的运行边界：窗口导航隔离、直答子进程失败处理、配置落盘规则、本地存储职责、Dock/托盘入口可用性。

### Modified Capabilities

- `discover-qa`: 增加"并发请求以最新为准"与"保存知识卡失败可重试"的行为约束。
- `my-knowledge`: 增加迁移保留已读、归类失败可重试、编辑关闭即保存、删除清理引用、导入后即时刷新、本地日期等约束。
- `pet-chat`: 增加发送防重与切换会话时的生成隔离。
- `pet-inline-chat`: 增加主窗数据变更向桌宠窗口广播的一致性要求。

## Impact

- 主进程：`src/main/windows.ts`、`src/main/zhihu-cli.ts`、`src/main/ipc.ts`、`src/main/config.ts`、`src/main/index.ts`、`src/main/tray.ts`
- 渲染层：`src/renderer/src/app/Workspace.tsx`、`DiscoverPage.tsx`、`SettingsPage.tsx`、`discover/useAsk.ts`、`discover/useDiscoverFeed.ts`、`components/CardModal.tsx`、`stores/app.ts`、`stores/chat.ts`、`lib/favorites.ts`、`lib/migrate.ts`、`app/bridge.ts`
- 演示与测试：`src/renderer/src/mock/api.ts`、相关单测与 `npm run check`
- 文档：`docs/看山·知隅_代码审查与修复清单_v1.0.md`
