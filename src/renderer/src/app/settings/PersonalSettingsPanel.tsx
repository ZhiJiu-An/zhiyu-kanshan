/**
 * 个人设置：用户名称、减少动效，以及备份导出 / 导入 / 重置。
 */

import { Download, Sparkles, Trash2, Upload } from 'lucide-react'
import type { LocalSettings, PetPrefPatch } from './types'

interface Props {
  s: LocalSettings
  patch: (p: Partial<LocalSettings>) => void
  setPref: (p: PetPrefPatch) => void
  onExport: () => void
  onPickImport: (file: File) => void
  onReset: () => void
}

export function PersonalSettingsPanel({ s, patch, setPref, onExport, onPickImport, onReset }: Props) {
  return (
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
        备份包含知识卡、收藏文章、打卡记录与成长数据（存于 IndexedDB），以及界面偏好；不包含知乎密钥与模型 API
        Key。
      </p>
      <div className="button-row settings-actions">
        <button className="button" onClick={onExport}>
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
              if (f) onPickImport(f)
              e.target.value = ''
            }}
          />
        </label>
      </div>
      <button className="text-button danger" onClick={onReset}>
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
  )
}
