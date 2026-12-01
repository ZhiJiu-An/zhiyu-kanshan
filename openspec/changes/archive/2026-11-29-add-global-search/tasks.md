# Tasks

## 1. 契约与真实响应

- [x] 1.1 调用一次 `./tools/zhihu-cli/current/zhihu-cli search global --query "AI Agent" --count 5 --pretty`，把真实响应保存为 `data/fixtures/global.json`，并记录实际字段名；验证：文件存在、`node -e "JSON.parse(require('fs').readFileSync('data/fixtures/global.json'))"` 通过。
- [x] 1.2 在 `src/shared/types.ts` 增加 `SearchScope` 与 `GlobalSearchItem`，把 `KnowledgeCard.source.platform` 放宽为 `'zhihu' | 'web'`，追加可选 `siteName`、`publishedAt`、`authority`；验证：`npm run typecheck` 通过，且既有卡片数据不需要迁移。
- [x] 1.3 扩展 `src/shared/contracts.ts` 的 `SearchArgs`，增加 `scope`（默认 `zhihu`）并把 `count` 上限放宽到 20；验证：`npm run typecheck` 通过，传入非法 scope 时 Zod 拒绝。

## 2. 主进程与降级

- [x] 2.1 在 `src/main/zhihu-cli.ts` 增加全网搜索封装，按 scope 选择 `search zhihu` 或 `search global`；验证：用 fixture 对照真实响应的字段映射，命令参数与 CLI `--help` 一致。
- [x] 2.2 在 `src/main/fixtures.ts` 增加 `fixtureGlobal()`，并让 `src/main/ipc.ts` 的搜索路由按 scope 返回 `{ items, demo, reason }`；全网请求失败或演示模式时回落快照；验证：断开网络或开启演示模式后补充全网，界面仍出现全网分组并标注原因。
- [x] 2.3 修正打包资源：在 `electron-builder.yml` 的 `extraResources` 中把 `data/fixtures` 复制到 `resources/fixtures`；验证：`npm run pack:mac` 后安装包内存在 `resources/fixtures/global.json`。
- [x] 2.4 更新 `src/preload/index.ts` 的 `search(query, count, scope)` 签名并透传 scope；验证：`npm run typecheck` 通过，旧的两参数调用仍按知乎搜索。

## 3. 知识卡来源

- [x] 3.1 扩展 `src/renderer/src/lib/card.ts` 的 `buildCard`，接受 `platform`、`siteName`、`publishedAt`、`authority`，网页来源的互动数记 0、作者取站点名或域名；验证：对一条全网结果保存后，卡片 `source.platform === 'web'` 且字段完整。
- [x] 3.2 更新知识库卡片详情对来源的展示，网页来源显示「全网 · 站点名」，知乎来源保持「知乎热榜」；验证：两种卡片分别展开，来源文案与原文链接正确。
- [x] 3.3 确认归类输入使用全网条目的标题与摘要，不额外拼接来源列表；验证：保存全网卡片后归类结果正常，收件箱兜底仍生效。

## 4. 主窗口发现页

- [x] 4.1 在 `src/renderer/src/pages/Discover.tsx` 增加 `globalItems`、`activeKind` 与 `globalLoadedFor` 状态，分类 chips 的计数和筛选同时覆盖两组；验证：补充后 chips 计数等于两组之和，切换分类时两组同步过滤。
- [x] 4.2 增加「补充全网资料」入口、加载态、「已补充」态与失败重试；同一查询不重复请求，换关键词后重置，补充成功后刷新额度；验证：连续点击只发一次请求，额度为 0 时按钮禁用，断网时出现降级提示。
- [x] 4.3 右侧详情按来源区分标题栏与讲解背景，保存时把网页来源传给 `buildCard`；验证：全网条目的详情显示「全网 · 站点」，保存后知识库来源正确。
- [x] 4.4 保持直答边界：对全网条目讲解时，问题背景只包含当前条目的标题与摘要；验证：检查请求文本，不包含其他全网结果。

## 5. 桌宠搜索

- [x] 5.1 在 `src/renderer/src/pet/PetApp.tsx` 的搜索阶段增加「知乎 / 全网」范围 chip，默认知乎，按范围调用搜索；验证：默认搜索只出知乎结果，切到全网后只出全网结果并显示站点。
- [x] 5.2 桌宠保存全网结果时复用网页来源卡片逻辑，并通知主窗口刷新；验证：桌宠收下全网卡后，主窗口知识库出现来源为「全网」的卡片。

## 6. 演示模式与浏览器预览

- [x] 6.1 在 `src/renderer/src/mock/data.ts` 与 `src/renderer/src/mock/api.ts` 增加全网假数据与 scope 参数；验证：`npm run dev:ui` 打开 `http://localhost:5174/index.html`，补充全网、讲解、保存全流程可完成。
- [x] 6.2 验证演示模式闭环：设置开启演示模式后搜索、补充全网、讲解、收卡均走本地快照；验证：界面明确标注本地快照，且不产生真实接口请求。

## 7. 集成验证与文档

- [x] 7.1 运行 `npm run typecheck`，确认主进程、preload、渲染层类型全部通过。
- [x] 7.2 手动走完整验收路径：知乎搜索 → 补充全网 → 选一条全网结果讲解 → 学到了 → 知识库来源正确；桌宠切换全网 → 搜索 → 收卡；断网补充 → 快照降级；验证：四条路径均符合 `specs/global-search/spec.md`，记录实际结果。
- [x] 7.3 更新 `docs/看山·知隅_产品说明书_v1.0.md` 中全网搜索相关状态与差距条目；验证：文档中不再出现「UI 尚未接入」「未实现」的旧描述。
