# Design

## Context

现状与约束（动机见 [proposal.md](proposal.md)）：

- 浮宠是独立透明 `BrowserWindow`，尺寸由主进程按 `idle 214×244 / compact 380×330 / bubble 380×486` 三档设置；缩放时只固定右下角，渲染层形象水平居中，所以 214→380 时形象左移约 83px。
- 窗口位置不落盘，启动时用 `getPrimaryDisplay()` 定位到右下角；没有显示器变化处理。
- `PetConfig` 只有 `feed / energy / skin / quiet / muted / reminders / reduced`；`ConfigPatch` 用 zod 校验，渲染层可改这些字段。
- `PetApp` 用 `setTimeout` 管理自动收起、提醒与「安静 30 分钟」；「安静 30 分钟」先写 `muted: true` 再靠定时器改回，进程退出后无法恢复。
- `notifySaved` 会由主进程广播 `storeDirty`，preload 已暴露 `onStoreDirty`，但 `PetApp` 没有订阅，因此从主窗口收卡时浮宠不知道等级变化。
- `PetState` 是共享联合类型 `idle | thinking | sharing | waiting | eating | growing | sleeping`。
- 校验命令：`npm run typecheck`、`npm run test`、`npm run verify:persona`。

## Goals / Non-Goals

**Goals:**

- 形象在屏幕上的位置与尺寸在气泡开合、拖拽、重启、换屏后都稳定可预期。
- 配置只有一个真相源：托盘、右键菜单、设置页、浮宠行为读同一份 `pet` 配置。
- 静音、提醒频率、安静时段有明确且可恢复的语义。
- 陪伴反馈（升级、低饱食、推荐理由）由真实数据驱动，不引入新依赖。
- 保持现有规格中的形象双端一致、12px 字号、减少动效与可访问性约束。

**Non-Goals:**

- 不新增美术资源、音频或 Rive/spritesheet。
- 不改人格计算、人格缓存与知识卡数据模型。
- 不做气泡 inline style 的全量 CSS 重构。
- 不用 LLM 生成推荐理由。

## Decisions

### D1. 位置以「形象底部中点」持久化，放在配置根级

`petPos: { x, y } | null` 加到 `AppConfig` 根级，坐标是形象底部中点的屏幕 DIP 坐标，不带窗口尺寸信息，因此与当前气泡档位无关。只有主进程写：新增 `setPetPosition()` 直接读写配置文件；`ConfigPatch` 保持现状，不暴露位置给渲染层。

替代方案：塞进 `PetConfig` 会随 `configChanged` 下发并允许渲染层改写；单独 JSON 文件要多一套读写与容错。根级字段最省事且不污染渲染契约。

### D2. 布局常量共享，锚定边随屏幕半区翻转

新增 `src/shared/petLayout.ts` 导出 `PET_SIZES`、`AVATAR_W=168`、`SIDE_PAD=23`、`BOTTOM_PAD`；`PetApp` 把它们写成根节点 CSS 变量，主进程用同一组常量算锚点。渲染层按 `side` 切换 `align-items: flex-end / flex-start`。

主进程缩放规则：

- `side = 'right'`：窗口右边缘固定，宽度增加向左长；`side = 'left'`：左边缘固定，向右长。
- 形象底部中点 = 窗口 `x + SIDE_PAD + AVATAR_W/2`（左）或 `x + width - SIDE_PAD - AVATAR_W/2`（右），`y = 窗口 y + height - BOTTOM_PAD`。
- 缩放后若窗口超出工作区，先平移夹回；夹回后再判断是否会遮住形象，必要时翻转到另一侧。
- `pet:resize` 从 `send` 改为 `invoke`，返回 `{ side }`，渲染层据此设置对齐类，避免两边各算一次。

替代方案：只把窗口 x 按宽度差补偿（形象居中保持不变）。改动更小，但窗口贴近屏幕边缘时气泡仍会出界，且无法决定气泡朝哪边展开，故不采用。

### D3. 拖拽用 rAF 轮询，拖动期间不缩放

保留主进程权威：`dragStart` 记录光标与窗口原点，拖动循环改用 `requestAnimationFrame` 读 `screen.getCursorScreenPoint()` 求增量并 `setPosition`；`dragEnd` 停止循环、夹回工作区、写入 `petPos`。增加 30 秒看门狗与 `blur` 兜底，防止在窗口外松手导致循环常驻。拖动期间忽略 `pet:resize`，松手后若档位有变化再补一次。

替代方案：渲染层每次 `pointermove` 发屏幕坐标。跨进程频率高且抖动，不如主进程按帧读取稳定；固定 16ms `setInterval` 与 120Hz 屏幕不同步。

### D4. 托盘菜单每次从配置重建

`tray.ts` 暴露 `rebuildTrayMenu()`，菜单项 `checked` 读 `pet.quiet / pet.muted`，点击后 `saveConfig` 并广播 `configChanged`，同时重建菜单。右键菜单本来按需创建，天然拿到最新配置。

替代方案：持有 `MenuItem` 引用改 `checked`。macOS 上已弹出的菜单不会即时重绘，且状态源仍分散，重建更可靠。

### D5. 「安静 30 分钟」只写到期时间戳

`PetConfig` 增加 `mutedUntil: number | null`。右键「安静 30 分钟」写 `mutedUntil = Date.now() + 30min`，不动 `muted`。有效静音 = `muted || Date.now() < mutedUntil`；到点后由提醒调度重新计算，重启后过期时间戳自然失效。

替代方案：保留 `setTimeout` 回写 `muted`。进程退出后定时器消失，配置永久静音，正是当前 bug。

### D6. 每日配额 + 最小间隔，计数持久化

`PetConfig.reminders` 取值改为 `high | low | off`（旧值加载时归一：默认映射到 `low`）。用 kv 存 `petRhythm: { date, count }`：主动冒泡前检查本地日期与计数，`high` 上限 3 次/24h、`low` 上限 1 次/24h，并叠加最小间隔（high 3 小时、low 8 小时）。初始 15 秒的待机 teaser 也算一次主动冒泡。点击触发的互动不计入配额。

替代方案：只调 `setInterval` 间隔。当前「每天三次」实际 8 分钟一次，语义与文案对不上，且重启后无记忆。

### D7. 自动收起改为可暂停计时器

新增 `usePausableTimeout`：记录总时长与已用时间，`pause()` 保存剩余毫秒，`resume()` 重新计时。teaser、list、msg 的自动收起全部改用它；气泡 `onPointerEnter` 暂停、`onPointerLeave` 恢复。`stage` 切换与组件卸载时清理。

替代方案：CSS `animation-play-state`。只能暂停视觉进度，无法阻止 JS 的 stage 重置，达不到「不打断阅读」。

### D8. 饥饿是「情绪」而不是「状态」

`PetState` 保持不变；新增派生 `mood: 'normal' | 'hungry'`，由 `energy.satiety <= 2` 计算，挂到根节点类名上，只影响颜色饱和度、呼吸速度与姿态，不出现催促文案。`PetApp` 在以下时机重载能量：回到 `idle`、窗口重新可见、收到 `storeDirty`。

替代方案：给 `PetState` 加 `hungry`。活动状态与生理状态正交，混进一个枚举会让「边思考边饿」无法表达。

### D9. 升级庆祝由 `storeDirty` 驱动，按等级去重

`PetApp` 订阅 `window.api.onStoreDirty`，重新 `loadEnergy()` 并与 kv 中 `petCelebratedLevel` 比较；更高才播庆祝，播完写回。首次运行把当前等级写入、不庆祝，避免老用户升级后被补播。庆祝复用 `growing` 状态 + 一次性光环覆盖层，2.4 秒后回 `idle`。

替代方案：只在浮宠内收卡时判断。主窗口收卡同样涨等级，会造成两端不一致。

### D10. 推荐理由按「匹配才显示」派生

`petFeed.pickNext` 返回值扩展为 `{ item, reason?: string }`。优先取主人格锚点对应的知识库与一句人格文案；若内容不属于该库，则看最近知识卡最集中的知识库；都不匹配时不返回 `reason`，预览只显示标题。理由只做模板拼接，不调用模型。

替代方案：LLM 生成一句话理由。成本和延迟都不适合一个 30 秒级的轻提示。

### D11. 负反馈存 kv 屏蔽表，只作用于主动冒泡

kv 增加 `petPrefs.disliked = { ids: string[], sources: { key: string, at: number }[] }`。点「不喜欢」记 id 并给来源加 7 天冷却；`pickNext` 过滤该 id，并对冷却中的来源降权。用户主动搜索或打开详情的内容不受影响。

替代方案：只存内存。重启即忘，负反馈没有意义。

### D12. 皮肤标签进共享模块

把皮肤序号与标签从伙伴页提到 `src/shared/petSkins.ts`，设置页、伙伴页衣橱、右键菜单共用，避免主进程为了菜单再维护一份。

## Risks / Trade-offs

- **DPI 与多屏坐标**：Electron `screen` 用 DIP，但不同缩放比例下取整会有 1px 级误差 → 锚定使用整数取整，边缘测试覆盖 100%/125%/200% 和副屏。
- **布局常量与 CSS 漂移**：主进程与 CSS 各写一份尺寸会失配 → 统一从 `shared/petLayout.ts` 通过 CSS 变量下发，主进程只读同一模块。
- **拖动与缩放竞态**：拖动中收到 resize 会让锚点错乱 → 拖动期间挂起 resize，`dragEnd` 后补一次。
- **rAF 循环泄漏**：窗口外松手收不到 `dragEnd` → 30 秒看门狗 + `blur` 兜底停止。
- **托盘重建递归**：重建菜单本身不应写配置 → 只有点击回调写配置，重建是纯读。
- **重复庆祝**：自身收卡会触发 `storeDirty` 回环 → `celebratedLevel` 持久化 + 窗口内 `celebrating` 标记双保险。
- **配额跨天/改系统时间**：按本地日期存 `{date,count}`，日期变化即重置；时间回拨只可能少冒泡，不会多冒泡。
- **安静时段跨午夜**：`start > end` 时按「或」判断（`now >= start || now < end`）。
- **过度过滤**：来源冷却 7 天且只作用于主动推荐，避免用户点一次「不喜欢」后内容枯竭。
- **新增设置项**：安静时段需要设置页 UI，属于本变更范围；不做会导致规格无法被用户触发。

## Migration Plan

- `loadConfig` 合并默认值：`petPos: null`、`pet.mutedUntil: null`、`pet.quietHours: { enabled: false, start: '23:00', end: '08:00' }`；`pet.reminders` 旧值归一为 `high | low | off`。旧配置文件无需手工迁移。
- `ConfigPatch` 的 zod 扩展 `mutedUntil`、`quietHours`、`reminders` 枚举；`petPos` 不加入。
- 数据库无 schema 变更；新增 kv 键缺失时按默认处理。
- 回滚：旧版本会忽略新增字段；`petPos` 留在配置里无副作用；移除代码即可恢复旧行为。
