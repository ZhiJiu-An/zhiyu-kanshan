# Spec Delta

## ADDED Requirements

### Requirement: 聊天流式输出只重渲染变化的消息

聊天列表 SHALL 按消息粒度缓存渲染结果。流式生成追加 chunk 时，MUST NOT 重新渲染内容未变化的历史消息，也 MUST NOT 重复解析其 Markdown。

#### Scenario: 长对话中流式生成

- **WHEN** 会话中已有若干条完成的消息，看山正在逐字输出新回答
- **THEN** 已完成的回答保持原渲染结果，不随每个 chunk 重新解析 Markdown

### Requirement: 知识库派生列表按数据变化重建

「我的知识」的文章、卡片与计数列表 SHALL 只在源数据或筛选条件变化时重建，MUST NOT 在每次组件渲染时重新全量过滤。

#### Scenario: 打开详情抽屉

- **WHEN** 用户打开或关闭收藏文章详情，未改动卡片或筛选条件
- **THEN** 列表复用已有计算结果，不重新全量过滤

### Requirement: 详情抽屉焦点可管理

详情抽屉打开时 SHALL 将键盘焦点移入抽屉，Tab / Shift+Tab MUST 在抽屉内循环，关闭后 SHALL 把焦点归还给打开前的元素。

#### Scenario: 键盘关闭详情

- **WHEN** 用户用键盘打开一条内容并按 Tab 浏览抽屉按钮
- **THEN** 焦点不会跑到背景页面；按 Esc 关闭后焦点回到原来的条目

### Requirement: 图标按钮具备可访问名

图标按钮 MUST 提供文本可访问名，屏幕阅读器 SHALL 能读出按钮用途。

#### Scenario: 卡片上的问问看山

- **WHEN** 用户用屏幕阅读器浏览发现页卡片
- **THEN** 卡片右下角的图标按钮被读作「问问看山」，而不是无名称按钮
