# Proposal

## Why

聊天页现在只能靠用户把卡片内容复制粘贴进来，既不方便也容易漏掉结论与要点；遇到知识库里没有的问题时，看山也没有外部资料可用。计划书阶段 3 要把两件事接进同一条发送链路：会话级引用知识卡，以及按需触发的全网搜索，并让每条回答标出参考来源。

## What Changes

- 会话增加「引用知识卡」：输入区上方可从已有知识卡中检索并多选（最多 3 张），以标签展示、可随时移除；选择按会话保存，连续追问沿用同一组卡片，切换会话互不影响。
- 引用内容以结构化摘要注入请求（标题、结论、前 3 条要点、来源），不塞入整张卡原文；超出上限截断，避免挤占上下文。
- 输入区增加「全网搜索」开关：打开后每次发送前用本次问题检索全网（最多 5 条），把标题、摘要、站点与链接注入请求；关闭时不产生任何外部请求。
- 助手消息记录本轮参考：引用过的知识卡与全网条目，回答下方可展开查看，链接经既有白名单在外部浏览器打开；记录随消息持久化，重启后仍在。
- 搜索失败（无结果、额度、鉴权、超时）不阻断回答：照常生成，只在消息上提示「这次没搜到全网资料」及原因，不自动重试。
- 演示模式与浏览器预览走既有本地快照 / 预览中间件，不调用真实接口。

## Capabilities

### New Capabilities

- `chat-augmentation`: 聊天请求的额外上下文来源——会话级知识卡引用、按需全网搜索、参考来源的记录与展示，以及这些内容进入备份的契约。

### Modified Capabilities

无。`pet-chat` 的消息与流式行为不变，新增的是请求装配的输入来源；`global-search` 描述的是发现页的检索与分组，本次复用其能力但不改变其要求。

## Impact

- 修改：`src/renderer/src/stores/chat.ts`（发送前取卡与搜索、装配额外上下文、记录参考）、`src/renderer/src/lib/petPrompt.ts`（上下文装配增加引用块）、`src/renderer/src/app/pages/ChatPage.tsx`、`src/renderer/src/app/chat/ChatComposer.tsx`、`ChatMessageItem.tsx`。
- 新增：`src/renderer/src/app/chat/CardPicker.tsx`、`ReferenceList.tsx`，以及 `lib/chatAugment.ts`（引用块的纯函数装配）。
- 数据：`Conversation` 增加可选 `cardIds` 与 `webSearch`，`ChatMessage` 增加可选 `references`；均为普通字段，Dexie 索引不变，无需版本升级；旧备份缺字段按未引用处理。
- 复用现有：`window.api.search(query, count, 'global')`（主进程 `zhihu-cli`，已有演示快照与超时）、`window.api.openExternal`。
- 不影响主进程模型客户端、说话风格（`persona-voice`）与桌宠气泡；不新增依赖。