# Spec Delta

## Purpose

定义看山知隅 test 安装包的构建与运行契约：独立的应用身份、开箱可用的密钥与示例数据，以及可核对的安装产物，让验收人员无需手工配置即可分辨并使用 test 版本。

## ADDED Requirements

### Requirement: Test 安装包使用独立身份

test 安装包 SHALL 使用应用名「看山知隅_t」与独立的 appId `com.kanshan.zhiyu.test`，其用户数据目录 MUST 与正式包隔离，两者可同时安装且互不覆盖数据与卸载信息。

#### Scenario: 安装后显示独立名称

- **WHEN** 用户安装并打开 test 安装包
- **THEN** 应用菜单、程序坞 / 开始菜单与安装目录中显示的名称均为「看山知隅_t」

#### Scenario: 与正式版并存

- **WHEN** 同一台机器已安装正式版，再安装 test 版本
- **THEN** 两个应用可分别启动，各自读写独立的用户数据目录，卸载其一时不影响另一方的数据

#### Scenario: 产物名称可分辨

- **WHEN** 构建 test 安装包完成
- **THEN** 产物文件名包含 `test`，macOS 为 DMG、Windows 为 NSIS 安装程序，不会与正式包文件名冲突

### Requirement: Test 安装包预置可用密钥

test 安装包 SHALL 在打包时把构建机上的 `.env` 放入应用资源目录，使安装后 LLM（DeepSeek）与知乎接口无需手工填 Key 即可使用；正式包 MUST NOT 包含该文件。

#### Scenario: 安装后密钥已生效

- **WHEN** 用户在全新机器上安装并打开 test 版本
- **THEN** 设置页显示 LLM 与知乎密钥已配置，发起直答与知乎搜索不提示缺少 Key

#### Scenario: 正式包不受影响

- **WHEN** 使用正式构建配置打包
- **THEN** 应用资源目录中没有 `.env`，正式包行为与本次改动前一致

#### Scenario: 缺少密钥时构建失败

- **WHEN** 构建机缺少 `.env` 或其中缺少必需的 LLM / 知乎 Key
- **THEN** test 构建在打包前即失败并明确提示缺失项，不产出不可用的安装包

### Requirement: Test 安装包首次启动预置示例数据

test 安装包 SHALL 内置一份备份数据；首次启动且本地数据为空时，自动导入该备份的知识卡、收藏、打卡、对话与偏好，导入完成后 MUST NOT 重复导入。

#### Scenario: 首次启动自动导入

- **WHEN** 用户首次打开 test 版本，本地知识卡与收藏均为空
- **THEN** 应用自动导入内置备份，知识库、收藏文章、打卡记录、对话与伙伴数据均可在对应页面看到

#### Scenario: 不覆盖已有数据

- **WHEN** 用户已有本地数据后再次打开 test 版本
- **THEN** 应用不再执行种子导入，用户现有数据保持不变

#### Scenario: 用户清空数据后不重复灌入

- **WHEN** 用户导入备份完成后清空知识卡或收藏
- **THEN** 应用不会再次自动导入内置备份

#### Scenario: 正式包没有种子数据

- **WHEN** 使用正式构建配置打包，或应用资源目录中没有内置备份文件
- **THEN** 启动流程不执行种子导入，正式包首次启动仍为空库

### Requirement: Test 产物需通过完整性核对

test 产物 SHALL 覆盖 macOS 与 Windows 两个平台，并在交付前核对应用资源、密钥、种子数据、应用名称与架构。

#### Scenario: 核对 macOS 产物

- **WHEN** 构建 macOS test 产物
- **THEN** 产物为 arm64 DMG，挂载后应用名为「看山知隅_t」，资源目录包含 `.env`、`seed/kanshan-backup.json`、fixtures 与 zhihu-cli

#### Scenario: 核对 Windows 产物

- **WHEN** 构建 Windows test 产物
- **THEN** 产物为 x64 NSIS 安装程序，安装后资源目录包含 `.env`、`seed/kanshan-backup.json`、fixtures 与 zhihu-cli.exe
