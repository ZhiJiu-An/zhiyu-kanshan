# Proposal

## Why

看山常驻桌面，但现有聊天只在主窗口里。用户想跟看山说一句话时必须切到主窗口，打断当前工作，也丢掉了桌宠「随手可聊」的陪伴感。桌宠右键菜单需要一条直接的聊天入口。

## What Changes

- 桌宠右键菜单新增「闲聊」项，与「发现」「搜索…」同组，点击后在桌宠窗口内打开聊天面板，不打开主窗口。
- 聊天面板使用固定的桌宠会话「和看山闲聊」，与主窗口共用会话与消息数据；首次打开自动创建，之后始终接回这一条，支持「重新开始」清空并重建。
- 面板展开时桌宠窗口按新档位放大，关闭（收起按钮 / ESC / 点击桌宠形象）后恢复原尺寸。
- 聊天态下禁用「双击桌宠打开主窗口」与拖拽手势，避免输入与点击冲突。
- 主窗口与桌宠窗口共用 IndexedDB 数据；一端新增消息后通过既有 `storeDirty` 通知另一端刷新，两侧不同时写同一会话。
- 首版只做基础对话（发送、流式、停止、重试、重新开始）；知识卡引用、全网搜索与会话列表切换不在本变更内。

## Capabilities

### New Capabilities

- `pet-inline-chat`: 桌宠窗口内的聊天入口与面板行为，包括菜单项、面板开合、尺寸档位、输入与流式呈现、跨窗口数据一致性。

### Modified Capabilities

- （无）

## Impact

- 渲染层：`src/renderer/src/pet/PetApp.tsx`、`PetMenu.tsx`、`PetBubbles.tsx`、`petStyle.ts`、`petModel.ts`、`src/shared/petLayout.ts`；新增桌宠聊天面板组件。
- 状态与数据：复用 `src/renderer/src/stores/chat.ts` 与 `src/renderer/src/db`（`conversations` / `messages`），不新增表、不升级 Dexie 版本、不改备份格式。
- 主进程与 IPC：复用 `llm:chat` 流式通道；主窗口刷新沿用 `storeDirty` 通知。
- 测试：桌宠面板组件测试、聊天 store 回归、E2E 覆盖「菜单 → 闲聊 → 发送 → 收起后重开仍在」。
