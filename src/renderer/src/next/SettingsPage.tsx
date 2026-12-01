/**
 * 设置页：左侧二级导航 + 右侧配置面板
 *
 * [BACKEND] 知乎账号 Access Secret、归类模型配置与连通测试、演示模式、桌宠玩法开关、
 *           今日额度、桌宠窗口开关（由外层侧边栏负责）
 * [MOCK] 改名 / 专注 / 静音 / 减少动效 / 提醒频率 / 本地 JSON 导出导入 / 重置
 */

import type { PetQuietHours, PetReminders } from '@shared/petConfig'
import type { QuotaItem } from '@shared/types'
import {
  Cpu,
  Download,
  PawPrint,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  Utensils,
  Zap
} from 'lucide-react'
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
import { type Energy, energyLeft, feedOnce, loadEnergy, SATIETY_MAX } from '@/lib/petEnergy'

type Provider = 'deepseek' | 'dashscope' | 'openai' | 'ollama' | 'custom'

const PRESETS: Record<
  Exclude<Provider, 'custom'>,
  { label: string; baseUrl: string; model: string; hint: string }
> = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hint: '便宜、中文好，归类够用'
  },
  dashscope: {
    label: '阿里百炼',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    hint: '通义千问，也可填 qwen3-vl-plus 之类'
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    hint: '需要能访问外网'
  },
  ollama: {
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    hint: '本机跑，不需要 Key；先 ollama pull 好模型'
  }
}

const TABS = [
  { id: 'pet', label: '伙伴设置', desc: '名字、状态与陪伴方式', icon: PawPrint },
  { id: 'personal', label: '个人设置', desc: '动效、备份与本地数据', icon: UserRound },
  { id: 'zhihu', label: '知乎配置', desc: '账号密钥与今日额度', icon: ShieldCheck },
  { id: 'model', label: '模型配置', desc: '内容归类使用的模型', icon: Cpu }
] as const

type TabId = (typeof TABS)[number]['id']

export interface LocalSettings {
  name: string
  userName: string
  quiet: boolean
  muted: boolean
  reduced: boolean
  reminders: PetReminders
  quietHours: PetQuietHours
}

interface Props {
  s: LocalSettings
  patch: (p: Partial<LocalSettings>) => void
  notify: (t: string) => void
  snapshot: unknown
  onImport: (data: unknown) => void
  onReset: () => void
}

interface BackendConfig {
  demoMode: boolean
  hasSecret: boolean
  hasLlmKey: boolean
  pet: {
    feed: boolean
    energy: boolean
    skin?: number
    quiet?: boolean
    muted?: boolean
    reminders?: PetReminders
    quietHours?: PetQuietHours
    reduced?: boolean
  }
  llm: { provider: string; baseUrl: string; model: string }
  customModels?: SavedModelView[]
}

/** 主进程返回的自定义模型（不含 Key 本身） */
interface SavedModelView {
  id: string
  label: string
  baseUrl: string
  model: string
  hasKey: boolean
}

interface ModelForm {
  id: string
  label: string
  baseUrl: string
  model: string
  apiKey: string
}

type PetPrefPatch = {
  quiet?: boolean
  muted?: boolean
  reduced?: boolean
  reminders?: PetReminders
  quietHours?: PetQuietHours
}

export default function SettingsPage({ s, patch, notify, snapshot, onImport, onReset }: Props) {
  const [tab, setTab] = useState<TabId>('pet')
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
    notify(llmKey.trim() ? '模型配置已保存，Key 已写入 .env' : '模型配置已保存')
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
    await window.api.setConfig({ demoMode: !cfg.demoMode })
    notify(cfg.demoMode ? '已关闭演示模式' : '已开启演示模式')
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
      if (pending.prefs) onImport(pending.prefs)
      notify(
        `${mode === 'replace' ? '已替换' : '已合并'} · 知识卡 ${stats.cards} 张、收藏 ${stats.readingItems} 篇、打卡 ${stats.visits} 天`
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
            <section className="panel settings-panel">
              <div className="settings-panel-head">
                <h2>伙伴设置</h2>
                <p>看山的名字、状态与陪伴方式，会同步到桌面浮宠。</p>
              </div>
              <label className="setting-row">
                <span>
                  <strong>看山的名字</strong>
                  <small>它会带着这个名字与你一起成长</small>
                </span>
                <input value={s.name} maxLength={12} onChange={(e) => patch({ name: e.target.value })} />
              </label>
              {[
                { key: 'quiet' as const, label: '专注模式', sub: '桌面看山暂停主动冒泡，点击仍可互动' },
                {
                  key: 'muted' as const,
                  label: '降低打扰',
                  sub: '暂停主动冒泡，与浮宠右键「安静 30 分钟」共用状态'
                }
              ].map((x) => (
                <label className="setting-row" key={x.key}>
                  <span>
                    <strong>{x.label}</strong>
                    <small>{x.sub}</small>
                  </span>
                  <input
                    className="switch"
                    type="checkbox"
                    checked={Boolean(s[x.key])}
                    onChange={(e) => setPref({ [x.key]: e.target.checked } as PetPrefPatch)}
                  />
                </label>
              ))}
              <label className="setting-row">
                <span>
                  <strong>主动提醒频率</strong>
                  <small>决定桌面看山主动冒泡的次数与最短间隔，选择关闭后不再主动冒泡</small>
                </span>
                <select
                  value={s.reminders}
                  onChange={(e) => setPref({ reminders: e.target.value as PetReminders })}
                >
                  <option value="high">高频（每天最多 3 次）</option>
                  <option value="low">低频（每天 1 次）</option>
                  <option value="off">关闭主动提醒</option>
                </select>
              </label>
              <label className="setting-row">
                <span>
                  <strong>安静时段</strong>
                  <small>这段时间不主动冒泡，点击与右键仍然可用</small>
                </span>
                <input
                  className="switch"
                  type="checkbox"
                  checked={s.quietHours.enabled}
                  onChange={(e) => setPref({ quietHours: { ...s.quietHours, enabled: e.target.checked } })}
                />
              </label>
              {s.quietHours.enabled && (
                <div className="setting-row">
                  <span>
                    <strong>安静时段范围</strong>
                    <small>支持跨午夜，例如 23:00 到 08:00</small>
                  </span>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <input
                      type="time"
                      value={s.quietHours.start}
                      onChange={(e) => setPref({ quietHours: { ...s.quietHours, start: e.target.value } })}
                    />
                    <span>—</span>
                    <input
                      type="time"
                      value={s.quietHours.end}
                      onChange={(e) => setPref({ quietHours: { ...s.quietHours, end: e.target.value } })}
                    />
                  </span>
                </div>
              )}

              <h3 className="settings-subhead">桌宠玩法</h3>
              <p className="settings-note">
                两项都是附加的娱乐设定，不是必须做的事。全部关掉后，桌宠照常发现内容、收卡、学知识。
              </p>
              <label className="setting-row">
                <span>
                  <strong>喂食互动</strong>
                  <small>右键菜单里出现「喂食」，可以喂它吃小鱼</small>
                </span>
                <input
                  className="switch"
                  type="checkbox"
                  checked={cfg?.pet.feed !== false}
                  onChange={() => void togglePet('feed')}
                />
              </label>
              <label className="setting-row">
                <span>
                  <strong>饱食度与能量</strong>
                  <small>
                    每收下一张知识卡 +1 能量，1 能量喂一次；饱食度上限 {SATIETY_MAX}，每 3 小时掉 1 点
                  </small>
                </span>
                <input
                  className="switch"
                  type="checkbox"
                  checked={cfg?.pet.energy !== false}
                  onChange={() => void togglePet('energy')}
                />
              </label>
              {cfg?.pet.feed !== false && (
                <div className="setting-row">
                  <span>
                    <strong>
                      <Utensils size={14} /> 饱食度 {energy?.satiety ?? 0}/{SATIETY_MAX}
                    </strong>
                    <small>
                      <Zap size={12} /> 待用能量 {energy ? energyLeft(energy) : 0}
                    </small>
                  </span>
                  <button
                    className="button"
                    onClick={() => void feedNow()}
                    disabled={cfg?.pet.energy === false}
                  >
                    喂一次
                  </button>
                </div>
              )}
            </section>
          )}

          {tab === 'personal' && (
            <section className="panel settings-panel">
              <div className="settings-panel-head">
                <h2>个人设置</h2>
                <p>动效与本地数据管理。阅读记录、打卡和宠物成长只保存在当前设备。</p>
              </div>
              <label className="setting-row">
                <span>
                  <strong>用户名称</strong>
                  <small>显示在窗口左下角，用来标记这台设备上的你</small>
                </span>
                <input
                  value={s.userName}
                  maxLength={12}
                  placeholder="好奇的探索者"
                  onChange={(e) => patch({ userName: e.target.value })}
                />
              </label>
              <label className="setting-row">
                <span>
                  <strong>减少动态效果</strong>
                  <small>主窗口与浮宠都停止浮动和过渡动效</small>
                </span>
                <input
                  className="switch"
                  type="checkbox"
                  checked={Boolean(s.reduced)}
                  onChange={(e) => setPref({ reduced: e.target.checked })}
                />
              </label>

              <h3 className="settings-subhead">本地数据与隐私</h3>
              <p className="settings-note">
                备份包含知识卡、收藏文章、打卡记录与成长数据（存于
                IndexedDB），以及界面偏好；不包含知乎密钥与模型 API Key。
              </p>
              <div className="button-row settings-actions">
                <button className="button" onClick={exportBackup}>
                  <Download size={16} />
                  导出备份
                </button>
                <label className="button upload-label">
                  <Upload size={16} />
                  导入备份
                  <input
                    type="file"
                    accept="application/json"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void pickImport(f)
                      e.target.value = ''
                    }}
                  />
                </label>
              </div>
              <button className="text-button danger" onClick={resetAll}>
                <Trash2 size={15} />
                重置本地数据
              </button>
              <p className="settings-note">重置会清空知识卡与收藏文章，清空前自动导出一份备份。</p>

              <div className="soft-box" style={{ marginBottom: 0 }}>
                <Sparkles />
                <h3>关于真实与演示</h3>
                <p>
                  知乎账号、热榜、搜索、直答、归类模型与额度是真实后端能力；阅读进度、打卡、成长、皮肤、共同记忆目前是本地演示。
                </p>
              </div>
            </section>
          )}

          {tab === 'zhihu' && (
            <section className="panel settings-panel">
              <div className="settings-panel-head">
                <h2>知乎配置</h2>
                <p>
                  在知乎开放平台生成 Access Secret 后粘到这里。保存时由主进程写回项目根 <code>.env</code>
                  ，也可以直接编辑 .env 的 <code>ZHIHU_ACCESS_SECRET</code>。
                </p>
              </div>
              <div className="setting-row">
                <span>
                  <strong>连接状态</strong>
                  <small>
                    {cfg?.hasSecret
                      ? '已读取到密钥，热榜 / 搜索 / 直答都能用'
                      : '还没配，所有真实接口都会失败'}
                  </small>
                </span>
                <span className={`pill ${cfg?.hasSecret ? '' : 'light'}`}>
                  {cfg?.hasSecret ? '已连接' : '未配置'}
                </span>
              </div>
              <label className="setting-row">
                <span>
                  <strong>Access Secret</strong>
                  <small>
                    {cfg?.hasSecret ? '已配置，要换就粘新的（会覆盖 .env 中的值）' : '粘贴知乎开放平台的密钥'}
                  </small>
                </span>
                <input
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={cfg?.hasSecret ? '已配置' : '粘贴 Access Secret'}
                />
              </label>
              <div className="button-row settings-actions">
                <button className="button primary" onClick={() => void saveSecret()}>
                  <ShieldCheck size={15} />
                  保存并验证
                </button>
                <button className="button" onClick={() => void refreshBackend()}>
                  <RefreshCw size={14} />
                  刷新额度
                </button>
              </div>

              <h3 className="settings-subhead">运行模式</h3>
              <label className="setting-row">
                <span>
                  <strong>演示模式</strong>
                  <small>开启后全部走本地快照，不消耗任何额度（现场断网也能演）</small>
                </span>
                <input
                  className="switch"
                  type="checkbox"
                  checked={Boolean(cfg?.demoMode)}
                  onChange={() => void toggleDemo()}
                />
              </label>

              <h3 className="settings-subhead">今日额度</h3>
              {quota.length === 0 ? (
                <p className="settings-note">未获取到额度（演示模式下不查询接口）</p>
              ) : (
                <div>
                  {quota.map((q) => (
                    <div className="setting-row" key={q.APIID}>
                      <span>
                        <strong>{q.APIName}</strong>
                        <small>
                          {q.RemainingQuota} / {q.TotalQuota}
                        </small>
                      </span>
                      <div className="progress" style={{ width: 120 }}>
                        <i style={{ width: `${(q.RemainingQuota / Math.max(q.TotalQuota, 1)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {tab === 'model' && (
            <section className="panel settings-panel">
              <div className="settings-panel-head">
                <h2>模型配置</h2>
                <p>
                  任何 OpenAI 兼容端点都行，包括本机 Ollama。不占知乎直答额度；不配就退回关键词规则。Key
                  保存时写回项目根 .env。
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
                  <button key={p} className={provider === p ? 'active' : ''} onClick={() => pickPreset(p)}>
                    {PRESETS[p].label}
                  </button>
                ))}
                <button
                  className={provider === 'custom' ? 'active' : ''}
                  onClick={() => setProvider('custom')}
                >
                  自定义
                </button>
              </div>
              <p className="fine-print">
                {provider === 'custom'
                  ? '填任意 OpenAI 兼容地址，例如自建 vLLM / LM Studio'
                  : PRESETS[provider].hint}
              </p>
              <label className="setting-row">
                <span>
                  <strong>Base URL</strong>
                  <small>以 /v1 结尾的兼容地址</small>
                </span>
                <input
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://…/v1"
                />
              </label>
              <label className="setting-row">
                <span>
                  <strong>模型名</strong>
                  <small>deepseek-chat / qwen-plus / qwen2.5:7b</small>
                </span>
                <input value={model} onChange={(e) => setModel(e.target.value)} />
              </label>
              <label className="setting-row">
                <span>
                  <strong>API Key</strong>
                  <small>
                    {cfg?.hasLlmKey
                      ? '已配置，留空则继续沿用'
                      : provider === 'ollama'
                        ? '本地可留空'
                        : '保存后写入 .env（LLM_API_KEY）'}
                  </small>
                </span>
                <input
                  type="password"
                  value={llmKey}
                  onChange={(e) => setLlmKey(e.target.value)}
                  placeholder={cfg?.hasLlmKey ? '已配置' : 'sk-…'}
                />
              </label>
              <div className="button-row settings-actions">
                <button className="button primary" onClick={() => void saveLlm()}>
                  保存配置
                </button>
                <button className="button" onClick={() => void testLlm()} disabled={testing}>
                  {testing ? '连接中…' : '测试连接'}
                </button>
              </div>
              {testMsg && <p className="fine-print">{testMsg}</p>}

              <h3 className="settings-subhead">我的模型</h3>
              <p className="settings-note">
                可以保存多条自定义端点，随时切换；每条 Key 会写回 .env（LLM_KEY_&lt;ID&gt;），config.json
                不保存密钥。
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
                          <button className="button" onClick={() => void activateModel(m.id)}>
                            使用
                          </button>
                        )}
                        <button
                          className="button"
                          onClick={() =>
                            setModelForm({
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
                          onClick={() => void removeModel(m.id)}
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
                      onChange={(e) => setModelForm({ ...modelForm, label: e.target.value })}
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
                      onChange={(e) => setModelForm({ ...modelForm, baseUrl: e.target.value })}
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
                      onChange={(e) => setModelForm({ ...modelForm, model: e.target.value })}
                    />
                  </label>
                  <label className="setting-row">
                    <span>
                      <strong>API Key</strong>
                      <small>
                        {modelForm.id
                          ? '留空则沿用这条模型已有的 Key'
                          : '本地 Ollama 可留空；保存后写入 .env'}
                      </small>
                    </span>
                    <input
                      type="password"
                      value={modelForm.apiKey}
                      placeholder={modelForm.id ? '留空沿用' : 'sk-…'}
                      onChange={(e) => setModelForm({ ...modelForm, apiKey: e.target.value })}
                    />
                  </label>
                  <div className="button-row settings-actions">
                    <button className="button primary" onClick={() => void saveModel()}>
                      {modelForm.id ? '保存修改' : '保存模型'}
                    </button>
                    <button className="button" onClick={() => setModelForm(null)}>
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  className="button settings-actions"
                  onClick={() => setModelForm({ id: '', label: '', baseUrl: '', model: '', apiKey: '' })}
                >
                  新增模型
                </button>
              )}
            </section>
          )}
        </div>
      </div>

      {pending && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setPending(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-label="选择导入方式">
            <span className="modal-icon">
              <Upload />
            </span>
            <h2>要怎样导入这份备份？</h2>
            <p>
              备份含知识卡 {pending.payload.cards.length} 张、收藏文章 {pending.payload.readingItems.length}{' '}
              篇、打卡 {pending.payload.visits.length} 天
              {pending.exportedAt ? ` · 导出于 ${new Date(pending.exportedAt).toLocaleString('zh-CN')}` : ''}
              。
            </p>
            <div className="soft-box">
              <h3>合并（推荐）</h3>
              <p>保留现有内容，同一条记录以备份为准。适合把另一台设备的知识卡并过来。</p>
            </div>
            <div className="soft-box">
              <h3>替换</h3>
              <p>先清空现有知识卡与收藏文章，再写入备份内容。适合换机迁移或回滚一次误删。</p>
            </div>
            <div className="button-row settings-actions">
              <button className="button primary" onClick={() => void runImport('merge')}>
                合并导入
              </button>
              <button className="button" onClick={() => void runImport('replace')}>
                替换导入
              </button>
              <button className="text-button" onClick={() => setPending(null)}>
                取消
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  )
}
