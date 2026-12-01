# Tasks

## 1. 数据与类型

- [x] 1.1 在 `src/shared/types.ts` 增加 `ReadingItem` 类型，并为 `KnowledgeCard` 增加可选 `archivedAt`；用 `npx tsc --noEmit -p tsconfig.web.json` 验证无类型错误
- [x] 1.2 在 `src/renderer/src/db/index.ts` 增加 `version(2)` 的 `readingItems` 表（`id, url, addedAt, readAt`），保留 v1 表结构不变；重启浏览器预览后确认 `indexedDB` 中出现 `readingItems` 且旧 `cards` 仍可读
- [x] 1.3 在 `src/renderer/src/stores/app.ts` 增加 `readingItems` 读写（加载、按 url 去重新增、标记已读/待读、取消收藏）与 `archiveCard(id, archived)`；验证新增、去重、改状态、归档都能落库
- [x] 1.4 实现一次性迁移：kv 标记 `readingItemsMigrated`，把旧 `links` 写入 `readingItems`、旧 `archivedIds` 写入 `cards.archivedAt`，跳过指向预置 `articles` 的 `saved`；验证迁移只执行一次、预置文章不进入收藏文章
- [x] 1.5 在 `src/renderer/src/lib/persona.ts` 的 `loadPersona` / `refreshPersona` 中过滤 `archivedAt` 卡片；验证归档前后人格样本数变化正确

## 2. 页面结构与页头压缩

- [x] 2.1 在 `Workspace.tsx` 的 library 分支外包 `.library-page`，移除常驻的 `FavoritesPanel`，把页头与统计行放在 Tab 行上方；验证页面结构与设计一致
- [x] 2.2 新增 `.library-page .page-heading` 与 `.library-page .stat-row` 作用域样式，把页头 + 统计行压到当前约一半高；用浏览器对比改造前后高度，并确认首页 / 发现页尺寸不变
- [x] 2.3 为压缩样式补窄屏媒体查询，保证窄屏可读；在 375px 宽度下确认标题、统计与 Tab 不重叠

## 3. 收藏文章

- [x] 3.1 `KnowledgeLibrary` 收藏文章列表改读 `readingItems`，支持搜索、待读 / 已读筛选、打开原文、标记读完、重新加入待读、取消收藏；验证各操作与数据库一致
- [x] 3.2 为带摘要的条目提供「存成知识卡」，无摘要的手动链接不显示该入口；验证有摘要生成卡片并进入收件箱、无摘要不生成
- [x] 3.3 清掉 `Workspace` `defaults` 中的示例收藏、阅读进度与示例知识卡，并移除 library 对 `articles` 的渲染；验证全新环境三个 Tab 全部为空态、无任何示例条目
- [x] 3.4 在发现页 `DetailDrawer` 增加「收藏文章」按钮，写入 `readingItems` 并与「存知识卡」并存；验证收藏后出现在待读列表且不产生知识卡
- [x] 3.5 调整「添加内容」弹窗写入 `readingItems`（去重、标题、URL、来源 manual），移除 `linkNotes` 备注输入；验证重复链接被拦截、备注字段不再出现

## 4. 知识卡

- [x] 4.1 知识卡筛选改为固定 `全部 / 收件箱 / 8 个知识库` 与 `使用中 / 已归档`，收件箱显示使用中数量；验证空知识库仍显示、数量随归档变化
- [x] 4.2 列表按 `createdAt` 倒序展示，详情保留备注失焦写入、移动知识库、删除二次确认；验证新卡在最前、备注与移动落库、取消不删除
- [x] 4.3 详情归档 / 恢复改调用 `archiveCard`，移除 `Store.archivedIds` 及相关合成 effect，`toUiCard` 读 `archivedAt`；验证归档重启后仍保留、归档卡只在已归档可见
- [x] 4.4 更新 `bridge.ts` 的 `toUiCard` 签名与调用点，确认归档状态来自卡片本身；用 `npx tsc --noEmit -p tsconfig.web.json` 验证

## 5. 知乎收藏只读

- [x] 5.1 `FavoritesPanel` 只在「知乎收藏」Tab 内渲染，取 `favorites(50)`，仅保留标题、作者、摘要与打开原文；验证切走 Tab 后不请求、不显示导入/存卡/已读控件
- [x] 5.2 保留接口失败与演示模式回落说明；在未配置 Access Secret 时确认空态文案与实际原因一致

## 6. 验证与缺口清单

- [x] 6.1 运行 `npx tsc --noEmit -p tsconfig.web.json` 与 `npm run build`，确认类型与构建通过
- [x] 6.2 在 `npm run dev:ui` 手动走查：三 Tab 切换、搜索范围、页头高度、收藏文章全流程、知识卡筛选/归档、知乎收藏只读；确认控制台无报错
- [x] 6.3 输出「改完后真实缺什么」清单：正文抓取、真实阅读器、知乎收藏导入、跨设备同步、备份含收藏与知识卡等，逐项说明现状与对应的空态表现

## Workflow follow-up

- 按项目评审要求完成后归档该变更。
- 归档后核对主 spec `my-knowledge` 的 Purpose 与需求已正确落盘。
