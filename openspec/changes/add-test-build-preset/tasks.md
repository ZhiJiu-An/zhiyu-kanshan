# Tasks

## 1. 构建配置与预置资源

- [x] 1.1 新增 `scripts/check-test-assets.mjs`，校验根目录 `.env` 含 LLM 与知乎 Key、`data/test-seed/kanshan-backup.json` 存在且为合法 JSON、`format` 为 `kanshan-backup`；验证方式：删掉或改名任一输入后运行脚本应以非零码退出并打印缺失项，补齐后退出码为 0
- [x] 1.2 新增 `electron-builder.test.yml`：`extends: ./electron-builder.yml`，设置 `appId: com.kanshan.zhiyu.test`、`productName: 看山知隅_t`、`extraMetadata.productName: 看山知隅_t`、带 `test` 的 `mac/win.artifactName`，并在两个平台重复列出原有三条 `extraResources` 后追加 `.env` 与 `seed/`；验证方式：`npx electron-builder --config electron-builder.test.yml --dir --mac --arm64` 能完成打包且产物 Resources 含 `.env` 与 `seed/kanshan-backup.json`
- [x] 1.3 在 `package.json` 增加 `pack:test:mac`（`--mac --arm64`）与 `pack:test:win`（`--win --x64`）脚本，串联检查脚本、`npm run build` 与 electron-builder；验证方式：`npm run pack:test:mac` 能跑通并产出带 `test` 的 DMG
- [x] 1.4 把本机备份文件（如 `kanshan-backup-20261201.json`）复制为 `data/test-seed/kanshan-backup.json` 并把该目录加入 `.gitignore`；验证方式：`git status` 中看不到种子文件，构建时 Resources 中出现 `seed/kanshan-backup.json`

## 2. 种子数据导入

- [x] 2.1 在 `src/shared/contracts.ts` 的 `ipc` 增加 `seedBackup` 通道，主进程 `registerIpc` 实现为读取 `process.resourcesPath/seed/kanshan-backup.json`，文件缺失或解析失败返回 `null`；验证方式：新增/复用主进程测试或打包产物中调用该 IPC 返回对象，开发环境返回 `null`
- [x] 2.2 preload 增加 `readSeedBackup()`；验证方式：`npm run check` 通过，且 `Api` 类型在渲染层可用
- [x] 2.3 新增 `src/renderer/src/lib/seed.ts`：按「无种子文件 → 已有 `testSeedApplied` 标记 → 本地已有知识卡/收藏」三种情况跳过，否则用 `parseBackup` + `applyBackup('merge')` 导入并写标记、返回 `prefs`；验证方式：新增 `seed.test.ts`（仿 `backup.test.ts` 的假库）覆盖首次导入、重复调用不导入、已有数据不导入、无种子文件不导入
- [x] 2.4 在 `Workspace` 启动流程接入 `applySeedBackup()`，有 `prefs` 时用 `migrate()` 合并后再执行原有迁移与列表加载；验证方式：`npm run check` 通过，首次启动（带种子文件）后知识库、收藏、对话与伙伴数据可见

## 3. 产物构建与完整性核对

- [x] 3.1 盘点 `release/` 现有 test 产物，记录平台、架构、文件名与资源缺失项，确认 Windows/macOS 是否齐全；验证方式：输出一份包含两份基线包名称、架构与缺失资源的清单
- [x] 3.2 构建 macOS test 包；验证方式：挂载 DMG 后应用名为「看山知隅_t」，`Resources` 含 `.env`、`seed/kanshan-backup.json`、`data`/fixtures、`zhihu-cli`，`Info.plist` 的 `CFBundleIdentifier` 为 `com.kanshan.zhiyu.test`
- [x] 3.3 构建 Windows x64 test 包；验证方式：`release/win-unpacked`（或解包安装程序）中应用名为「看山知隅_t」，`resources` 含 `.env`、`seed/kanshan-backup.json`、fixtures 与 x64 的 `zhihu-cli.exe`
- [x] 3.4 启动验收（至少一端实机）：确认设置页显示 LLM 与知乎 Key 已配置、直答/搜索可用，首次启动自动出现种子数据，清空数据后不再自动灌入，应用名称与用户数据目录与正式版隔离；验证方式：按上述逐项操作并记录结果
- [x] 3.5 运行 `npm run check` 与 `npm run build` 收尾；验证方式：两条命令均通过

## Workflow follow-up

- 实现与核对通过后，按项目评审要求归档 `add-test-build-preset`。
