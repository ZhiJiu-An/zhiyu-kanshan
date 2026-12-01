# Proposal

## Why

聊天页现在用一段固定常量提示词，和用户已经养成的「知识人格」完全脱节：卡片越攒越多、人格页显示 ISTJ 或 ENFP，但聊起来还是同一个语气。计划书阶段 2 要把人格从展示数据升级为可注入的提示词资产，让「和看山聊天」说出来的话与用户养出来的看山一致，并允许用户直接接管说话风格。

## What Changes

- 新增 `lib/personaPrompt.ts`：把现有四轴人格（`lib/persona.ts` 的 `Persona`）按固定映射表翻成短句风格描述，再叠加三条行为约束，输出系统提示词；纯函数、无副作用、可单测。
- 三档来源，优先级从高到低：用户自定义 → 养成人格（已够 8 张样本）→ 内置默认基线。未攒够样本时自动落到基线，不出现空提示词。
- 新增本地设置 `personaVoice`（渲染层 Dexie `kv`，随现有备份一并导出/导入）：来源开关与自定义文本（一句话风格 + 可选「不要做」清单），带长度上限。
- 伙伴设置新增「说话风格」区块：显示当前生效来源、生成出的示例句、来源切换与自定义编辑；保存后立即生效，无需重启。
- 聊天请求改用 `personaVoice` 装配系统提示词，替换 `lib/petPrompt.ts` 里的固定常量；上下文窗口、消息持久化等行为不变。
- 自定义内容做最小净化：去首尾空白、折叠连续空行、超长截断，避免提示词被粘贴的整篇文章撑爆。

## Capabilities

### New Capabilities

- `persona-voice`: 人格到说话风格的映射、三档来源与优先级、自定义风格的存储与备份、设置页呈现，以及对话请求必须使用同一份人格提示词的契约。

### Modified Capabilities

无。`pet-chat` 的既有要求（上下文范围、流式输出等）不变，人格只改变系统提示词的内容，由新能力约束。

## Impact

- 新增：`src/renderer/src/lib/personaPrompt.ts`、对应单测。
- 修改：`src/renderer/src/lib/petPrompt.ts`（改为调用 `personaPrompt`）、`src/renderer/src/stores/chat.ts`（若需在发送时读取人格）、`src/renderer/src/app/settings/PetSettingsPanel.tsx`（新增区块与样式）。
- 依赖现有：`persona.ts` 的 `Persona` 结构与 `loadPersona()`、Dexie `kv` 表、`backup.ts` 的 kv 备份。
- 不影响：主进程模型客户端与 IPC、桌宠气泡台词（仍走 `personaCopy.ts`，LLM 台词属于阶段 4）、记忆与知识卡引用（后续阶段）。
- 无新增第三方依赖；无数据迁移（`kv` 表已存在，老用户读取时按「养成人格」默认）。