# Tasks

## 1. 聊天尺寸档位

- [x] 1.1 在 `src/shared/petLayout.ts` 增加聊天档位（约 400×560），并在 `src/renderer/src/pet/petModel.ts` 的档位映射中把 `chat` stage 映射到新档位；新增 `petModel.test.ts` 断言映射结果与尺寸，`npx vitest run src/renderer/src/pet/petModel.test.ts` 通过
- [x] 1.2 确认 `setStageSafe` / `petResize` 对 `chat` stage 走通放大与恢复路径（含菜单打开时跳过 resize 的既有逻辑），`npm run typecheck` 通过

## 2. IPC 与跨窗口通知

- [x] 2.1 在 `src/shared/contracts.ts`、`src/preload/index.ts`、`src/main/ipc.ts` 增加 `petFocus`（`show()` + `focus()`）与 `chatDirty`（向主窗口广播 `storeDirty`），并在 `src/renderer/src/mock/api.ts` 补空实现，`npm run typecheck` 通过
- [x] 2.2 主窗口 `Workspace.tsx` 的 `storeDirty` 处理在非流式时重读当前会话消息，流式中跳过；在 `src/renderer/src/stores/chat.test.ts` 补一条「收到脏通知后刷新当前会话且不打乱流式状态」用例，`npx vitest run src/renderer/src/stores/chat.test.ts` 通过

## 3. 桌宠聊天面板

- [x] 3.1 新建 `src/renderer/src/pet/PetChatPanel.tsx`：消息区、输入框、发送/停止/重试、重新开始，复用 `useChat` 与 `react-markdown`；桌宠窗口不加载主窗口样式，面板全部使用内联样式，`npm run typecheck` 通过
- [x] 3.2 固定桌宠会话：首次打开读取 `kv` 中的 `petChatConversationId`，不存在则创建标题「和看山闲聊」的会话并写回；「重新开始」删除旧会话及消息后重建。输入框自动聚焦、Enter 发送 / Shift+Enter 换行 / 组合输入不发送；关闭面板不中断生成。新增单测覆盖会话创建与复用，`npx vitest run` 相关用例通过
- [x] 3.3 未配置模型时展示前往设置的提示且不发起请求，失败时展示原因与重试且不追加重复用户消息；复用 `chat.test.ts` 的重试用例回归

## 4. 菜单入口与交互隔离

- [x] 4.1 在 `PetMenu.tsx` 的「发现」「搜索…」同组增加「闲聊」菜单项，扩展 `PetMenuActions` 并传入点击回调，`npm run typecheck` 通过
- [x] 4.2 在 `PetApp.tsx` 接线：点击「闲聊」切到 `chat` stage 并调用 `petFocus`；`stage === 'chat'` 时禁用双击打开主窗口、禁用拖拽起始、右键不弹菜单；关闭面板恢复原 stage 与尺寸，`npm run typecheck` 通过

## 5. 回归与手动走查

- [x] 5.1 跑 `npm run typecheck`、`npm run lint`（0 error）、`npm test`，全部通过
- [x] 5.2 手动走查：菜单出现「闲聊」；打开后窗口放大且可输入；Enter/Shift+Enter 正常；收起/ESC/点形象/点周边空白都能关闭并恢复尺寸；聊天时双击不打开主窗口；主窗口能看到桌宠里聊的内容；重新开始后消息清空

## Workflow follow-up

- 用户确认走查通过后，归档 `pet-chat-panel` 并按需提交代码。
