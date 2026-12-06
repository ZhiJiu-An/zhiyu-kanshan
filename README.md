# 看山·知隅（Kanshan Zhiyu）

> 知乎黑客松 S3「湾区共创季」· 赛道 2「数字伙伴」参赛作品

**一只替你逛知乎的刘看山桌宠**：它把热榜和你关心的话题变成一张**有来源的知识卡**递给你，你点「学到了」它才长大；你学什么，它就长成什么「知识人格」。

| 递卡片 + 直答讲解                      | 学到了 → 归类与成长                        | 知识人格                               |
| ------------------------------- | ---------------------------------- | ---------------------------------- |
| ![](assets/screens/02-card.jpg) | ![](assets/screens/04-learned.jpg) | ![](assets/screens/06-persona.jpg) |

| 发现与问答                                 | 和看山聊天                          |
| ------------------------------------- | ------------------------------ |
| ![](assets/screens/01find_answer.png) | ![](assets/screens/02chat.png) |

## 立即体验

| 方式                   | 链接                                                          |
| -------------------- | ----------------------------------------------------------- |
| 在线体验（免登录）            | <https://kanshan-360573-7-1551721771.sh.run.tcloudbase.com> |
| 桌面版（macOS / Windows） | [GitHub Releases](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases) |
| 测试版本                 | 见下方「下载」                                                       |

## 60 秒体验路径

打开在线链接会自动弹出「60 秒体验看山」（顶栏可重播），全程使用知乎开放平台实时数据：

1. **递卡片**：看山从今天的知乎热榜（30 条）挑一条带给你；
2. **讲解**：知乎直答流式输出「三句话说清楚」，附知乎原文；
3. **学到了**：存成知识卡，DeepSeek 自动归入 8 个知识库之一，看山获得口粮、成长 +1；
4. **知识人格**：选 3 个话题，看山用知乎搜索各读 3 篇并归类，约 3 秒算出 MBTI 风格知识人格，此后用这种口吻说话（不是心理测评，不影响回答内容与来源）。

## 下载

### 测试版（预置密钥）

供评审体验的 test 安装包，预置了演示用的模型与知乎密钥及示例数据；赛后删除密钥，安装包同时下架。

- macOS（Apple Silicon / arm64，DMG）：`kanshan-zhiyu-test-0.1.0-arm64.dmg` · [下载](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases/download/v0.1.0/kanshan-zhiyu-test-0.1.0-arm64.dmg)
- Windows（x64，NSIS）：`kanshan-zhiyu-test-Setup-0.1.0.exe` · [下载](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases/download/v0.1.0/kanshan-zhiyu-test-Setup-0.1.0.exe)

安装包未做代码签名：macOS 首次打开需右键「打开」，Windows 可能提示 SmartScreen，选择「仍要运行」即可。

### 正式版（不含密钥）

- macOS（Apple Silicon / arm64，DMG）：`kanshan-zhiyu-0.1.0-arm64.dmg` · [下载](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases/download/v0.1.0/kanshan-zhiyu-0.1.0-arm64.dmg)
- Windows（x64，NSIS）：`kanshan-zhiyu-Setup-0.1.0.exe` · [下载](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases/download/v0.1.0/kanshan-zhiyu-Setup-0.1.0.exe)

正式版不含任何 API Key 与示例数据，首次启动需在设置页填写自己的模型与知乎密钥，均从 [v0.1.0 Release](https://github.com/ZhiJiu-An/zhiyu-kanshan/releases/tag/v0.1.0) 下载。

## 功能

- **今日工作台**：真实打卡、周历、今日小目标、连续阅读天数
- **发现与问答**：实时热榜、知乎搜索、全网搜索、知乎直答（多轮追问携带上下文），一键沉淀知识卡
- **我的知识**：知识卡按知识库归档，收藏文章优先使用知乎收藏夹分类（不可用时回退自动归类），详情与直答
- **看山伙伴**：桌面宠物（多屏移动与置顶）、皮肤、喂食、共同记忆与知识人格（分页查看）
- **和看山聊天**：带长期记忆，记忆分类可见、可删、可关
- **阅读足迹**：按真实到访与阅读记录生成日历和统计
- **其他**：全局搜索、演示模式、本地设置

## 技术栈

Electron 45 · React 19 · TypeScript · electron-vite / Vite 8 · Zustand · Dexie（IndexedDB）· Tailwind CSS 4 · Vitest

## 目录结构

```
src/main        主进程：窗口、IPC、配置、zhihu-cli 调用、fixtures
src/preload     预加载脚本与渲染层 API 桥接
src/renderer    渲染层：React 页面、store、Dexie 数据库
src/shared      主进程与渲染层共享的类型、契约与桌宠几何计算
resources       应用图标（icon.icns / icon.ico / icon.png）
build           macOS 公证所需的 entitlements
scripts         端到端校验与发版辅助脚本
tests/e2e       Playwright 冒烟测试
openspec        规格与变更记录
data/fixtures   演示模式快照（不入库，见下文）
tools/zhihu-cli 知乎 CLI 二进制（不入库，见下文）
```

## 快速开始

要求 Node.js 22+。

```bash
npm install
cp .env.example .env  # 填写知乎密钥与模型配置
npm run dev        # 启动桌面应用
npm run dev:ui     # 仅启动浏览器预览（Vite）
```

浏览器预览（`dev:ui`）下，热榜 / 搜索 / 额度 / 直答通过 Vite 中间件转调本地 `zhihu-cli`，因此同样需要下文的前置资源与 Access Secret。

浏览器与桌面端的 IndexedDB 按源隔离，数据不会互通。首次打开预览会写入一批示例知识卡、收藏文章、足迹和桌宠能量，顶栏同时显示「预览数据」标记；这些数据只存在浏览器本地，删除后可清除站点数据重新生成。

## 配置

项目根目录 `.env` 是密钥的**只读覆盖**（已 gitignore，模板见 `.env.example`），应用启动时自动加载、从不改写；设置页手动输入的密钥会用系统钥匙串（macOS Keychain / Windows DPAPI，经 Electron `safeStorage`）加密后存进 `config.json` 的 `secrets` 字段，明文不落盘。

| 配置                   | 方式                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------- |
| 知乎开放平台 Access Secret | `.env` 的 `ZHIHU_ACCESS_SECRET`，或设置页输入（加密存储）                                                 |
| 模型服务                 | `.env` 的 `LLM_PROVIDER`（`deepseek` / `dashscope` / `openai` / `ollama` / `custom`），也可在设置页选择 |
| 模型端点与名称              | `.env` 的 `LLM_BASE_URL`、`LLM_MODEL`，留空使用该 provider 默认值或设置页保存的端点                             |
| 模型 Key               | 设置页输入（加密存储）；`.env` 的 `LLM_API_KEY` / `DEEPSEEK_API_KEY` 等可覆盖                                |
| 自定义模型 Key            | 设置页保存时按模型 id 加密存储；`.env` 的 `LLM_KEY_<ID>` 可覆盖                                               |
| 演示模式                 | 设置页开启，接口不可用时使用 `data/fixtures` 快照                                                           |

读取优先级：`.env` / 环境变量 > 本次会话内存 > 钥匙串加密存储。所有明文只在主进程 `src/main/secrets.ts` 中出现，渲染层拿不到 Key。

## 常用脚本

| 命令                              | 说明                                             |
| ------------------------------- | ---------------------------------------------- |
| `npm run dev`                   | 开发模式启动桌面应用                                     |
| `npm run build`                 | 构建主进程与渲染层产物到 `out/`                            |
| `npm run typecheck`             | 主进程与渲染层 TypeScript 检查                          |
| `npm run lint` / `lint:fix`     | Biome 代码检查 / 自动修复                              |
| `npm run format`                | Biome 格式化                                      |
| `npm test`                      | Vitest 单元测试                                    |
| `npm run test:e2e`              | 构建后跑 Electron 冒烟测试（Playwright，覆盖主窗口、页面切换、桌宠窗口） |
| `npm run check`                 | typecheck + lint + test，提交前跑这一条                |
| `npm run verify:persona`        | 知识人格端到端校验                                      |
| `npm run dev:ui` / `build:ui`   | 仅渲染层的浏览器预览 / 构建                                |
| `npm run pack:mac` / `pack:win` | 打包 macOS / Windows 安装包（前置资源见下）                 |
| `npm run checksums`             | 为 `release/` 下的安装包生成 `SHA256SUMS.txt`          |
| `npm run setup:cli`             | 按当前平台下载并校验知乎 CLI 到 `tools/zhihu-cli/current/`  |

CI 配置在 `.github/workflows/ci.yml`，push 与 PR 时自动跑 `npm ci → typecheck → lint → test → build`。端到端测试需要图形环境，未纳入 CI，本地改动桌宠或主窗口时手动跑 `npm run test:e2e`。

## 日志与崩溃排查

主进程日志写入 `<userData>/logs/main.log`（macOS 为 `~/Library/Application Support/看山知隅/logs/main.log`），超过 2MB 自动轮转为 `main.1.log`。渲染层的未捕获异常经 `window.api.reportError` 汇入同一文件；界面渲染失败时会出现「这部分出了点问题」的兜底页，可直接重试或重新加载，不会白屏。

## 打包前置资源

以下资源不纳入 Git，打包或使用真实接口前需要自行准备：

1. **应用图标**：`resources/icon.icns`、`resources/icon.ico` 已随仓库提供，源文件为 `resources/icon.png`。
2. **知乎 CLI**：执行 `npm run setup:cli` 按当前平台自动下载并校验到 `tools/zhihu-cli/current/zhihu-cli`（Windows 为 `zhihu-cli.exe`）；也可手动放置，版本需与代码对齐（0.6.3）。脚本读取本地 `tools/zhihu-cli/update-cache/manifest.json` 里的版本清单，需要本机已有该缓存。打包时按目标平台只复制对应的二进制到安装包的 `resources/zhihu-cli/current/`，不会把另一平台的二进制带进去。当前仓库内置的 macOS 二进制为 arm64，打包 Intel 版需自备 darwin-amd64。
3. **演示快照**：`data/fixtures/` 下需要 `hot.json`、`search.json`、`global.json`、`favorites.json`、`answer.txt`。开发时从该目录读取，打包后从 `resources/fixtures/` 读取；缺失时演示模式没有内容可展示。

准备好后执行：

```bash
npm run pack:mac   # 产物在 release/
npm run pack:win
npm run checksums  # 生成 release/SHA256SUMS.txt，随安装包一起分发
```

## 签名与公证

默认打出的包未签名：macOS 会被 Gatekeeper 拦下（右键「打开」可放行），Windows 会被 SmartScreen 提示。具备证书时用环境变量开启，无需改配置文件：

| 平台         | 环境变量                                                     |
| ---------- | -------------------------------------------------------- |
| macOS 签名   | `CSC_LINK`（.p12 路径或 base64）、`CSC_KEY_PASSWORD`           |
| macOS 公证   | `APPLE_ID`、`APPLE_APP_SPECIFIC_PASSWORD`、`APPLE_TEAM_ID` |
| Windows 签名 | `CSC_LINK`（.pfx 路径或 base64）、`CSC_KEY_PASSWORD`           |

macOS 已启用 `hardenedRuntime` 并通过 `build/entitlements.mac.plist` 放行 Electron 的 JIT 与子进程；三项公证凭据齐全时 electron-builder 会自动公证。

## 仓库不包含的内容

- `docs/`：PRD、参赛资料与原型截图等私有资料
- `data/fixtures/`：真实接口快照（含个人收藏与账号标识）
- `tools/zhihu-cli/`：第三方可执行文件
- `.zhihu-secret`、`config.json` 等本地密钥
- `out/`、`release/`、`node_modules/`、各类缓存与工具生成物

## 本地测试

```bash
npm run typecheck
npm test
```

## 贡献榜

| 贡献者                                         | 贡献                            |
| ------------------------------------------- | ----------------------------- |
| [ZhiJiu-An](https://github.com/ZhiJiu-An)   | 全栈开发：Electron 桌面端、知乎与 LLM 接入。 |
| [MomoHan527](https://github.com/MomoHan527) | UI设计和人员调动                     |
| [Coffee-zkf](https://github.com/Coffee-zkf) | 桌宠动态                          |
| [Yinanguage](https://github.com/Yinanguage) | 计划书与在线体验链接                    |
| [sawshard](https://github.com/sawshard)     | 项目提案                          |

 **注意**：排名不分先后。

## 许可

MIT，见 [LICENSE](LICENSE)。

## 素材声明

桌宠形象、图标等视觉素材为团队成员基于知乎「刘看山」形象的二创作品，版权归知乎及二创作者所有，不在本仓库 MIT 许可范围内，仅用于本次参赛作品展示。
