# Tasks

## 1. 风格设置的数据层

- [x] 1.1 新增 `src/renderer/src/lib/personaVoice.ts`：`PersonaVoiceSetting` 类型、`VOICE_SOURCE` 常量、`loadPersonaVoice()` / `savePersonaVoice()`（Dexie `kv` 键 `personaVoice`，读不到返回 `null`）。验证单测覆盖空库读取与写入后读回
- [x] 1.2 同文件实现 `normalizeCustom(style, avoid)`：去首尾空白、折叠连续空行与多空格、按 200 / 120 字截断，返回 `{ style, avoid, truncated }`。验证单测覆盖空白输入、恰好上限、超长截断三种情况
- [x] 1.3 `src/renderer/src/lib/backup.ts` 的 `BACKUP_KV_KEYS` 追加 `personaVoice`，`BACKUP_VERSION` 保持 4。验证 `backup.test.ts` 补「含自定义风格导出后导入恢复」与「不含该键的旧备份导入不报错」两条用例

## 2. 人格到提示词的装配

- [x] 2.1 新增 `src/renderer/src/lib/personaPrompt.ts` 的 `resolveVoice(setting, persona)`：按 自定义 → 养成（`main` 非空且样本 ≥ `MIN_SAMPLE`）→ 基线 解析来源，返回 `{ source, reason? }`。验证单测覆盖三档来源与「自定义为空串但 source=custom」回落
- [x] 2.2 同文件实现 `composeVoice(source, persona)`：四轴各按 ≥55% 选短句、跳过 `undetermined` 轴、主人格存在时追加类型气质句，并生成三条离线示例句。验证单测逐字断言同一输入两次输出相同，且未定轴不出现在文本里
- [x] 2.3 同文件实现 `voiceSystemPrompt(setting, persona)`：风格描述 + 三条硬约束（短句优先、不以 AI 自称、不确定就说不确定）；基线来源也包含三条约束。验证单测断言任一来源输出都含三条约束
- [x] 2.4 新增 `src/renderer/src/lib/personaPrompt.test.ts` 覆盖 2.1–2.3 的全部场景，包括自定义内容优先且不含四轴描述。验证 `npx vitest run src/renderer/src/lib/personaPrompt.test.ts` 全绿

## 3. 聊天接入

- [x] 3.1 `src/renderer/src/lib/petPrompt.ts` 的 `systemPrompt()` 改为接收 `setting` 与 `persona` 并调用 `voiceSystemPrompt`，`buildContext()` 透传；保持 `CONTEXT_LIMIT` 与筛选规则不变。验证 `petPrompt.test.ts` 更新后仍断言三条约束存在
- [x] 3.2 `src/renderer/src/stores/chat.ts` 在每次发送与重试时读取一次 `loadPersonaVoice()` 与 `loadPersona()`，把结果传给 `buildContext`；生成中不重复读取。验证现有 chat store 单测通过，并补一条「设置变化只影响后续请求」的用例
- [x] 3.3 现有 E2E 聊天用例回归：发送、流式、重启后消息仍在均不受影响。验证 `TMPDIR=/private/tmp npx playwright test tests/e2e/chat.spec.ts` 通过（需先 `npm run build`）

## 4. 设置页「说话风格」

- [x] 4.1 新增 `src/renderer/src/app/settings/PersonaVoicePanel.tsx`：挂载时并行读取设置与人格，显示当前来源徽标与三条示例句，来源单选在「跟随我的养成」与「我自己写」之间切换。验证切换后来源徽标与示例立即变化
- [x] 4.2 自定义模式提供两个输入框（风格 200 字、不要做 120 字）与保存按钮；保存时调用 `normalizeCustom`，截断时显示提示，只填空白时回落到养成。验证保存后重新挂载面板仍显示已存内容
- [x] 4.3 未达样本门槛或无人格时，养成选项显示「样本还不够，先用基线」并禁用自定义以外的来源误导文案；基线来源仍能展示示例。验证空库首次进入面板不报错
- [x] 4.4 把面板挂到 `PetSettingsPanel.tsx` 的「桌宠玩法」之后，补齐样式（沿用 settings 卡片与分段控件），确认 760px 宽度下不横向滚动。验证 `npm run dev` 下三档宽度目视无溢出

## 5. 全量验证

- [x] 5.1 运行 `npm run typecheck && npm run lint && npm run test && npm run build`，确认全部通过且未新增 lint 错误
- [x] 5.2 手动走查：自定义风格保存后聊天语气变化、切回养成后恢复、导出备份再导入后自定义仍在、旧备份导入不报错、未配置模型时面板示例仍可见