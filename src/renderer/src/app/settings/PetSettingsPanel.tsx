/**
 * 伙伴设置：名字、专注/降低打扰、主动提醒、安静时段与桌宠玩法。
 */

import type { PetReminders } from '@shared/petConfig'
import { Utensils, Zap } from 'lucide-react'
import { type Energy, energyLeft, SATIETY_MAX } from '@/lib/petEnergy'
import type { BackendConfig, LocalSettings, PetPrefPatch } from './types'
import { PersonaVoicePanel } from './PersonaVoicePanel'

interface Props {
  s: LocalSettings
  patch: (p: Partial<LocalSettings>) => void
  setPref: (p: PetPrefPatch) => void
  cfg: BackendConfig | null
  energy: Energy | null
  onTogglePet: (key: 'feed' | 'energy') => void
  onFeed: () => void
}

export function PetSettingsPanel({ s, patch, setPref, cfg, energy, onTogglePet, onFeed }: Props) {
  // 浏览器演示版（mock 后端）没有真正的桌宠窗口，只渲染静态形象
  const webDemo = (window as unknown as { __mock?: unknown }).__mock !== undefined
  return (
    <section className="panel settings-panel">
      <div className="settings-panel-head">
        <h2>伙伴设置</h2>
        <p>看山的名字、状态与陪伴方式，会同步到桌面浮宠。</p>
      </div>
      {webDemo && (
        <p className="settings-note">
          Web 演示版的桌面浮宠为静态形象，不提供待机呼吸等动态效果；桌面客户端保留完整动画。
        </p>
      )}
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
        <select value={s.reminders} onChange={(e) => setPref({ reminders: e.target.value as PetReminders })}>
          <option value="high">高频（每天最多 3 次）</option>
          <option value="low">低频（每天 1 次）</option>
          <option value="off">关闭主动提醒</option>
        </select>
      </label>
      <label className="setting-row">
        <span>
          <strong>待办闹钟</strong>
          <small>
            每条待办可以单独定一个提醒时刻，到点由桌面看山冒泡通知。它独立于上面的主动冒泡：
            不占次数，也不受专注模式与安静时段影响
          </small>
        </span>
        <input
          className="switch"
          type="checkbox"
          checked={s.todoReminder !== false}
          onChange={(e) => setPref({ todoReminder: e.target.checked })}
        />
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
          onChange={() => onTogglePet('feed')}
        />
      </label>
      <label className="setting-row">
        <span>
          <strong>饱食度与能量</strong>
          <small>每收下一张知识卡 +1 能量，1 能量喂一次；饱食度上限 {SATIETY_MAX}，每 3 小时掉 1 点</small>
        </span>
        <input
          className="switch"
          type="checkbox"
          checked={cfg?.pet.energy !== false}
          onChange={() => onTogglePet('energy')}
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
          <button className="button" onClick={onFeed} disabled={cfg?.pet.energy === false}>
            喂一次
          </button>
        </div>
      )}

      <PersonaVoicePanel />
    </section>
  )
}
