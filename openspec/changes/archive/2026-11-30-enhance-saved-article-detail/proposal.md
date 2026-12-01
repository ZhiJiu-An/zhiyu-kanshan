# Proposal

## Why

收藏文章目前只有列表和几个行内按钮：摘要被截断，想深入了解只能直接跳原文，也无法在收藏栏里就地发起知乎直答、理解后再转成知识卡。用户需要和「发现」一致的阅读闭环，而不是把收藏文章当成一个死清单。

## What Changes

- 收藏文章列表项可点击，打开与发现页一致的详情抽屉，展示完整摘要、作者与来源。
- 抽屉内可选择「让看山讲讲」发起知乎直答，流式展示讲解；也可打开原文。
- 讲解完成后可「学到了，存成知识卡」，直答原文写入知识卡的 `answer` 字段；未发起直答时也允许保存，卡片保留摘要、直答留空可后续编辑。
- 已生成过知识卡的条目显示「已生成知识卡」，可直接打开对应卡片，不再重复创建。
- 保存知识卡后回写该收藏文章的 `cardId`，并沿用现有的归类与提示流程。
- 抽屉内提供「取消收藏」；列表原有的标记读完 / 重新待读保持不变。
- 不新增数据库表或字段，不改动收藏文章的去重、迁移和阅读状态语义。

## Capabilities

### New Capabilities

- `saved-article-detail`: 收藏文章的详情查看、可选知乎直答，以及转存知识卡的完整交互。

### Modified Capabilities

<!-- 无：现有 discover-qa 定义的是发现页问答，本次只新增收藏文章的详情行为。 -->

## Impact

- 渲染层：`KnowledgeLibrary` 收藏文章 Tab、`DetailDrawer`、`useAsk` / `AnswerBody`、`bridge`。
- 状态层：`useApp` 的 `readingItems`、`setReadingItemCard`、`addCard`、`settleCard`。
- 数据层：复用 `KnowledgeCard.answer` 与 `ReadingItem.cardId`，无需迁移。
