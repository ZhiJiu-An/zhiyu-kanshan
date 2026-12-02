# Proposal

## Why

应用数据分散在四处：IndexedDB（`kanshan-zhiyu`，v6，10 张表）、localStorage（`kanshan-v1`）、主进程 `config.json` 与加密密钥。任一处损坏或缺失，用户只会看到空白页面、桌宠不动或聊天报错，没有任何集中自查入口，只能靠猜或者重装。同时仓库缺少一份可重复执行的工程健康检查清单，改动后无法快速确认类型、lint、测试与规格是否仍然一致。

## What Changes

- 主窗口新增「项目检查」页：在现有 `home / discover / chat / library / pet / history / settings` 之外增加 `check` 页，侧栏提供入口。
- 页面提供「开始检查」，逐项运行只读检查并给出结果：
  - 本地数据：IndexedDB 能否打开、各表可读、记录数与字段完整性；
  - 本地偏好：`kanshan-v1` 是否存在、能否解析、schemaVersion 是否落后；
  - 模型配置：是否已配置 provider / baseUrl / model、Key 是否可解析（不发起请求）；
  - 知乎配置：Access Secret 是否已保存、今日额度剩余；
  - 使用状态：知识卡、收藏待读、今日待办、长期记忆的数量与异常项（如缺 id、无来源的孤立记录）；
  - 桌宠：浮宠窗口是否可见、配置能否读取。
- 结果分三级：通过 / 提醒 / 失败。每条失败或提醒 MUST 带修复建议，能直达的提供入口（跳到设置页对应标签、导出备份、重新检查）。
- 检查默认只读：不写数据库、不改配置、不发网络请求；模型连通性仍走设置页现有「测试连接」，本页只提供跳转。
- 建立工程健康检查清单：固定顺序执行 `npm run typecheck`、`npm run lint`、`npm test`、`openspec validate --specs`，记录基线与每次结果，产出问题清单与修复顺序。本次基线：typecheck、lint（0 error，115 条既有 warning）、test、validate（14/14）全部通过。

## Capabilities

### New Capabilities

- `project-check`: 主窗口内的项目自检页——只读地检查本地数据、偏好、模型与知乎配置、使用记录与桌宠状态，按通过/提醒/失败分级给出结论与修复入口。

### Modified Capabilities

<!-- 无：现有能力的需求不变。侧栏新增入口属于本能力的页面要求，不改 interface-layout 的排版与响应式约束。 -->

## Impact

- 渲染层：`src/renderer/src/app/Workspace.tsx`（页面路由与侧栏接线）、`workspaceStore.ts`（`Page` 增加 `check`）、`components/Sidebar.tsx`（入口）、新增 `pages/CheckPage.tsx` 与检查逻辑模块（含单测）。
- 复用现有 IPC，不新增通道：`window.api.getConfig`、`quota`、`petVisible`、`testLlm`（仅跳转设置页使用）。
- 不改数据库 schema、不改 `config.json` 结构、不引入新依赖。
- 工程检查清单落在本变更的 design / tasks 中，作为每次改动后的固定验收步骤。