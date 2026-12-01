# Proposal

## Why

知乎站内内容不足以覆盖新闻、官网公告、行业报告等外部权威信息，用户遇到这类问题时只能离开应用自己搜。`zhihu-cli` 的 `search global` 已验通（5000 次/天），但界面还没有入口，PRD 也把全网搜索列为需要补齐的能力。

## What Changes

- 发现页搜索默认仍只搜知乎；结果出来后提供「补充全网资料」，按需追加一组全网结果，两组分开显示、不混排。
- 全网结果统一展示标题、摘要、来源站点、发布时间、权威度和原文链接；来源类型明确标为「全网」。
- 全网结果支持「让看山讲讲」和「学到了」；保存时知识卡来源标记为网页，记录站点名与发布时间，不再硬编码为知乎。
- 桌宠搜索增加「知乎 / 全网」范围切换，结果仍分组展示，并复用同一套讲解与收卡流程。
- 额度面板展示 `global_search` 剩余次数；额度不足、未授权、断网时回落到本地快照，并说明原因。
- 演示模式与浏览器预览补全网快照，保证无密钥、断网也能跑完整流程。
- **明确不做**：不自动双搜、不把全网结果拼进直答上下文、不做 `--filter` / `--search-db` 高级筛选界面、不改热榜来源。

## Capabilities

### New Capabilities

- `global-search`: 按需检索并分组展示全网资料，标明来源类型，支持讲解、沉淀为知识卡与额度降级。

### Modified Capabilities

<!-- 项目当前没有已归档的能力规格，本次不修改既有 spec。 -->

## Impact

- 主进程：`src/main/zhihu-cli.ts` 增加全网搜索调用；`src/main/ipc.ts` 扩展搜索路由与降级；`src/main/fixtures.ts` 增加全网快照。
- 契约：`src/shared/contracts.ts` 增加搜索范围参数与校验；`src/preload/index.ts` 透传范围。
- 数据模型：`src/shared/types.ts` 增加全网结果类型，`KnowledgeCard.source.platform` 扩展为 `zhihu | web`，补充站点名与发布时间字段。
- 界面：`src/renderer/src/pages/Discover.tsx` 增加补充入口与分组；`src/renderer/src/pet/PetApp.tsx` 增加范围切换；`src/renderer/src/pages/Settings.tsx` 额度展示自动覆盖。
- 卡片生成：`src/renderer/src/lib/card.ts` 支持网页来源与缺失互动数的快照。
- 预览与快照：`src/renderer/src/mock/api.ts`、`src/renderer/src/mock/data.ts`、`data/fixtures/global.json`。
- 依赖：复用现有 `zhihu-cli 0.6.3`，不新增第三方库。
