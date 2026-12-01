/**
 * 模型配置：Provider 预设、Base URL / 模型名 / Key、连通测试与自定义模型列表。
 */

import { Trash2 } from 'lucide-react'
import type { BackendConfig, ModelForm, Provider, SavedModelView } from './types'
import { PRESETS } from './types'

interface Props {
  cfg: BackendConfig | null
  provider: Provider
  baseUrl: string
  model: string
  llmKey: string
  testMsg: string
  testing: boolean
  models: SavedModelView[]
  modelForm: ModelForm | null
  onProvider: (p: Provider) => void
  onBaseUrl: (v: string) => void
  onModel: (v: string) => void
  onLlmKey: (v: string) => void
  onModelForm: (v: ModelForm | null) => void
  onPickPreset: (p: Exclude<Provider, 'custom'>) => void
  onSave: () => void
  onClearKey: () => void
  onTest: () => void
  onSaveModel: () => void
  onActivateModel: (id: string) => void
  onRemoveModel: (id: string) => void
}

export function ModelSettingsPanel({
  cfg,
  provider,
  baseUrl,
  model,
  llmKey,
  testMsg,
  testing,
  models,
  modelForm,
  onProvider,
  onBaseUrl,
  onModel,
  onLlmKey,
  onModelForm,
  onPickPreset,
  onSave,
  onClearKey,
  onTest,
  onSaveModel,
  onActivateModel,
  onRemoveModel
}: Props) {
  return (
    <section className="panel settings-panel">
      <div className="settings-panel-head">
        <h2>模型配置</h2>
        <p>
          任何 OpenAI 兼容端点都行，包括本机 Ollama。不占知乎直答额度；不配就退回关键词规则。Key
          用系统钥匙串加密保存在本机；.env 里的同名变量优先，点「清除 Key」会连它一起停用。
        </p>
      </div>
      <div className="setting-row">
        <span>
          <strong>当前凭据</strong>
          <small>
            {cfg?.hasLlmKey
              ? '已读取到模型 Key（.env 或本次保存）'
              : provider === 'ollama'
                ? '本地 Ollama 不需要 Key'
                : '还没有 Key：下方填写后保存，或写入 .env 的 LLM_API_KEY'}
          </small>
        </span>
        <span className={`pill ${cfg?.hasLlmKey ? '' : 'light'}`}>
          {cfg?.hasLlmKey ? '已配置' : '未配置'}
        </span>
      </div>
      <div className="filter-row">
        {(Object.keys(PRESETS) as Exclude<Provider, 'custom'>[]).map((p) => (
          <button key={p} className={provider === p ? 'active' : ''} onClick={() => onPickPreset(p)}>
            {PRESETS[p].label}
          </button>
        ))}
        <button className={provider === 'custom' ? 'active' : ''} onClick={() => onProvider('custom')}>
          自定义
        </button>
      </div>
      <p className="fine-print">
        {provider === 'custom' ? '填任意 OpenAI 兼容地址，例如自建 vLLM / LM Studio' : PRESETS[provider].hint}
      </p>
      <label className="setting-row">
        <span>
          <strong>Base URL</strong>
          <small>以 /v1 结尾的兼容地址</small>
        </span>
        <input value={baseUrl} onChange={(e) => onBaseUrl(e.target.value)} placeholder="https://…/v1" />
      </label>
      <label className="setting-row">
        <span>
          <strong>模型名</strong>
          <small>deepseek-chat / qwen-plus / qwen2.5:7b</small>
        </span>
        <input value={model} onChange={(e) => onModel(e.target.value)} />
      </label>
      <label className="setting-row">
        <span>
          <strong>API Key</strong>
          <small>
            {cfg?.hasLlmKey
              ? '已配置，留空则继续沿用'
              : provider === 'ollama'
                ? '本地可留空'
                : '保存后加密存在本机，不写 .env'}
          </small>
        </span>
        <input
          type="password"
          value={llmKey}
          onChange={(e) => onLlmKey(e.target.value)}
          placeholder={cfg?.hasLlmKey ? '已配置' : 'sk-…'}
        />
      </label>
      <div className="button-row settings-actions">
        <button type="button" className="button primary" onClick={onSave}>
          保存配置
        </button>
        <button type="button" className="button" onClick={onTest} disabled={testing}>
          {testing ? '连接中…' : '测试连接'}
        </button>
        <button
          type="button"
          className="text-button danger"
          onClick={onClearKey}
          disabled={!cfg?.hasLlmKey}
        >
          清除 Key
        </button>
      </div>
      {testMsg && <p className="fine-print">{testMsg}</p>}

      <h3 className="settings-subhead">我的模型</h3>
      <p className="settings-note">
        可以保存多条自定义端点，随时切换；每条 Key 单独加密保存，也可用 LLM_KEY_&lt;ID&gt; 环境变量覆盖。
      </p>
      <div className="model-list">
        {models.length === 0 && <p className="settings-note">还没有保存的模型。</p>}
        {models.map((m) => {
          const active = cfg?.llm.baseUrl === m.baseUrl && cfg?.llm.model === m.model
          return (
            <div className="model-item" key={m.id}>
              <div>
                <strong>{m.label}</strong>
                <small>
                  {m.model} · {m.baseUrl} · {m.hasKey ? 'Key 已配置' : '无 Key'}
                </small>
              </div>
              <div className="model-item-actions">
                {active ? (
                  <span className="pill">使用中</span>
                ) : (
                  <button className="button" onClick={() => onActivateModel(m.id)}>
                    使用
                  </button>
                )}
                <button
                  className="button"
                  onClick={() =>
                    onModelForm({
                      id: m.id,
                      label: m.label,
                      baseUrl: m.baseUrl,
                      model: m.model,
                      apiKey: ''
                    })
                  }
                >
                  编辑
                </button>
                <button
                  className="text-button danger"
                  onClick={() => onRemoveModel(m.id)}
                  aria-label="删除模型"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {modelForm ? (
        <div className="model-form">
          <label className="setting-row">
            <span>
              <strong>显示名称</strong>
              <small>列表里看到的叫法，例如「公司网关」</small>
            </span>
            <input
              value={modelForm.label}
              placeholder="我的模型"
              onChange={(e) => onModelForm({ ...modelForm, label: e.target.value })}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>Base URL</strong>
              <small>以 /v1 结尾的兼容地址</small>
            </span>
            <input
              value={modelForm.baseUrl}
              placeholder="https://…/v1"
              onChange={(e) => onModelForm({ ...modelForm, baseUrl: e.target.value })}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>模型名</strong>
              <small>端点实际支持的 model id</small>
            </span>
            <input
              value={modelForm.model}
              placeholder="deepseek-chat"
              onChange={(e) => onModelForm({ ...modelForm, model: e.target.value })}
            />
          </label>
          <label className="setting-row">
            <span>
              <strong>API Key</strong>
              <small>
                {modelForm.id ? '留空则沿用这条模型已有的 Key' : '本地 Ollama 可留空；保存后写入 .env'}
              </small>
            </span>
            <input
              type="password"
              value={modelForm.apiKey}
              placeholder={modelForm.id ? '留空沿用' : 'sk-…'}
              onChange={(e) => onModelForm({ ...modelForm, apiKey: e.target.value })}
            />
          </label>
          <div className="button-row settings-actions">
            <button className="button primary" onClick={onSaveModel}>
              {modelForm.id ? '保存修改' : '保存模型'}
            </button>
            <button className="button" onClick={() => onModelForm(null)}>
              取消
            </button>
          </div>
        </div>
      ) : (
        <button
          className="button settings-actions"
          onClick={() => onModelForm({ id: '', label: '', baseUrl: '', model: '', apiKey: '' })}
        >
          新增模型
        </button>
      )}
    </section>
  )
}
