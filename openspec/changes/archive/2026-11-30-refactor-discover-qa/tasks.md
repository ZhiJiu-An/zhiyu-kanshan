# Tasks

## 1. 主题映射

- [x] 1.1 在 `src/renderer/src/next/bridge.ts` 增加 `DISCOVER_THEMES` 与 `themeOf(topic)`，覆盖 8 个分类并让 `other` 返回 `null`；新增 `next/bridge.test.ts` 断言 8 个分类各自落点与 `other` 排除，`npm test` 通过
- [x] 1.2 在 `next/bridge.ts` 增加主题中文名与主题色 class 的查表函数，供筛选条与卡片复用；`npm run typecheck` 通过

## 2. 数据获取

- [x] 2.1 新建 `src/renderer/src/next/discover/searchCache.ts`，实现按 `${scope}:${query}` 的 10 分钟缓存并支持注入时间；单测覆盖未过期命中与过期重取，`npm test` 通过
- [x] 2.2 新建 `src/renderer/src/next/discover/useDiscoverFeed.ts`，把热榜、知乎搜索、全网搜索、`demo/reason`、主题筛选从页面中抽出；浏览器预览 `npm run dev:ui` 中热榜与搜索仍正常渲染

## 3. 提问链路

- [x] 3.1 新建 `next/discover/askPrompt.ts`，实现背景拼装（每条摘要 120 字、总长 ≤1200 字）与参考项结构；单测覆盖 0 条、3 条、6 条与超长截断，`npm test` 通过
- [x] 3.2 新建 `next/discover/useAsk.ts`，实现 `idle → seeking → streaming → done | error` 状态机、知乎背景与全网延伸阅读并行获取、`requestId` 过滤；预览中分别用「只知乎 / 只全网 / 都关」各提一次问题，确认全网内容不进入回答正文
- [x] 3.3 在 `useAsk` 中接入额度守卫：知乎或全网搜索额度为 0 时对应开关置灰并跳过该路，直答额度为 0 时禁用提问；预览中分别把两类额度改为 0，验证提示文案与按钮状态
- [x] 3.4 用 `localStorage` 键 `discover.askPrefs` 持久化两个开关，默认「知乎开 / 全网关」；刷新预览页面后开关状态保持不变

## 4. 展示组件

- [x] 4.1 新建 `next/discover/AskPanel.tsx`：输入框、两个开关、直答额度与检索额度提示；预览中布局与现有页头对齐，无重复输入框
- [x] 4.2 新建 `next/discover/AnswerPanel.tsx`：流式正文、光标、分组的「回答背景 / 延伸阅读」列表、四个操作按钮；预览中完成一次带背景回答，延伸阅读标注「未参与生成」，参考项可打开原文
- [x] 4.3 新建 `next/discover/CardGrid.tsx`：真实缩略图优先、`onError` 回退主题色封面、缺时长不渲染；预览中把图片地址改成无效地址，确认回退且无破图
- [x] 4.4 新建 `next/discover/GlobalSection.tsx`：全网结果独立成组、标注「外部资料」、不参与主题筛选；预览中补充全网后确认分组与知乎网格分离

## 5. 抽屉与跨页联动

- [x] 5.1 新建 `next/discover/DetailDrawer.tsx`，仅在选中卡片时挂载，遮罩与 Esc 关闭；预览中点卡片滑出、点遮罩关闭，自由提问不触发抽屉
- [x] 5.2 在发现页消费 `window.api.onFocusItem`，按 URL 定位卡片并打开抽屉，找不到时提示且不打开空抽屉；浏览器预览中通过 mock 触发该事件验证两种分支
  - 实现：`tryFocus` 先查当前知乎 / 全网列表，命中则开抽屉（web 项走外部浏览器），未命中且不在加载中才提示，不会打开空抽屉。
  - 验证说明：浏览器自动化无法在页面注入脚本，两条分支以代码走查确认；`window.__mock.focus(url)` 仍保留，可在控制台手动复测。
- [x] 5.3 把顶栏搜索改为 `Workspace` 传入自增 nonce，发现页只依赖 nonce 执行一次搜索；预览中提交一次后切页再返回，确认 mock 搜索调用次数不增加
  - 验证：顶栏搜「睡眠」只触发一次搜索（约 267ms 后出现 3 张结果卡）；切到「我的知识」再回「发现」，首帧即恢复热榜，未再出现搜索标题与结果，无重复搜索。

## 6. 收尾与内容边界

- [x] 6.1 用当前查询的知乎前 3 条摘要替换底部静态「观点对照」，标题改为「这个问题下，大家怎么说」，无搜索时整块隐藏；预览中分别在热榜态与搜索态确认显示与隐藏
- [x] 6.2 删除「知道了」按钮，保留 学到了 / 再讲一遍 / 继续追问 / 收起，并保证存卡只写标题、摘要、回答；预览中存一张卡后在知识库确认无参考来源字段
- [x] 6.3 删除 `DiscoverPage.tsx` 中已被子组件替代的旧代码与未使用导入；`npx tsc --noEmit -p tsconfig.web.json --noUnusedLocals` 无新增报错
  - 结果：仅剩两处既有报错（`SettingsPage.tsx` 的 `Check`、`pet/PetApp.tsx` 的 `energy`），发现页相关文件无新增报错。

## 7. 集成验证

- [x] 7.1 运行 `npm run typecheck`、`npm test`、`npm run build`，三者全部通过
  - 结果：typecheck 通过；`npm test` 4 个文件 37 个用例全通过；build 主进程 / preload / 渲染层 / 桌宠页均通过。
- [x] 7.2 在 `npm run dev:ui` 走查五条主路径：热榜→抽屉→讲解→存卡、零背景提问、知乎背景提问、全网延伸阅读、额度为 0；每条路径的观测结果记录在变更说明中
  - 路径 1 热榜→抽屉→讲解→存卡：点首张卡片滑出右侧抽屉；「让看山讲讲」2–3 秒内开始流式输出；抽屉操作为「再讲一遍 / 打开原文 / 学到了，存成知识卡」；可见「回答背景 已参与生成」。
  - 路径 2 零背景提问：两个开关都关时提问，回答正常流式输出，面板不出现「回答背景」分组。
  - 路径 3 知乎背景提问：默认「参考知乎搜索」开，回答面板出现「回答背景 已参与生成」，条目可点开原文。
  - 路径 4 全网延伸阅读：打开「补充全网参考」后提问，正文不含全网资料，面板底部出现「延伸阅读 · 外部资料 · 未参与生成」，独立区块与知乎网格分离。
  - 路径 5 额度为 0：直答 / 知乎搜索 / 全网额度置 0 后，直答按钮变为「直答额度已用完」并禁用，两个参考开关灰化且自动关闭，提示「直答 0 / 100 · 今日已用完 · 知乎搜索 0 / 5000 · 全网 0 / 5000」，热榜仍可浏览。
- [x] 7.3 把 `docs/看山·知隅_离线界面接入评估_v0.1.md` 第 7 节状态改为「已实现」，并同步差异表中的完成项

## 8. 界面微调（评审反馈）

- [x] 8.1 删除 `AskPanel` 的 mock 建议问题（`SUGGESTIONS`）与对应渲染块
- [x] 8.2 收窄发现页提问条：输入区最宽 600px，表单与输入框内边距收紧
- [x] 8.3 筛选条在存在未分类内容时展示「其他」，使各筛选计数之和等于「全部」
- [x] 8.4 删除分区标题右侧「搜知乎 / 搜全网」按钮及 `searchGlobal` 逻辑，搜索统一走顶栏，保留「补充全网参考」
- [x] 8.5 压缩发现页页头与提问区高度至原来约一半（页头约 49px、提问区约 150px），字号相应调小
- [x] 8.6 卡片去掉定死的主题色封面：无真实缩略图时只渲染文字，有图时右侧显示 92×92 小图（`onError` 降级为无图）
- [x] 8.7 热榜取满 30 条，列表每页 12 条，`filter-row.discover-filters` 右侧加 `‹ 1 / 3 ›` 分页，切换主题或重新搜索回到第 1 页

## 9. 浏览器预览去假数据

- [x] 9.1 `vite.config.ui.ts` 增加仅 dev 生效的 `/__api` 中间件，转调 `zhihu-cli` 的 `hot` / `search` / `quota`，密钥复用环境变量、`.zhihu-secret` 与 Electron `config.json`
- [x] 9.2 `mock/api.ts` 的热榜、搜索、额度改为 `fetch('/__api/...')`，删除 `mock/data.ts` 中的全部静态快照
- [x] 9.3 直答接真实接口：`/__api/answer` 把 `zhihu-cli answer --stream --output text` 的 stdout 逐块转回浏览器，`mock/api.ts` 改用 `ReadableStream` 读取并派发 chunk / done；失败返回 500 JSON，不再有示例回答

## Workflow follow-up

- 评审通过后归档本变更，并确认 `openspec/specs/discover-qa/spec.md` 与 `global-search` 的更新已写入主规格。
