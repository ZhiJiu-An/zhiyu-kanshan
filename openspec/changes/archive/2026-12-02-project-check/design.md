# Design

## Context

- 主窗口页面由 `Workspace.tsx` 内的 `page` 状态驱动，取值来自 `workspaceStore.ts` 的 `Page`；侧栏 `components/Sidebar.tsx` 负责入口，`go()` 切页时会清空 `settingsTab`。
- 设置页已有四个标签（伙伴 / 个人 / 知乎 / 模型），模型连通性测试由 `SettingsPage` 调 `window.api.testLlm` 完成。
- 本地数据：`db/index.ts` 的 Dexie 实例（`kanshan-zhiyu`，v6）；偏好存 localStorage `kanshan-v1`；主进程配置与密钥通过 `window.api.getConfig` 读取。
- 备份与清理已有现成实现（`lib/backup.ts` 的 `collectBackup` / `downloadJson` / `clearLocalData`），检查页只调用导出，不自行拼装备份。
- 约束：不改数据库 schema、不加 IPC 通道、不引入新依赖、不自动写数据。动机见 proposal.md。

## Goals / Non-Goals

**Goals:**

- 一个可反复运行、结果可读的自检页，覆盖本地数据、偏好、账号与模型配置、使用记录、桌宠状态。
- 检查逻辑与渲染分离，检查规则可在单测中直接验证，不依赖真实 IndexedDB。
- 每条问题都有明确修复路径：能跳设置就跳设置，需要人工操作就写清步骤。

**Non-Goals:**

- 不做自动修复：不代删脏数据、不重置配置、不重建数据库。
- 不做运行时后台监控或定时自检；只在用户点击时运行。
- 不做真实网络连通性探测（沿用设置页的「测试连接」）。
- 不把检查结果持久化或上报。

## Decisions

### 1. 独立页面而非设置页第五个标签

新增 `Page = 'check'` 与 `pages/CheckPage.tsx`，侧栏单独入口。理由：检查页是只读诊断，设置页是写入配置；混在一起容易误触，且检查结果需要跨页跳转（模型、知乎、个人设置）。备选方案「设置页加标签」改动更小，但会让 `SettingsPage` 同时承担读写两种职责，也让「检查项目」入口不够显眼。

### 2. 检查规则做成纯函数模块

新增 `lib/healthCheck.ts`，导出纯函数：输入为已读取的数据快照（各表计数与异常样本、偏好解析结果、配置对象、桌宠可见性），输出 `HealthItem[]`。页面负责采集输入与渲染，规则模块只做判定。理由：Dexie 与 `window.api` 在单测里不可用，纯函数可以直接构造输入覆盖各分级；后续新增检查项只改一个文件。

数据采集层单独放在 `lib/healthCollect.ts`：用 `Promise.allSettled` 并行读取，每项失败转成该检查项的失败输入，不让一个异常拖垮全部检查。

### 3. 只读访问，按需最小读取

- 表统计用 `db.<table>.count()`；字段异常用 `toCollection().limit(N).toArray()` 抽样，最多取 200 条/表，避免大数据量时把整库读进内存。
- 偏好只读 `localStorage.getItem('kanshan-v1')`，由规则模块判断是否存在、能否 `JSON.parse`、`schemaVersion` 是否小于 `defaults.schemaVersion`。
- 配置与桌宠状态复用 `window.api.getConfig()` / `petVisible()`；Key 只判断「可解析/不可解析」，不把密钥值写进结果文案。
- 明确不调用 `testLlm`、`quota` 之外的业务接口，不写 `kv` 缓存。

### 4. 结果模型与排序

```ts
type CheckLevel = 'pass' | 'warn' | 'fail'
interface HealthItem {
  id: string            // 'indexeddb' | 'prefs' | 'llm' | 'zhihu' | 'usage' | 'pet'
  title: string
  level: CheckLevel
  detail: string        // 一句话结论，可含数量
  fix?: { hint: string; action?: 'settings:model' | 'settings:zhihu' | 'settings:personal' | 'backup' }
}
```

渲染顺序固定为失败 → 提醒 → 通过；汇总区显示三类数量与本次检查时间。`action` 只是枚举，由页面映射到 `goSettings(tab)` 或导出备份，避免规则模块依赖路由与 React。

### 5. 跨页跳转沿用现有约定

`Workspace` 增加 `goSettings(tab: TabId)`，行为等同现有 `openModelSettings`：设置 `settingsTab` 后切到 `settings` 并关闭移动端侧栏。检查页不自己改全局状态，只接收 `onFix` 回调。

### 6. 异常判定标准集中为常量

「缺必要字段」由 `healthCheck.ts` 内的最小字段表定义（如待读条目需 `url`、待办需 `day`、记忆需 `source`），避免页面与规则各写一套；规则变更只改这一处并在单测里同步。

### 7. 工程检查流程（仓库级）

固定顺序执行，前一步失败仍继续跑完再汇总，输出问题清单与修复顺序：

```bash
npm run typecheck
npm run lint
npm test
openspec validate --specs
```

基线（本次规划前实测）：typecheck 通过、lint 0 error / 115 条既有 warning、测试通过、规格 14/14 通过。判定口径：error 与失败用例为阻断项；既有 warning 只记录数量，不因存量 warning 阻塞；新增 warning 记为待清理项。

## Risks / Trade-offs

- [IndexedDB 打不开时整个 `db` 模块不可用] → 采集层单独 `try { await db.open() }`，失败只把 `indexeddb` 项标为失败，其余项照常读取 `window.api` 与 localStorage。
- [全表扫描拖慢页面] → 只用 `count()` 与限量抽样，单表上限 200 条；检查过程中按项展示运行中状态，避免看起来卡死。
- [误报导致用户恐慌] → 分级从严到宽：能确定数据损坏才判失败；版本落后、浮宠隐藏、模型未配置一律判提醒。
- [跳转会丢失检查结果] → 结果只存在检查页组件内，跳走再返回需重跑；这是可接受的取舍，换取不持久化诊断数据。
- [检查规则与真实数据模型脱节] → 字段表引用 `db` 的实体类型（`TodoItem`、`ReadingItem`、`Memory`），类型检查能在编译期暴露字段改名。
- [工程检查依赖 Node/npm 环境] → 仅作为改动后的验收流程记录在 tasks，不在应用运行时执行。

## Migration Plan

- 无数据迁移：`Page` 值不持久化，新增 `check` 不影响已存偏好与数据库。
- 回滚：移除侧栏入口与页面路由，检查模块与单测可独立删除，不触碰既有表与配置。
- 工程检查作为每次改动后的固定步骤，不涉及线上部署。