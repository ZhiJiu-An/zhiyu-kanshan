# Design

## Context

见 `proposal.md` 与 `docs/看山·知隅_代码审查与修复清单_v1.0.md` 的 P2 段。P0/P1 已修复行为正确性问题，本变更只做优化、可访问性与测试补全，不改数据格式与对外接口。

## Goals / Non-Goals

**Goals:**

- 降低聊天流式输出与知识库筛选的重复渲染成本。
- 消除三份重复的本地日期键实现与收藏归类的写放大。
- 修正空要点与下载取消两个边界缺陷。
- 补齐抽屉、图标按钮、待办弹窗的键盘与屏幕阅读器支持。
- 补上 `category`、`card`、`petEnergy` 的单测，并锁定收藏批量落库行为。

**Non-Goals:**

- 不引入虚拟列表、Worker 或新的状态/缓存库。
- 不改变知识卡、收藏、待办的数据结构。
- 不调整现有视觉样式与交互流程。

## Decisions

### 1. 消息级 memo + 稳定回调

`ChatMessageItem` 用 `React.memo` 包裹，`Rich` 拆成独立 memo 组件。`ChatPage` 中传给消息项的 `retry/acceptMemory/dismissMemory` 改为 `useCallback`，保证引用稳定。聊天 store 在追加 chunk 时用 `map` 替换目标消息，其余消息对象引用不变，因此 memo 能真正命中。流式消息自身的 Markdown 仍需随文本重解析，这是增量输出的固有成本。

### 2. 知识库派生列表 useMemo

`visibleItems`、`uiCards`、`visibleCards`、`pending` 用 `useMemo` 缓存，依赖为 `readingItems / cards / filter / query / savedBaseFilter / baseFilter`。`savedBaseCount`、`baseCount` 仍在渲染期调用，但只做一次浅过滤，不建新数组。

### 3. openItem 只依赖 reset

`useAsk` 返回对象每次渲染都是新引用；`openItem` 改为解构 `const resetAsk = itemAsk.reset` 后以 `[resetAsk, openUrl]` 为依赖。`reset` 已是 `useCallback`，引用稳定。

### 4. 日期键统一到 activity

`lib/activity.ts` 的 `dayKey(value?: Date | number)` 作为唯一实现。`persona.ts` 删除本地 `dayKey`，改为 `export { dayKey } from './activity'` 保持 `persona.test` 等现有导入不变（签名从 `(ts: number)` 放宽为可选参数，兼容）。`todo.ts` 删除 `pad` 与 `todayKey` 实现，改为 `export const todayKey = dayKey` 的包装函数，保留默认参数语义。

### 5. 收藏归类批末落库

`classifyFavorites` 的 worker 只更新内存 `cache` 并触发 `onProgress`；`Promise.all` 结束后，若本轮有新结果则执行一次 `db.kv.put`。失败（`classifyCategory` 返回 `null`）仍不写入，保持 P1 的可重试语义。测试补充「多条新收藏只写一次」。

### 6. 空正文要点

`buildCard` 的要点回退改为：`points.length ? points : (clip(body, 40) ? [clip(body, 40)] : [])`。`toUiCard` 已用 `c.points[0] || '（看山还没提炼出结论）'` 兜底，空数组安全。

### 7. 下载延迟释放

`downloadJson` 在 `a.click()` 后用 `setTimeout(() => URL.revokeObjectURL(url), 1000)` 释放，并把 `<a>` 设为不可见后挂到 `document.body` 再点击/移除，兼容 Firefox 等需要节点在文档中的环境。

### 8. 可访问性

- `DetailDrawer`：`useRef` 指向 `<aside>`，打开时记录 `document.activeElement` 并聚焦抽屉内第一个可聚焦元素；`keydown` 处理 Tab 循环与 Esc；关闭/卸载时归还焦点。
- `CardGrid`：图标按钮补 `aria-label="问问看山"`。
- `TodoManagerModal`：`useEffect` 监听 `Escape` 调 `onClose`；标题输入框的 `onKeyDown` 在 Esc 分支 `stopPropagation()`，只退出编辑。

### 9. 测试

新增 `category.test.ts`（成功/低置信度→inbox/非法 id→inbox/异常→null、`baseNameOf` 兜底）、`card.test.ts`（`toPoints` 去 Markdown、空正文要点为空、`buildCard` 结论与来源）、`petEnergy.test.ts`（衰减结算、喂食上限与能量不足、`energyLeft`）。`favorites.test.ts` 增加写次数断言。`migrate.test.ts` 已存在，无需新增。

## Risks / Trade-offs

- [memo 依赖 store 保持对象引用] → 现有 chunk 更新已是 `map` 替换单条，若未来改写为整表重建，memo 会自动失效但不产生错误。
- [焦点陷阱影响鼠标操作] → 仅在 `keydown Tab` 时拦截，不劫持鼠标点击。
- [延迟 revoke 的计时器] → 1 秒内重复导出只会短暂多占内存，无功能影响。

## Migration Plan

1. 纯逻辑与测试先行（activity/persona/todo/favorites/card/backup + 新单测）。
2. 再做渲染层 memo/useMemo 与可访问性。
3. 最后跑 `npm run check` 与浏览器回归，更新审查清单状态。
4. 无数据迁移，回滚只需回退代码。
