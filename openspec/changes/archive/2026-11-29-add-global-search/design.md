# Design

## Context

当前发现页只有知乎搜索：`window.api.search(query, count)` → 主进程 `ipc.search` → `search zhihu`，结果被映射为 `HotItem` 展示。`zhihu-cli 0.6.3` 已提供 `search global --query --count --search-db --filter`，但没有接入。知识卡的 `source.platform` 目前是字面量 `'zhihu'`，`buildCard` 也硬编码了知乎来源。

约束：

- 主进程是唯一能 spawn CLI 的地方，渲染层只能通过 IPC 调用。
- 搜索结果目前没有缓存，热榜有 30 分钟缓存。
- 现有降级策略是「真实接口失败 → 本地 fixture，并把原因带回渲染层」。
- 演示模式和浏览器预览都必须能跑完整闭环。
- 直答走 `answer --query`，没有 system prompt，也不接受结构化来源。

## Goals / Non-Goals

**Goals:**

- 在不增加自动调用成本的前提下，让用户按需补充全网资料。
- 两组结果在视觉和数据结构上都有明确来源边界。
- 全网结果可以走现有的讲解、归类、收卡流程。
- 桌宠和主窗口共用同一套搜索与降级逻辑。

**Non-Goals:**

- 不把全网结果自动拼进直答上下文。
- 不做 `--search-db` / `--filter` 的界面。
- 不改变热榜来源，也不把全网结果混进热榜。
- 不做搜索历史、结果缓存、跨会话保留。

## Decisions

### 1. 单 IPC 通道 + `scope` 参数

扩展 `SearchArgs`：

```ts
{
  query: string
  count: number   // 1..20
  scope?: 'zhihu' | 'global'  // 默认 zhihu
}
```

主进程按 scope 选择 CLI 子命令，并把 `count` 分别夹到知乎 10、全网 20。preload 的 `search(query, count, scope = 'zhihu')` 保持向后兼容。

**为什么不用独立通道**：两个来源共享额度守卫、fixture 降级、错误翻译和返回结构；拆通道会让这些逻辑复制两份。**代价**：`SearchArgs` 的 `count` 上限放宽到 20，需要在 handler 内按来源收紧。

### 2. 全网字段在主进程做适配

新增 `GlobalSearchItem`（`Title`、`Url`、`Summary`、`SiteName?`、`PublishTime?`、`Authority?`、`topic?`）。CLI 的原始字段名以实测响应为准，适配函数是唯一读取原始 JSON 的地方；缺字段就留空，不做猜测。

**为什么不在渲染层适配**：渲染层不应该知道 CLI 的字段差异；以后 CLI 升级只改主进程。**风险**：当前没有全网 fixture，字段名需要在实现第一步用一次真实调用确认并落盘。

### 3. 知识卡来源扩展为联合类型

```ts
source: {
  author: string
  platform: 'zhihu' | 'web'
  url: string
  siteName?: string
  publishedAt?: string
  authority?: number
  snapshot: { voteUp: number; comment: number; savedAt: number }
}
```

`buildCard` 增加可选的 `platform`、`siteName`、`publishedAt`、`authority`，默认仍为知乎。网页来源的 `voteUp` / `comment` 记为 0，`author` 取站点名，取不到时用域名。

**为什么不用 `ZhihuSource | WebSource` 判别联合**：现有卡片、列表、详情都已经按一个 `source` 对象读取；加可选字段不需要迁移 Dexie，也不会让旧卡失效。**代价**：类型上不能强制网页来源一定有 `siteName`，需要在 UI 用域名兜底。

### 4. 发现页用「两个数组 + 分组标题」，不做模式切换

- `items` 保持知乎结果，`globalItems` 存全网结果。
- 分类 chips 的计数基于两组之和；筛选同时作用于两组。
- 右侧详情用 `activeKind: 'zhihu' | 'web'` 区分标题栏来源、讲解背景和卡片来源。
- 「补充全网资料」按钮只在知乎搜索后出现；`globalLoadedFor` 记录已补充的查询词，同一查询不重复请求，换词时清空。

**为什么不用顶部「知乎 / 全网」切换**：PRD 要求两组分组显示，且「全网按需补充」；切换会让用户看不到知乎结果，也会让“补充”这个动作失去意义。**代价**：左侧列表变长，需要分组标题和滚动。

### 5. 桌宠只加范围切换，不改气泡结构

搜索阶段增加两个小 chip：「知乎 / 全网」，默认知乎。结果列表继续用现有 `Pick`，全网结果把站点名拼进副标题，并在卡片视图显示「全网 · 站点」。讲解和收卡复用同一套函数。

**为什么不在桌宠做分组**：气泡宽度有限，两组分组会挤占操作空间；用户切到哪个范围就看哪个范围，来源标识足够。

### 6. 降级与额度

- 主进程：演示模式直接返回 `fixtureGlobal()`；真实调用失败也返回 `fixtureGlobal()`，带 `demo: true` 和原因。
- 渲染层：读取 `quota` 中的 `global_search`，剩余为 0 时禁用补充按钮并提示；补充成功后调用一次 `loadQuota()` 刷新。
- 失败时保留已展示的知乎结果，只在全网分组位置显示降级提示和「重试」。

**为什么失败也返回快照**：演示场景经常断网或无密钥，空列表会让整条链路看起来坏掉；快照能保证分组、讲解、收卡都能演示。

### 7. 直答边界保持不变

对全网结果发起讲解时，问题文本只包含当前条目的标题与摘要，和现在知乎条目的组装方式一致；不批量拼接其他全网结果。

**为什么**：直答无法可靠区分“参考资料”和“用户问题”，批量拼接会污染问题、拉长上下文，也会让来源归属变得不可解释。

## Risks / Trade-offs

- **[全网字段未知]** → 实现第一步先用一次真实 `search global` 落 `data/fixtures/global.json`，按真实字段写适配；UI 对缺失字段做隐藏处理。
- **[重复点击消耗额度]** → 用 `globalLoadedFor` 记录当前查询，已补充时按钮变为「已补充」，换词才重置；降级结果提供显式「重试」。
- **[讲解来源与卡片来源语义不一致]** → 卡片明确标注「来源：全网 · 站点」，摘录取自网页摘要，不声称读取了网页全文；讲解仍标注由知乎直答生成。
- **[分类 chips 计数变复杂]** → 计数函数只接收合并后的数组，保持纯函数；筛选分别作用到两组，避免在渲染时做二次统计。
- **[桌宠气泡空间不足]** → 范围 chip 只占一行，全网结果最多 8 条，站点名截断显示。
- **[旧卡片兼容]** → 新增字段全部可选，Dexie 不升版本；`platform` 只是放宽字面量，不需要迁移。

## Migration Plan

1. 先补 `data/fixtures/global.json` 和适配函数，确认字段后再改 UI。
2. 扩展共享类型与 IPC，保持 `scope` 默认值，旧调用不需要改动。
3. 主窗口分组完成后再接桌宠，最后补浏览器预览。
4. 回滚方式：移除补充入口和 `scope` 参数即可回到当前知乎搜索；已保存的网页来源卡片仍可正常显示，因为字段是追加的。

## Open Questions

- 全网响应中的发布时间是时间戳还是字符串，需在捕获 fixture 后确认；两种都能落到 `publishedAt?: string`，不影响规格与任务拆分。
