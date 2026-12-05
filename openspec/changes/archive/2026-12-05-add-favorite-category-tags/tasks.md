# Tasks

## 1. 收藏文章分类数据与自动归类

- [x] 1.1 给 `ReadingItem` 增加可选字段 `baseId?: KnowledgeBaseId`（`inbox` 表示没把握/失败），确认 `npm run typecheck` 通过
- [x] 1.2 在 `stores/app.ts` 的 `addReadingItem` 落库后后台调用 `window.api.classify` 并更新该条 `baseId`；条目不存在或已删除时丢弃结果；补充 `stores/app.test.ts` 用例覆盖成功归类、低置信度进收件箱、归类失败不阻塞保存，确认 `npx vitest run src/renderer/src/stores/app.test.ts` 通过
- [x] 1.3 在 `loadReadingItems` 后对缺少 `baseId` 的历史条目逐条补归类并落库，结果（含收件箱）写入后不再重复请求；补充测试覆盖「无分类才补、已有分类不重复调用」，确认同一测试文件通过

## 2. 知乎收藏分类缓存

- [x] 2.1 新建 `lib/favorites.ts`：以 `kv` 键 `zhihuFavCategories` 保存 `Record<url, KnowledgeBaseId>`，对缓存中不存在的 URL 低并发调用 `window.api.classify`，每完成一条即写回；失败或低置信度记 `inbox`，只存 URL 与分类，不接触收藏正文
- [x] 2.2 新建 `lib/favorites.test.ts`，覆盖缓存命中不调用归类、新 URL 归类后落库、归类失败记收件箱、再次加载零调用；确认 `npx vitest run src/renderer/src/lib/favorites.test.ts` 通过
- [x] 2.3 改造 `FavoritesPanel.tsx` 接入缓存分类（收藏夹不可用时的回退路径）：卡片展示分类徽标，归类中显示「归类中」，结果分批刷新且不阻塞列表与「打开原文」；在浏览器预览（`npm run dev:ui`）确认首次同步后徽标出现、刷新页面不再重新归类

## 3. 分类筛选界面

- [x] 3.1 抽取分类筛选组件（固定「全部 / 收件箱 / 8 个知识库」+ 数量），用 `npm run typecheck && npm run lint` 确认接入无误
- [x] 3.2 知识卡 Tab 替换为抽取后的筛选组件，确认筛选与计数行为与改造前一致（浏览器预览逐项点击比对）
- [x] 3.3 收藏文章 Tab 增加分类筛选行（与「全部 / 待读 / 已读」叠加生效）并在条目上显示分类徽标，分类计数随新增/取消收藏即时更新；浏览器预览验证叠加筛选与计数
- [x] 3.4 知乎收藏 Tab 增加分类筛选行（有收藏夹时使用收藏夹名，回退时使用知识库固定全集），搜索框保持禁用、不参与筛选；浏览器预览验证切换分类只改变展示范围、不新增收藏文章
- [x] 3.5 README 功能列表补充「收藏文章与知乎收藏自动归类、按知识库筛选」，确认描述与实现一致

## 4. 集成验证

- [x] 4.1 运行 `npm run check`（typecheck + lint + test），确认全部通过
- [x] 4.2 在浏览器预览完成一次完整回归：收藏一条新文章 → 出现分类徽标 → 三个 Tab 的分类筛选与计数正确 → 刷新后收藏文章分类与知乎收藏缓存分类都保留

## 5. 知乎收藏改用账号收藏夹

- [x] 5.1 在 `shared/contracts.ts`、`preload/index.ts`、`main/ipc.ts` 增加 `favorites:lists`（`me favorites lists --limit 50`）与 `favorites:items`（`me favorites items --url-token <UrlToken> --limit 50`），演示模式返回空收藏夹并说明原因；`npm run typecheck` 通过
- [x] 5.2 在 `vite.config.ui.ts` 的 `/__api` 增加 `favorites-lists` 与 `favorites-items` 路由（复用 5 分钟缓存），`mock/api.ts` 补齐两个浏览器实现，使 `npm run dev:ui` 能取到真实收藏夹
- [x] 5.3 `CategoryFilter` 支持可选 `options`（默认知识库固定全集）；`FavoritesPanel` 改为收藏夹优先：并发上限 4 逐个取第一页、按 `FavTime` 倒序合并、URL 去重，徽标与筛选项使用收藏夹名，有收藏夹时不调用本地归类
- [x] 5.4 `FavoritesPanel` 补回退路径：收藏夹为空、接口失败或演示模式时改用最近收藏 + `classifyFavorites` 本地归类缓存，筛选项回到知识库固定全集；空态文案说明限制（最多 50 个收藏夹、每个收藏夹第一页）
- [x] 5.5 在 `lib/favorites.test.ts` 覆盖收藏夹合并去重（同 URL 只保留首次收藏夹、按收藏时间倒序）与回退归类路径，运行 `npm run check` 全部通过
- [x] 5.6 浏览器预览验证：收藏夹徽标与筛选项为账号收藏夹名；切换筛选只改变展示范围；临时让 `favorites-lists` 路由报错时能回退最近收藏并出现知识库分类徽标
- [x] 5.7 README 改为「知乎收藏优先按知乎账号收藏夹分类，收藏夹不可用时回退自动归类」，确认描述与实现一致

## Workflow follow-up

- 评审通过并完成实现后，归档本变更并核对 `openspec/specs/my-knowledge/spec.md` 的合并结果。
