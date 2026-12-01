/**
 * 伙伴设置里的「说话风格」：展示当前来源与示例句，允许切到自定义。
 *
 * 示例句与真实提示词同源（composeVoice），离线、未配置模型时也能看到。
 */
import { useEffect, useState } from 'react'
import type { Persona } from '@/lib/persona'
import { loadPersona } from '@/lib/persona'
import { composeVoice, resolveVoice } from '@/lib/personaPrompt'
import {
  type PersonaVoiceSetting,
  type VoiceSource,
  loadPersonaVoice,
  normalizeCustom,
  savePersonaVoice,
  AVOID_MAX,
  STYLE_MAX
} from '@/lib/personaVoice'

function effective(
  draftSource: VoiceSource,
  setting: PersonaVoiceSetting | null,
  style: string,
  avoid: string
): PersonaVoiceSetting | null {
  if (draftSource === 'custom') return { source: 'custom', style, avoid, updatedAt: setting?.updatedAt ?? 0 }
  return setting ? { ...setting, source: 'cultivated' } : null
}

export function PersonaVoicePanel() {
  const [setting, setSetting] = useState<PersonaVoiceSetting | null>(null)
  const [persona, setPersona] = useState<Persona | null>(null)
  const [draftSource, setDraftSource] = useState<VoiceSource>('cultivated')
  const [style, setStyle] = useState('')
  const [avoid, setAvoid] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [s, p] = await Promise.all([loadPersonaVoice(), loadPersona()])
      if (!alive) return
      setSetting(s)
      setPersona(p)
      setStyle(s?.style ?? '')
      setAvoid(s?.avoid ?? '')
      setDraftSource(s?.source ?? 'cultivated')
      setLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [])

  if (loading) return <p className="settings-note">正在读取人格…</p>

  const current = effective(draftSource, setting, style, avoid)
  const { source } = resolveVoice(current, persona)
  const composed = composeVoice(source, persona, current)
  const type = persona?.main?.type
  const sourceLabel =
    source === 'custom' ? '我自己写' : source === 'cultivated' ? `跟随我的养成${type ? ` · ${type}` : ''}` : '基线语气'

  async function save() {
    const r = await savePersonaVoice({ source: draftSource, style, avoid })
    setSetting(r.setting)
    if (r.truncated) setMessage(`已按上限截断：风格 ${STYLE_MAX} 字、不要做 ${AVOID_MAX} 字`)
    else if (!r.setting && draftSource === 'custom') setMessage('内容为空，已回到跟随养成')
    else setMessage('已保存，下次发送即生效')
    if (!r.setting && draftSource === 'custom') setDraftSource('cultivated')
  }

  return (
    <div className="voice-panel">
      <h3 className="settings-subhead">说话风格</h3>
      <p className="settings-note">
        当前生效：<strong>{sourceLabel}</strong>
        {!persona?.main && '（已归类卡片少于 8 张，先按基线语气说话）'}
      </p>

      <div className="voice-source" role="radiogroup" aria-label="说话风格来源">
        <button
          type="button"
          className={draftSource === 'cultivated' ? 'active' : ''}
          onClick={() => {
            setDraftSource('cultivated')
            setMessage('')
          }}
        >
          跟随我的养成
        </button>
        <button
          type="button"
          className={draftSource === 'custom' ? 'active' : ''}
          onClick={() => {
            setDraftSource('custom')
            setMessage('')
          }}
        >
          我自己写
        </button>
      </div>

      {draftSource === 'custom' && (
        <>
          <label className="voice-field">
            <span>
              说话是什么样
              <small>一句话即可，会原样进入提示词</small>
            </span>
            <textarea
              value={style}
              rows={3}
              placeholder="例如：像同事聊天，先给结论，少用术语"
              onChange={(e) => {
                setStyle(e.target.value)
                setMessage('')
              }}
            />
            <em className="voice-counter">
              {Array.from(style).length}/{STYLE_MAX}
            </em>
          </label>
          <label className="voice-field">
            <span>
              不要做什么
              <small>可选，用逗号或换行分隔</small>
            </span>
            <textarea
              value={avoid}
              rows={2}
              placeholder="例如：别列清单，别用感叹号"
              onChange={(e) => {
                setAvoid(e.target.value)
                setMessage('')
              }}
            />
            <em className="voice-counter">
              {Array.from(avoid).length}/{AVOID_MAX}
            </em>
          </label>
          <div className="button-row">
            <button type="button" className="button primary" onClick={() => void save()}>
              保存风格
            </button>
            <button
              type="button"
              className="button subtle"
              onClick={() => {
                const n = normalizeCustom(style, avoid)
                setStyle(n.style)
                setAvoid(n.avoid)
                setMessage('已整理空白与空行')
              }}
            >
              整理一下
            </button>
          </div>
        </>
      )}

      <div className="voice-preview">
        <span className="overline">示例句</span>
        <ul>
          {composed.examples.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>
      {message && <p className="settings-note">{message}</p>}
    </div>
  )
}