# Proposal

## Why

桌宠性格方案为 MBTI 风格「知识人格」，设计记录在 `docs/看山·知隅_知识人格设计_v0.1.md`，但目前没有任何可运行实现。原设计存在两个会直接影响产品承诺的问题：7 个知识库的映射在数学上只能产出 12 种类型（ESFJ / ENFJ / ISFJ / INFJ 结构性不可达），而四轴平局在真实样本中是常态（8 张时 70%、40 张时仍有 41%），不是边界情况。

## What Changes

- **新增第 8 个知识库「教育 / 家庭」**，映射为 ESFJ。原 7 行映射保持不变。补齐后四轴各 4 票、16 种类型全部可达。
- **新增人格计算层**：从已归类卡片按整票聚合四轴比例，产出主人格（全量累计 + 按天防抖）与副人格（近 30 天窗口），结果缓存在 `kv`。
- **新增独立「人格」页**：展示 8 个知识库占比、主人格与副人格的四轴百分比、样本数、状态文案。
- **桌宠气泡接入人格**：主人格按 8 个锚点类型提供文案池，其余 8 种混合类型回落到四组气质文案；副人格只影响「最近」类气泡。
- **平局与弱倾向按未定轴数量分级展示**：0 轴未定为正式类型，1 轴未定为暂定类型（该字母标灰），2 轴以上未定只展示四轴不给类型。

明确不做：

- 回答语气前缀。知乎直答 CLI 只有 `--query`，没有 system prompt 通道，v1 不动 `answer` 调用链。
- 推荐权重。推荐继续使用知识分布，不使用 MBTI。
- 六维属性、16 种类型各自独立的 prompt、心理测评类内容。
- 删除卡片与导入数据触发的重算。当前代码没有这两个入口，等它们存在后再挂。

## Capabilities

### New Capabilities

- `knowledge-personality`: 从已归类知识卡片计算主副知识人格，按固定映射输出四轴比例与类型，并在人格页与桌宠气泡中表达。

### Modified Capabilities

无。现有 `global-search` 的行为不受影响。

## Impact

- `src/shared/types.ts`：`KNOWLEDGE_BASES` 新增 `edu`，`KnowledgeBaseId` 随之扩展。
- `src/shared/topics.ts`：`KEYWORDS` 新增 `edu` 词表，并从 `learning`、`life` 迁移教育、育儿类关键词。
- `src/main/classify.ts`：不改代码，LLM 分类的可选 `baseId` 由 `KNOWLEDGE_BASES` 自动生成。
- `src/renderer/src/lib/persona.ts`（新增）：四轴聚合、主副人格、防抖、缓存读写。
- `src/renderer/src/pages/Persona.tsx`（新增）：人格页。
- `src/renderer/src/stores/app.ts`：`Page` 类型新增 `persona`。
- `src/renderer/src/App.tsx`：路由与 `onMainNav` 白名单。
- `src/renderer/src/components/Sidebar.tsx`：新增入口。
- `src/renderer/src/pet/PetApp.tsx`：气泡文案接入人格。
- 数据库：不新增表。只读写已有的 `kv`；`cards` 的 `baseId`、`createdAt` 索引已满足聚合需要。
