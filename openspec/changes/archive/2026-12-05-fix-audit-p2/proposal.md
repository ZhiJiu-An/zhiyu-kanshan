# Proposal

## Why

P0/P1 已修复 20 项直接影响正确性与安全的问题。审查清单中剩余的 P2 优化项仍会带来可感知的体验损耗：聊天流式输出时整段列表重复渲染、知识库每次渲染重建列表、收藏归类写放大、空正文生成空要点、下载偶发被取消，以及详情抽屉与待办的键盘可访问性缺口。这些单项不致命，但集中处理成本低、收益明确。

## What Changes

- **渲染性能**：聊天消息按消息粒度 memo，流式 chunk 不再重渲染历史消息；`KnowledgeLibrary` 的派生列表改用 `useMemo`；发现页 `openItem` 只依赖稳定的 `reset` 方法。
- **公共日期实现**：`persona.ts`、`todo.ts` 的 `dayKey`/`todayKey` 统一复用 `lib/activity.ts` 的本地日键实现，保留对外导出名。
- **收藏归类批量落库**：`classifyFavorites` 在内存中累积归类结果，全部结束后一次写入 kv，进度回调仍逐条触发。
- **空正文知识卡**：正文为空时不再生成 `['']` 空要点，要点数组为空。
- **下载可靠性**：`downloadJson` 延迟释放 `objectURL`，避免部分环境下点击后立即 revoke 导致下载被取消。
- **可访问性**：详情抽屉增加焦点陷阱与关闭后焦点归还；`CardGrid` 图标按钮补 `aria-label`；待办弹窗支持 Esc 关闭（编辑标题时 Esc 只退出编辑）。
- **测试补全**：为 `category`、`card`、`petEnergy` 补单测；`migrate` 已有单测，补充确认；`favorites` 增加批量落库断言。

**BREAKING**：无。仅内部实现与交互细节调整，数据格式不变。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `interface-layout`: 增加聊天与知识库列表的渲染性能约束、详情抽屉焦点陷阱与图标按钮可访问名。
- `my-knowledge`: 增加收藏归类批量落库、空正文知识卡不产生空要点、下载不被取消的约束。
- `kanshan-companion`: 待办管理弹窗支持 Esc 关闭。
- `persona-voice` / 日历相关：日期键复用同一本地实现（实现约束，不改变对外行为）。

## Impact

- 渲染层：`app/chat/ChatMessageItem.tsx`、`app/pages/ChatPage.tsx`、`app/KnowledgeLibrary.tsx`、`app/DiscoverPage.tsx`、`app/discover/DetailDrawer.tsx`、`app/discover/CardGrid.tsx`、`app/components/TodoManagerModal.tsx`
- 纯逻辑层：`lib/activity.ts`、`lib/persona.ts`、`lib/todo.ts`、`lib/favorites.ts`、`lib/card.ts`、`lib/backup.ts`
- 测试：新增 `lib/category.test.ts`、`lib/card.test.ts`、`lib/petEnergy.test.ts`，调整 `lib/favorites.test.ts`
- 文档：`docs/看山·知隅_代码审查与修复清单_v1.0.md`（P2 项标记完成）
