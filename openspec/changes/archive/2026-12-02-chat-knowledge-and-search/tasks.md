# Tasks

## 1. 数据模型与引用块

- [x] 1.1 `src/renderer/src/db/index.ts` 的 `Conversation` 增加可选 `cardIds?: string[]` 与 `webSearch?: boolean`；`ChatMessage` 增加可选 `references?: ChatReference[]` 与 `augmentNote?: string`，并导出 `ChatReference` 类型。验证 `npm run typecheck` 通过且无 Dexie 版本变更
- [x] 1.2 新增 `src/renderer/src/lib/chatAugment.ts`：`buildAugmentBlock(cards, web)` 输出「知识卡 / 全网资料」结构化块，空输入返回 `null`；字段截断、换行清洗、空字段跳过。验证单测覆盖只有卡、只有网页、两者皆空、超长截断四种输入
- [x] 1.3 同文件提供 `toWebSnippet(item)` 与 `cardReference(card)` / `webReference(item)` 映射，保证请求块与消息参考用同一份数据。验证单测断言参考字段与块内文本一致

## 2. 发送链路

- [x] 2.1 `src/renderer/src/stores/chat.ts` 增加 `setCardRefs(ids)` 与 `setWebSearch(on)`：写入当前会话并落库，不更新 `updatedAt`；切换会话后从会话对象恢复。验证 store 单测覆盖「选卡不改变会话排序」与「切换会话互不影响」
- [x] 2.2 `sendMessage` 在开关打开时用 `window.api.search(text, 5, 'global')` 检索，`Promise.race` 8 秒兜底；成功取前 5 条，失败或空结果写入 `augmentNote`，搜索异常不阻断发送。验证单测覆盖成功、空结果、超时、抛错四种情况
- [x] 2.3 用 `buildAugmentBlock` 把引用卡与网页结果接入 `buildContext`（人格 system → 引用块 → 历史 → 输入），引用块不计入 12 条窗口。验证 `petPrompt` 单测断言顺序与窗口不受影响
- [x] 2.4 生成结束时把本轮 `references` 与 `augmentNote` 随消息落库；`retry` 复用已记录参考且不重新搜索。验证 store 单测断言重试没有第二次搜索调用、参考不丢失

## 3. 知识卡选择器

- [x] 3.1 新增 `src/renderer/src/app/chat/CardPicker.tsx`：弹层读 `db.cards`，按标题与 tags 过滤，最多展示 50 条，显示已选状态与 3 张上限提示。验证单测或手动确认过滤、选中、超限拒绝
- [x] 3.2 输入区上方渲染已选卡片标签，可单张移除；打开选择器与移除都走 `setCardRefs` 即时落库。验证切换会话后标签与库内容一致
- [x] 3.3 补样式（弹层、标签、选中态），760px 宽度下不横向滚动、弹层不超出视口。验证三档宽度目视无溢出

## 4. 搜索开关与参考展示

- [x] 4.1 `ChatComposer` 增加「全网搜索」开关与「引用知识卡」按钮，开关读取当前会话状态；生成中禁用。验证切换会话后开关状态正确恢复
- [x] 4.2 新增 `src/renderer/src/app/chat/ReferenceList.tsx`：回答下方展开显示知识卡与网页参考，网页链接走 `window.api.openExternal`，`augmentNote` 以浅色提示展示。验证点击链接不在应用内跳转
- [x] 4.3 搜索进行中在输入区提示「正在查全网资料…」，超时或失败后提示改为「这次没搜到全网资料」，不影响继续输入。验证超时场景有提示且回答正常输出

## 5. 兼容与验证

- [x] 5.1 `backup.test.ts` 补「会话引用选择与消息参考随备份往返」与「旧备份缺字段不报错」两条用例。验证 `npx vitest run src/renderer/src/lib/backup.test.ts` 通过
- [x] 5.2 新增 `tests/e2e/chat-augment.spec.ts`：新建会话 → 选一张卡 → 断言标签出现 → 发送（桩模型）→ 断言消息落库且参考可见；重启后参考仍在。验证 `TMPDIR=/private/tmp npx playwright test tests/e2e/chat-augment.spec.ts` 通过
- [x] 5.3 运行 `npm run typecheck && npm run lint && npm run test && npm run build`，确认全部通过且未新增 lint 错误
- [x] 5.4 手动走查：选 3 张卡连续追问、开全网搜索看参考条数、断网/关额度看降级提示、切换会话确认引用与开关隔离、重启后引用与参考仍在