# Tasks

## 1. 渲染性能

- [x] 1.1 `app/chat/ChatMessageItem.tsx` 用 `React.memo` 包裹消息组件，`Rich` 拆为独立 memo 组件；`app/pages/ChatPage.tsx` 的 `retry/acceptMemory/dismissMemory` 改为 `useCallback`。验证：长对话流式输出时历史消息不随 chunk 重新解析。
- [x] 1.2 `app/KnowledgeLibrary.tsx` 的 `visibleItems/uiCards/visibleCards/pending` 改用 `useMemo`。验证：打开/关闭详情抽屉不重建列表。
- [x] 1.3 `app/DiscoverPage.tsx` 的 `openItem` 依赖改为稳定的 `resetAsk` 与 `openUrl`。验证：类型检查通过，抽屉打开行为不变。

## 2. 公共实现与数据写入

- [x] 2.1 `lib/activity.ts` 的 `dayKey` 作为唯一实现；`lib/persona.ts`、`lib/todo.ts` 删除重复实现并复用。验证：`persona.test.ts`、`todo.test.ts`、`activity.test.ts` 全部通过。
- [x] 2.2 `lib/favorites.ts` 的归类结果改为本轮结束后一次写入 kv，`onProgress` 仍逐条回调。验证：`favorites.test.ts` 新增写次数断言并通过。
- [x] 2.3 `lib/card.ts` 在正文无法提炼要点时返回空数组，不再生成 `['']`。验证：新增 `card.test.ts` 覆盖空正文。
- [x] 2.4 `lib/backup.ts` 的 `downloadJson` 延迟释放对象 URL，并兼容需要节点在文档中的浏览器。验证：导出流程与现有 `backup.test.ts` 通过。

## 3. 可访问性

- [x] 3.1 `app/discover/DetailDrawer.tsx` 增加焦点陷阱：打开时聚焦抽屉、Tab 循环、关闭后归还焦点，保留 Esc 关闭。验证：键盘可完整操作抽屉，不跳到背景。
- [x] 3.2 `app/discover/CardGrid.tsx` 的图标按钮补 `aria-label="问问看山"`。验证：可访问名存在。
- [x] 3.3 `app/components/TodoManagerModal.tsx` 支持 Esc 关闭；标题编辑态 Esc 只退出编辑。验证：两种场景符合 `kanshan-companion` 规格。

## 4. 测试补全

- [x] 4.1 新增 `lib/category.test.ts`：成功、低置信度、非法分类、异常返回 null、`baseNameOf` 兜底。
- [x] 4.2 新增 `lib/card.test.ts`：`toPoints` 去 Markdown、空正文要点为空、`buildCard` 结论与来源。
- [x] 4.3 新增 `lib/petEnergy.test.ts`：衰减结算、饱食度上限、能量不足、`energyLeft`。
- [x] 4.4 核实 `lib/migrate.test.ts` 已覆盖 P1 的已读保留与 id 映射，无需新增。

## 5. 验证与收尾

- [x] 5.1 运行 `npm run check`，类型检查、lint 与全部单测通过。
  - 结果（2026-12-05）：类型检查与 biome lint 通过；`351 passed / 1 skipped`（新增 category 6、card 5、petEnergy 7、favorites +1）。
- [x] 5.2 浏览器回归：聊天流式输出、知识库筛选与抽屉键盘操作、发现页卡片、待办弹窗 Esc、设置页导出备份。
  - 结果（http://localhost:5174）：发现页热榜与抽屉正常，连续 Tab 10 次焦点始终在 `role=dialog` 内，Esc 关闭后焦点回到「问问看山」；聊天发送「你好」得到回复且无控制台错误；我的知识筛选「待读」由 5 条变 2 条；设置页正常渲染；待办弹窗 Esc 关闭、编辑标题时 Esc 只退出编辑且弹窗保持打开。导出备份为系统下载行为，`downloadJson` 由代码审查确认延迟释放，自动化未实际保存文件。
- [x] 5.3 运行 `openspec validate fix-audit-p2 --strict`。
  - 结果：`Change 'fix-audit-p2' is valid`。
- [x] 5.4 更新 `docs/看山·知隅_代码审查与修复清单_v1.0.md`，将 P2 段落标记为已修复。
