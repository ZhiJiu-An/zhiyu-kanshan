# Design

## Context

- 正式打包配置是 `electron-builder.yml`（`appId: com.kanshan.zhiyu`，`productName: 看山知隅`，AppImage 之外的 mac/win 资源通过 `extraResources` 带入 fixtures、icon 与 `zhihu-cli`）。
- 打包后密钥只从 `process.resourcesPath/.env`、`userData/.env` 等位置读取；当前产物 Resources 中没有 `.env`，所以安装后没有任何 Key。
- 备份读写已有完整实现：`parseBackup` 解析、`applyBackup(payload, 'merge' | 'replace')` 落库、`prefs` 由 `Workspace` 的 `onImport` 用 `migrate()` 合并。备份格式为 `kanshan-backup` v5。
- `Workspace` 启动时依次执行 `migrateLegacyKnowledge()` 与 `loadCards/loadReadingItems/loadVisits/loadTodos`，种子导入可以插在这两步之间。
- 主进程已有 `process.env.KS_USER_DATA` 覆盖 userData 的先例；单实例锁依赖 userData 路径，正式包与 test 包若共用目录会互相拉起对方窗口。
- `tools/zhihu-cli` 下 Windows 二进制是 x64，mac 二进制只有 arm64，因此 Windows 可以打 x64，mac 只能打 arm64。

## Goals / Non-Goals

**Goals:**

- 只通过 test 专用构建配置产出预置包，正式包配置与行为完全不变。
- 安装后无需手工配置即可使用 LLM 与知乎接口，并能看到一份可用的知识资产。
- test 包与正式包在同一台机器上互不干扰，名称一眼可辨。
- 产物可以按清单核对，构建失败时错误信息明确。

**Non-Goals:**

- 不改变正式包的密钥分发方式；不引入自动更新、签名或公证。
- 不为 macOS 打 x64 / universal 包（zhihu-cli 无对应二进制）。
- 不把备份数据或密钥提交进版本库。
- 不修改种子数据的业务含义，也不做数据脱敏改写。

## Decisions

### 1. 独立的 `electron-builder.test.yml`，用 `extends` 复用正式配置

test 配置以 `extends: ./electron-builder.yml` 继承基础字段，只覆盖身份与资源：

- `appId: com.kanshan.zhiyu.test`
- `productName: 看山知隅_t`，并写入 `extraMetadata.productName`，让 Electron 的 `app.getName()` 与 `userData` 目录也随之变为「看山知隅_t」，从而与正式版隔离。
- `mac.artifactName` / `win.artifactName` 显式包含 `test`。
- `mac.extraResources` / `win.extraResources` 在继承结果上补充 `.env` 与 `seed/`。

electron-builder 的配置合并是 `deepAssign`，数组字段会被整体替换而不是追加，因此 test 配置需要重复列出各平台原有的三条 `extraResources` 再追加两条，不能假设数组会自动合并。

*备选方案：* 用 CLI `-c.*` 覆盖全部字段——数组与嵌套对象难以覆盖，且无法表达 `extraMetadata`，放弃；直接改正式配置——会污染正式包，放弃。

### 2. `.env` 直接以文件形式进入 Resources

`extraResources` 使用 `from: .env, to: .env`，与运行时读取位置 `process.resourcesPath/.env` 对齐，无需改密钥加载逻辑。根目录 `.env` 已在 `.gitignore` 中，密钥只在构建机本地存在。

新增 `scripts/check-test-assets.mjs` 作为打包前置检查：确认 `.env` 存在且包含 LLM Key（`LLM_API_KEY` / `DEEPSEEK_API_KEY`）与 `ZHIHU_ACCESS_SECRET`，确认种子备份文件存在；缺任何一项时以非零码退出并打印缺失项。npm 脚本按 `check → build → electron-builder --config electron-builder.test.yml` 串联。

*备选方案：* 把 Key 写进仓库配置文件——密钥进 git 历史，放弃。

### 3. 种子备份放本地目录，不进版本库

用户提供的 `kanshan-backup-20261201.json` 含有个人知识卡与对话，复制到 `data/test-seed/kanshan-backup.json` 并加入 `.gitignore`。test 配置把它映射为 `Resources/seed/kanshan-backup.json`。仓库里只保留读取逻辑，不保留具体数据。

### 4. 种子导入：主进程读文件，渲染层判空导入

- 主进程新增 IPC `seed:read`：从 `process.resourcesPath/seed/kanshan-backup.json` 读取并解析，文件不存在或解析失败时返回 `null`，不影响正式包与开发环境。
- preload 暴露 `readSeedBackup()`，`Api` 类型自动同步（preload 的 `api` 对象即类型来源）。
- 渲染层新增 `lib/seed.ts` 的 `applySeedBackup()`：
  1. 读取种子文件，为空直接返回 `null`；
  2. 读 `db.kv` 标记 `testSeedApplied`，已存在则返回 `null`；
  3. 检查 `db.cards` 与 `db.readingItems` 是否都为空，非空说明用户已有数据，直接写标记并返回 `null`；
  4. 用现有 `parseBackup` + `applyBackup(payload, 'merge')` 导入，成功后写入 `testSeedApplied` 标记并返回 `prefs`。
- `Workspace` 启动流程改为先 `applySeedBackup()`，拿到 `prefs` 时按 `onImport` 同样的方式 `setS(migrate(prefs))`，再执行原有的 `migrateLegacyKnowledge()` 与四张表加载。
- `testSeedApplied` 不在备份 kv 白名单内，因此不会被导出/导入，也不会被「清空本地数据」清掉；清空数据后不会再次灌入，符合规格。

*备选方案：* 渲染层直接 `fetch` Resources 文件——需要额外的自定义协议或 `file://` 访问，且无打包路径语义，放弃。

### 5. 平台与脚本

- `pack:test:mac`：`--mac --arm64`，输出 DMG。
- `pack:test:win`：`--win --x64`，输出 NSIS 安装程序（zhihu-cli.exe 本身是 x64）。
- 两者共用 `electron-builder.test.yml`，产物名带 `test`，不覆盖 `release/` 里已有的正式包。

## Risks / Trade-offs

- [test 安装包内明文密钥可被解包读取] → 仅用于内部测试分发，正式配置不含 `.env`；文档与检查脚本中明确该边界。
- [漏掉 `extraMetadata.productName` 时 userData 仍与正式版共用，可能触发单实例锁互踢] → 产物核对项里增加检查 `app.asar` 内 `package.json` 的 `productName`，并在启动验收时确认数据目录独立。
- [`extends` 对数组的替换语义导致资源缺失] → test 配置显式列全各平台 `extraResources`，核对资源目录时逐项检查 fixtures / icon / zhihu-cli / `.env` / seed。
- [备份来自旧版本，未来备份格式升级后种子可能解析失败] → `parseBackup` 已有版本校验，失败时 `applySeedBackup` 静默返回 `null`，不阻塞启动；构建前的检查脚本可先做一次解析自检。
- [Windows x64 与 arm64 产物命名冲突] → 产物名包含架构或统一由 `artifactName` 生成，核对时以架构后缀区分。

## Migration Plan

- 正式包不受影响，无需迁移。
- 部署：本机执行 `pack:test:mac`、`pack:test:win`，把两份带 `test` 的产物交给验收；如需回滚，删除 test 配置、检查脚本与新增 IPC 即可，渲染层种子逻辑在无种子文件时等价于空操作。
- 旧 test 安装包与正式包共存时会各自升级/覆盖，不涉及用户数据迁移。

## Open Questions

（无）
