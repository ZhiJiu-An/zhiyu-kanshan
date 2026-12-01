# Design

## Context

- 人格数据已经在渲染层：`src/renderer/src/lib/persona.ts` 的 `Persona`（`main` / `recent` / `pending` / `singleBase`），由 `loadPersona()` 从 Dexie `kv` 的 `knowledgePersona` 读取，样本门槛 `MIN_SAMPLE = 8`，四轴阈值 55 与人格页一致。
- 聊天提示词目前是 `src/renderer/src/lib/petPrompt.ts` 里的固定常量 `systemPrompt()`，`buildContext()` 每次发送时调用它。
- 桌宠气泡台词在 `lib/personaCopy.ts`，按主人格类型选短句，与聊天提示词是两套东西（LLM 生成气泡属于阶段 4）。
- 伙伴设置是 `app/settings/PetSettingsPanel.tsx`（160 行，props 驱动的同步面板），设置项通过 `patch` / `setPref` 写主进程配置。
- 备份的 `kv` 采用显式白名单 `BACKUP_KV_KEYS`（`lib/backup.ts`），当前含 `knowledgePersona`；不在白名单的键不会进备份。

## Goals / Non-Goals

**Goals**

- 同一份人格数据装配出的提示词逐字稳定，可单测。
- 自定义风格无需改主进程配置即可保存、立即生效，并随备份迁移。
- 设置页在未配置模型、无网络时也能展示示例句。

**Non-Goals**

- 不接桌宠气泡、不改 `personaCopy.ts`。
- 不做人格数据编辑（四轴仍由卡片自动计算）。
- 不做多套自定义人格的命名与切换（本期只有一个自定义槽位）。
- 不做跨设备同步，沿用现有备份导出/导入。

## Decisions

### 1. 自定义风格存 Dexie `kv`，键名 `personaVoice`

形状：

```ts
interface PersonaVoiceSetting {
  source: 'cultivated' | 'custom'
  style: string   // 一句话风格，上限 200 字
  avoid: string   // 「不要做」清单，上限 120 字
  updatedAt: number
}
```

**理由**：备份以 `kv` 白名单为主，放这里只需在 `BACKUP_KV_KEYS` 追加一个键，导出/导入/重置三处逻辑都不用改；放 `config.json` 则要走主进程 IPC，Web 预览还要另做一层，且不会进备份。人格本身也在 `kv`，两者读写路径一致。

### 2. 来源解析与装配拆成两层纯函数

- `resolveVoice(setting, persona)`：只决定来源（`custom` / `cultivated` / `baseline`），不拼文本。
- `composeVoice(source, persona)`：返回 `{ text, examples }`，`text` 为风格描述，`examples` 为三条示例句。
- `systemPrompt(setting, persona)`：`composeVoice(...).text` + 三条固定约束，拼成最终系统提示词。

`buildContext()` 接收已装配好的 system 文本作为参数（或接收 `personaVoice` 与 `persona`），保持纯函数、便于测试。聊天 store 在发送时读取一次设置与人格，避免每条消息重复读库之外还出现同一请求内来源漂移。

**取舍**：不引入状态库保存人格，避免设置页改动后聊天页状态不同步；每次发送读一次 `kv`（IndexedDB 单键读，开销可忽略）。

### 3. 映射规则用固定表，不调用模型

- 四轴各准备一对短句（例如 EI 偏 I → 「先想再说」、偏 E → 「想到就说」），按 `axes` 里第一个字母的占比是否 ≥55% 选择；低于阈值且不属于未定轴时用中性句。
- `undetermined` 里的轴跳过，不输出该轴描述。
- 主人格 `type` 存在时追加一句类型气质（复用 `personaCopy.ts` 的类型分组思路，但文案独立，避免气泡文案改动牵连聊天）。
- 未达 `MIN_SAMPLE` 或 `main` 为空 → 走基线文本（身份 + 三条约束），不编造人格。

映射表是常量，同一输入必得同一输出，单测逐字断言。

### 4. 自定义内容的净化与上限

`normalizeCustom(style, avoid)`：去首尾空白、把连续 3 个以上换行折叠为 1 个、把制表符与多空格压成单空格、按码点截断到 200 / 120 字。保存时若有截断，返回 `truncated: true` 供设置页提示。

只填空白 → 视为未填写，来源回落到 `cultivated`，不写入空字符串。**理由**：空风格描述会让模型自由发挥，破坏「同一份人格稳定语气」的承诺。

### 5. 设置页示例句离线生成

示例句由 `composeVoice()` 直接产出三条固定模板（例如「这条我先记下，等你想细看再说」），不调用模型。这样未配置模型、断网、Web 预览下都能展示，且与真实提示词同源，不会出现「示例和实际不符」。

### 6. 生效时机：下次发送读最新值

不做全局广播。聊天发送时读 `kv`，设置页保存后返回聊天页自然拿到新值；已生成消息不改写。**取舍**：如果未来出现「设置页与聊天页同屏」的布局，再补事件通知，本期不需要。

### 7. 备份只加白名单键，不升版本

`BACKUP_VERSION` 保持 4：备份的 JSON 形状没变（仍是 `kv` 数组），只是白名单多一个键。`parseBackup` 对不含该键的旧备份按「未设置」处理，`applyBackup` 的替换模式会清空白名单内的键，行为一致。

### 8. 组件放在伙伴设置内，独立自管理状态

新增 `app/settings/PersonaVoicePanel.tsx`，自己 `loadPersonaVoice()` / `loadPersona()` 并保存，不塞进 `PetSettingsPanel` 的 props 链（该面板是同步 props 驱动，人格是异步数据）。渲染位置在「桌宠玩法」之后，标题「说话风格」。

## Risks / Trade-offs

- **人格页与聊天风格不一致的观感** → 映射表与人格页展示使用同一份 `axes` / `type`，并在设置页显示来源与示例，用户可预期。
- **自定义文本诱导模型跑偏** → 保留三条硬约束放在自定义内容之后，约束优先级更高；同时限制长度。
- **每次发送多一次 kv 读** → IndexedDB 单键读，量级可忽略；若将来发送频率高再缓存。
- **旧备份导入后看似「风格丢了」** → 实际是回落到养成/基线，设置页明确显示来源，不会报错。

## Migration Plan

1. 无 Dexie 版本升级，无字段迁移；首次读取无 `personaVoice` 时返回 `null`，按养成人格或基线处理。
2. `BACKUP_KV_KEYS` 追加 `personaVoice`；旧备份导入时该键缺失，按未设置处理。
3. 回滚：删除该 kv 键即回到旧行为（固定提示词文案不同，但聊天功能不受影响）。

## Open Questions

无。