# Proposal

## Why

现有 test 安装包与正式包内容一致：不包含 `.env`，安装后没有 DeepSeek / 知乎密钥，首次启动是一个空库，验收时需要人工重新填 Key、导入备份数据。同时 test 包沿用正式包的 appId、应用名与用户数据目录，与正式版共装时会互相干扰，无法快速分辨。

## What Changes

- 新增 test 专用打包配置 `electron-builder.test.yml`，在正式配置基础上：
  - 应用名改为「看山知隅_t」，安装后的应用、快捷方式、DMG 卷名同步使用该名称；
  - appId 改为 `com.kanshan.zhiyu.test`，`userData` 目录随应用名隔离，可与正式版并存；
  - 将本机 `.env` 打包进 `Resources/.env`，使 LLM Key 与知乎 Key 开箱可用；
  - 将指定备份文件打包进 `Resources/seed/kanshan-backup.json`。
- 首次启动自动导入内置备份：数据库为空且从未导入过时，合并备份内容（知识卡、收藏、打卡、对话、成长数据与偏好），之后不再重复导入。
- 新增 test 打包脚本，产出 macOS arm64 DMG 与 Windows x64 NSIS 安装包，文件名带 `test`。
- 核对两份 test 产物的完整性（资源、密钥、种子数据、名称、架构）。

## Capabilities

### New Capabilities

- `test-distribution`: test 安装包的身份隔离、密钥与种子数据预置、构建与产物校验。

### Modified Capabilities

（无，本次不改动既有产品行为规格。）

## Impact

- `electron-builder.test.yml`（新增）、`package.json` 打包脚本、`.gitignore`（新增本地种子目录）。
- `src/main/ipc.ts`、`src/preload/index.ts`、`src/shared/contracts.ts`：新增读取内置种子备份的 IPC。
- `src/renderer/src/app/Workspace.tsx` 或新增 `src/renderer/src/lib/seed.ts`：首次启动导入种子数据。
- `data/test-seed/`：本机打包时放入备份 JSON，不进版本库。
- 发布产物：`release/看山知隅_t-test-…dmg`、`release/看山知隅_t-test-Setup-….exe`。
- 安全边界：密钥只进入 test 包，正式包配置不变；密钥以明文存在于 test 安装包 `Resources/.env` 中，仅用于内部测试分发。
