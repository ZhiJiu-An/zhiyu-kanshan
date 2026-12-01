# Tasks

## 1. 共享契约与布局常量

- [x] 1.1 新增 `src/shared/petLayout.ts`，导出三档窗口尺寸、`AVATAR_W`、`SIDE_PAD`、`BOTTOM_PAD`；主进程与 `PetApp` 改为引用同一模块，渲染层用根节点 CSS 变量下发；验证 `npm run typecheck` 通过且浮宠待机尺寸仍为 214×244
- [x] 1.2 扩展 `src/main/config.ts` 与 `src/shared/contracts.ts`：`AppConfig.petPos`、`PetConfig.mutedUntil`、`PetConfig.quietHours`、`reminders` 改为 `high | low | off`；`ConfigPatch` 同步校验但排除 `petPos`；验证旧配置能加载且 `npm run typecheck` 通过
- [x] 1.3 抽出 `normalizePetConfig()` 纯函数处理旧值（`reminders` 字符串归一、缺省 `quietHours`/`mutedUntil`），新增 `normalizePetConfig.test.ts` 覆盖旧值与缺省；验证 `npm run test` 通过
- [x] 1.4 新增 `src/shared/petSkins.ts` 存放皮肤序号与标签，设置页、伙伴页衣橱与右键菜单共用；验证 `npm run typecheck` 通过且衣橱标签与改动前一致

## 2. 窗口壳：位置、多屏与锚定

- [x] 2.1 实现 `setPetPosition()` 与启动还原：按形象底部中点读 `petPos`，用 `getDisplayMatching` 找显示器并夹回工作区；验证拖到左上角后重启仍在该位置
- [x] 2.2 订阅 `display-metrics-changed / display-added / display-removed`，重新夹取当前位置；验证断开副屏后浮宠回到主屏工作区且完整可见
- [x] 2.3 重写缩放锚定：按形象中心与显示器中心判断左右半区，右半区固定右边缘、左半区固定左边缘，缩放后夹回并在必要时翻转；`pet:resize` 改为 `invoke` 返回 `{ side }`，`PetApp` 按 `side` 切换对齐类；验证打开/收起气泡时形象屏幕位置不变
- [x] 2.4 拖拽循环改为 `requestAnimationFrame`，拖动期间挂起 resize，`dragEnd` 夹回并写入 `petPos`，增加 30 秒看门狗与 `blur` 兜底；验证窗口外松手后循环停止且 CPU 回落

## 3. 设置一致性与静音语义

- [x] 3.1 `tray.ts` 改为从当前 `pet` 配置重建菜单，点击项写配置并广播 `configChanged` 后重建；验证托盘勾选与设置页、右键菜单三方一致
- [x] 3.2 「安静 30 分钟」只写 `mutedUntil`，有效静音按 `muted || now < mutedUntil` 计算，删除原来的回写定时器；验证设置后重启，到期前仍静音、到期后自动恢复
- [x] 3.3 右键菜单补充换肤、减少动效、提醒频率子菜单，并读取实时配置；验证从右键修改后设置页同步、托盘状态同步
- [x] 3.4 设置页增加安静时段（开关 + 起止时间）与提醒频率新文案，读取/写入新字段；验证保存后浮宠在时段内不主动冒泡、点击仍可互动
- [x] 3.5 更新 `PetConfig` 注释与设置页文案：静音描述改为「降低打扰」而不是「关闭声音」；验证文案与实际行为一致

## 4. 陪伴节奏

- [x] 4.1 新增 `petRhythm.ts`：本地日期计数、`high 3 次/24h`、`low 1 次/24h`、最小间隔（3h / 8h）、安静时段跨午夜判断；新增 `petRhythm.test.ts` 覆盖跨天、跨午夜与配额耗尽；验证 `npm run test` 通过
- [x] 4.2 用 `petRhythm` 替换现有 45 分钟 / 8 分钟调度，`off` 不排程，初始 15 秒 teaser 计入配额；验证把频率设为高频后 24 小时内主动冒泡不超过 3 次
- [x] 4.3 新增 `usePausableTimeout`，teaser、list、msg 的自动收起改用它，气泡 `onPointerEnter/Leave` 暂停与恢复，切换 stage 与卸载时清理；验证悬停超过原倒计时后气泡仍在
- [x] 4.4 `petFeed.pickNext` 返回 `{ item, reason? }`：优先人格锚点知识库、其次最近收卡最多的知识库、不匹配时省略；新增 `petFeed.test.ts` 覆盖三种分支；验证 `npm run test` 通过
- [x] 4.5 新增 kv `petPrefs.disliked`，气泡提供「不喜欢」，`pickNext` 过滤该 id 并给来源 7 天冷却；新增过滤单测，验证重启后仍不出现已屏蔽内容
- [x] 4.6 把安静时段判断接入调度与点击分流，确认安静时段只拦截主动冒泡；验证时段内点击形象仍弹出互动气泡

## 5. 存在感与成长反馈

- [x] 5.1 待机微动作（轻摆、张望、轻跳）用随机类名 + CSS 实现，气泡打开、拖拽、non-idle 状态下不触发，`reduced` 时禁用；验证减少动效开启后无位移
- [x] 5.2 拖拽时加悬空态、松手播放一次落地回弹，`reduced` 时直接复位；验证拖动与松手视觉连贯且不遮挡点击
- [x] 5.3 `PetApp` 订阅 `onStoreDirty` 重载能量，抽出 `shouldCelebrate(celebrated, current)` 并加单测，庆祝后写 `petCelebratedLevel`，首次运行只记不播；验证从主窗口收卡升级时浮宠庆祝一次、重开不重播
- [x] 5.4 新增派生 `mood: 'normal' | 'hungry'`（`satiety <= 2`），在回到 idle、窗口可见、收到 `storeDirty` 时重载能量；验证低饱食只有视觉变化、无催促文案，喂食后恢复
- [x] 5.5 为升级光环与饥饿姿态补充 `reduced` 分支与 `aria-live` 文案；验证开启减少动效时只保留静态等级文案

## 6. 集成验证

- [x] 6.1 运行 `npm run typecheck`，确认主进程、preload、渲染层类型全部通过
- [x] 6.2 运行 `npm run test`，确认新增的 `normalizePetConfig`、`petRhythm`、`petFeed`、`shouldCelebrate` 用例全部通过
- [x] 6.3 运行 `npm run verify:persona`，确认人格计算与缓存行为未受影响
- [x] 6.4 运行 `openspec validate polish-desktop-pet --strict`，确认 delta 规格无警告
- [ ] 6.5 手动走查矩阵：屏幕四角开合气泡、100%/125%/200% 缩放、双显示器、拖动越界、重启还原、托盘/设置/右键三方同步、安静 30 分钟跨重启、每日配额、悬停暂停、不喜欢、主窗口收卡升级、低饱食、减少动效、键盘触发形象，逐项记录结果

## Workflow follow-up

- 评审通过后归档该 change。
- 归档后确认 `kanshan-companion` 主规格已合入 MODIFIED / ADDED / REMOVED 内容。
