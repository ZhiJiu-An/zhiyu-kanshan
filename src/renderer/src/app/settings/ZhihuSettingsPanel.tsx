/**
 * 知乎配置：Access Secret、演示模式与今日额度。
 */

import type { QuotaItem } from '@shared/types'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import type { BackendConfig } from './types'

interface Props {
  cfg: BackendConfig | null
  quota: QuotaItem[]
  secret: string
  onSecret: (v: string) => void
  onSaveSecret: () => void
  onRefresh: () => void
  onToggleDemo: () => void
}

export function ZhihuSettingsPanel({
  cfg,
  quota,
  secret,
  onSecret,
  onSaveSecret,
  onRefresh,
  onToggleDemo
}: Props) {
  return (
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
            {cfg?.hasSecret ? '已读取到密钥，热榜 / 搜索 / 直答都能用' : '还没配，所有真实接口都会失败'}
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
          onChange={(e) => onSecret(e.target.value)}
          placeholder={cfg?.hasSecret ? '已配置' : '粘贴 Access Secret'}
        />
      </label>
      <div className="button-row settings-actions">
        <button className="button primary" onClick={onSaveSecret}>
          <ShieldCheck size={15} />
          保存并验证
        </button>
        <button className="button" onClick={onRefresh}>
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
        <input className="switch" type="checkbox" checked={Boolean(cfg?.demoMode)} onChange={onToggleDemo} />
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
  )
}
