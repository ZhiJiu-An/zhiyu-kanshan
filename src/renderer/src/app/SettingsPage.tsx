/**
 * 设置页：左侧二级导航 + 右侧配置面板
 *
 * [BACKEND] 知乎账号 Access Secret、归类模型配置与连通测试、演示模式、桌宠玩法开关、
 *           今日额度、桌宠窗口开关（由外层侧边栏负责）
 * [MOCK] 改名 / 专注 / 静音 / 减少动效 / 提醒频率 / 本地 JSON 导出导入 / 重置
 *
 * 各区块的实现见 ./settings/*，本文件只保留状态、副作用与数据读写。
 */

import type { QuotaItem } from '@shared/types'
import { useEffect, useState } from 'react'
import {
  applyBackup,
  backupFileName,
  clearLocalData,
  collectBackup,
  downloadJson,
  type ImportMode,
  type ParsedBackup,
  parseBackup
} from '@/lib/backup'
import { type Energy, feedOnce, loadEnergy, SATIETY_MAX } from '@/lib/petEnergy'
import { applyDemoTodos } from '@/lib/todoDemo'
import { useApp } from '@/stores/app'
import { ImportBackupModal } from './settings/ImportBackupModal'
import { ModelSettingsPanel } from './settings/ModelSettingsPanel'
import { PersonalSettingsPanel } from './settings/PersonalSettingsPanel'
import { PetSettingsPanel } from './settings/PetSettingsPanel'
import {
  type BackendConfig,
  type LocalSettings,
  type ModelForm,
  type PetPrefPatch,
  PRESETS,
  type Provider,
  type SavedModelView,
  TABS,
  type TabId
} from './settings/types'
import { ZhihuSettingsPanel } from './settings/ZhihuSettingsPanel'

interface Props {
  s: LocalSettings
  patch: (p: Partial<LocalSettings>) => void
  notify: (t: string) => void
  snapshot: unknown
  onImport: (data: unknown) => void
  onReset: () => void
  /** 从聊天页「去配置模型」跳进来时直接落在模型标签 */
  initialTab?: TabId
}

export default function SettingsPage({
  s,
  patch,
  notify,
  snapshot,
  onImport,
  onReset,
  initialTab
}: Props) {
  const loadTodos = useApp((v) => v.loadTodos)
  const [tab, setTab] = useState<TabId>(initialTab ?? 'pet')
  const [cfg, setCfg] = useState<BackendConfig | null>(null)
  const [quota, setQuota] = useState<QuotaItem[]>([])
  const [secret, setSecret] = useState('')
  const [provider, setProvider] = useState<Provider>('deepseek')
  const [baseUrl, setBaseUrl] = useState(PRESETS.deepseek.baseUrl)
  const [model, setModel] = useState(PRESETS.deepseek.model)
  const [llmKey, setLlmKey] = useState('')
  const [testMsg, setTestMsg] = useState('')
  const [testing, setTesting] = useState(false)
  const [energy, setEnergy] = useState<Energy | null>(null)
  const [models, setModels] = useState<SavedModelView[]>([])
  const [modelForm, setModelForm] = useState<ModelForm | null>(null)
  /** 已解析待确认的备份：非空时弹出「合并 / 替换」选择 */
  const [pending, setPending] = useState<ParsedBackup | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: 只读一次配置与额度，refreshBackend 每次渲染重建
  useEffect(() => {
    void refreshBackend()
  }, [])

  async function refreshBackend() {
    try {
      const c = (await window.api.getConfig()) as BackendConfig
      setCfg(c)
      setModels(c.customModels ?? [])
      if (c.llm) {
        setProvider((c.llm.provider as Provider) ?? 'custom')
        setBaseUrl(c.llm.baseUrl ?? '')
        setModel(c.llm.model ?? '')
      }
    } catch {
      /* 浏览器预览或接口异常时保持默认 */
    }
    try {
      setQuota(((await window.api.quota()) as QuotaItem[]) ?? [])
    } catch {
      setQuota([])
    }
    try {
      setEnergy(await loadEnergy())
    } catch {
      setEnergy(null)
    }
  }

  function pickPreset(p: Exclude<Provider, 'custom'>) {
    const v = PRESETS[p]
    setProvider(p)
    setBaseUrl(v.baseUrl)
    setModel(v.model)
    setTestMsg('')
  }

  async function saveSecret() {
    if (!secret.trim()) return
    await window.api.setConfig({ accessSecret: secret.trim() })
    setSecret('')
    notify('Access Secret 已写入 .env，正在验证…')
    await refreshBackend()
    notify('已保存')
  }

  async function saveLlm() {
    await window.api.setConfig({
      llm: {
        provider,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        ...(llmKey.trim() ? { apiKey: llmKey.trim() } : {})
      }
    })
    setLlmKey('')
    notify(llmKey.trim() ? '模型配置已保存，Key 已加密保存到本机' : '模型配置已保存')
    await refreshBackend()
  }

  /** 清除模型 Key：本机与 .env 里的都停用，重新保存 Key 后恢复 */
  async function clearLlmKey() {
    const r = await window.api.clearLlmKey()
    setLlmKey('')
    notify(
      r.env
        ? '已清除并停用模型 Key（含 .env 里的）；重新填写并保存即可恢复'
        : '已清除模型 Key，重新填写并保存即可恢复'
    )
    await refreshBackend()
  }

  async function testLlm() {
    setTesting(true)
    setTestMsg('正在连…')
    try {
      const r = (await window.api.testLlm({
        llm: {
          provider,
          baseUrl: baseUrl.trim(),
          model: model.trim(),
          ...(llmKey.trim() ? { apiKey: llmKey.trim() } : {})
        }
      })) as { ok: boolean; message: string }
      setTestMsg(`${r.ok ? '✓' : '✗'} ${r.message}`)
    } catch (e) {
      setTestMsg(`✗ ${String(e).slice(0, 80)}`)
    } finally {
      setTesting(false)
    }
  }

  /** 保存一条自定义模型：Key 会写回 .env（LLM_KEY_<ID>），留空则沿用已有值 */
  async function saveModel() {
    if (!modelForm) return
    const label = modelForm.label.trim() || modelForm.model.trim()
    if (!label || !modelForm.baseUrl.trim() || !modelForm.model.trim()) {
      notify('请填写名称、Base URL 和模型名')
      return
    }
    const entry = {
      id: modelForm.id || `m${Date.now()}`,
      label,
      baseUrl: modelForm.baseUrl.trim(),
      model: modelForm.model.trim(),
      ...(modelForm.apiKey.trim() ? { apiKey: modelForm.apiKey.trim() } : {})
    }
    const next = modelForm.id ? models.map((m) => (m.id === modelForm.id ? entry : m)) : [...models, entry]
    await window.api.setConfig({ customModels: next })
    setModelForm(null)
    notify('模型已保存')
    await refreshBackend()
  }

  async function activateModel(id: string) {
    const ok = await window.api.activateModel(id)
    if (ok) {
      notify('已切换模型')
      await refreshBackend()
    }
  }

  async function removeModel(id: string) {
    const next = models
      .filter((m) => m.id !== id)
      .map((m) => ({ id: m.id, label: m.label, baseUrl: m.baseUrl, model: m.model }))
    await window.api.setConfig({ customModels: next })
    notify('已删除模型')
    await refreshBackend()
  }

  async function toggleDemo() {
    if (!cfg) return
    const next = !cfg.demoMode
    await window.api.setConfig({ demoMode: next })
    // 演示模式写入示例待办，关闭时只清理示例，用户自己的待办不受影响
    await applyDemoTodos(next)
    await loadTodos()
    notify(next ? '已开启演示模式，已补一批示例待办' : '已关闭演示模式，示例待办已清除')
    await refreshBackend()
  }

  async function togglePet(key: 'feed' | 'energy') {
    if (!cfg) return
    const pet = { ...cfg.pet, [key]: !cfg.pet[key] }
    await window.api.setConfig({ pet })
    setCfg({ ...cfg, pet })
    notify('桌宠设置已保存')
  }

  async function feedNow() {
    const r = await feedOnce()
    setEnergy(r.energy)
    notify(
      r.ok
        ? `喂了一口 · 饱食度 ${r.energy.satiety}/${SATIETY_MAX}`
        : r.reason === 'full'
          ? '已经吃饱了'
          : '还没攒够能量，先去收一张知识卡'
    )
  }

  function setPref(p: PetPrefPatch) {
    patch(p)
    void window.api.setConfig({ pet: p })
  }

  function exportBackup() {
    void (async () => {
      try {
        const file = await collectBackup(snapshot)
        downloadJson(file, backupFileName())
        const n = file.db.cards.length
        notify(`备份已导出 · 含 ${n} 张知识卡、${file.db.readingItems.length} 篇收藏`)
      } catch {
        notify('导出失败，本地数据未被修改')
      }
    })()
  }

  /** 先解析文件，再让用户选合并还是替换；解析失败就不打开弹窗 */
  async function pickImport(file: File) {
    try {
      const parsed = parseBackup(JSON.parse(await file.text()))
      if (parsed.legacy) {
        onImport(parsed.prefs)
        notify('这是旧版备份，只恢复了偏好设置，其中不含知识卡')
        return
      }
      setPending(parsed)
    } catch (e) {
      notify(
        e instanceof Error && e.message !== '备份格式不正确' ? e.message : '备份格式不正确，未修改现有数据'
      )
    }
  }

  async function runImport(mode: ImportMode) {
    if (!pending) return
    setPending(null)
    try {
      const stats = await applyBackup(pending.payload, mode)
      // 无论备份里有没有偏好设置都要走 onImport：外层会借此重新拉取 IndexedDB 派生数据
      onImport(pending.prefs)
      notify(
        `${mode === 'replace' ? '已替换' : '已合并'} · 知识卡 ${stats.cards} 张、收藏 ${stats.readingItems} 篇、打卡 ${stats.visits} 天、对话 ${stats.conversations} 个`
      )
    } catch {
      notify('导入失败，本地数据已回滚到导入前')
    }
  }

  /**
   * 重置会真的清空知识卡（与确认文案一致），所以清空前先自动导出一份备份，
   * 把不可逆操作变成实际可逆。备份导出失败就直接中止，不往下删。
   */
  function resetAll() {
    void (async () => {
      if (
        !window.confirm(
          '确定重置全部本地数据吗？\n\n知识卡、收藏文章、打卡与成长记录都会被清空。\n清空前会自动导出一份备份文件到下载目录。'
        )
      )
        return
      try {
        const file = await collectBackup(snapshot)
        downloadJson(file, `kanshan-before-reset-${Date.now()}.json`)
      } catch {
        notify('自动备份失败，已中止重置，本地数据未被修改')
        return
      }
      try {
        await clearLocalData()
        onReset()
        notify('已恢复初始体验 · 重置前的备份已导出')
      } catch {
        notify('重置失败，本地数据未被清空')
      }
    })()
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>设置</h1>
          <p>伙伴偏好保存在本地并同步给桌面看山；知乎账号与模型配置只写入 Electron 主进程。</p>
        </div>
      </div>

      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? 'active' : ''}
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={17} />
              <span>
                <strong>{t.label}</strong>
                <small>{t.desc}</small>
              </span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {tab === 'pet' && (
            <PetSettingsPanel
              s={s}
              patch={patch}
              setPref={setPref}
              cfg={cfg}
              energy={energy}
              onTogglePet={(key) => void togglePet(key)}
              onFeed={() => void feedNow()}
            />
          )}

          {tab === 'personal' && (
            <PersonalSettingsPanel
              s={s}
              patch={patch}
              setPref={setPref}
              onExport={exportBackup}
              onPickImport={(f) => void pickImport(f)}
              onReset={resetAll}
            />
          )}

          {tab === 'zhihu' && (
            <ZhihuSettingsPanel
              cfg={cfg}
              quota={quota}
              secret={secret}
              onSecret={setSecret}
              onSaveSecret={() => void saveSecret()}
              onRefresh={() => void refreshBackend()}
              onToggleDemo={() => void toggleDemo()}
            />
          )}

          {tab === 'model' && (
            <ModelSettingsPanel
              cfg={cfg}
              provider={provider}
              baseUrl={baseUrl}
              model={model}
              llmKey={llmKey}
              testMsg={testMsg}
              testing={testing}
              models={models}
              modelForm={modelForm}
              onProvider={setProvider}
              onBaseUrl={setBaseUrl}
              onModel={setModel}
              onLlmKey={setLlmKey}
              onModelForm={setModelForm}
              onPickPreset={pickPreset}
              onSave={() => void saveLlm()}
              onClearKey={() => void clearLlmKey()}
              onTest={() => void testLlm()}
              onSaveModel={() => void saveModel()}
              onActivateModel={(id) => void activateModel(id)}
              onRemoveModel={(id) => void removeModel(id)}
            />
          )}
        </div>
      </div>

      {pending && (
        <ImportBackupModal
          pending={pending}
          onCancel={() => setPending(null)}
          onImport={(m) => void runImport(m)}
        />
      )}
    </>
  )
}
