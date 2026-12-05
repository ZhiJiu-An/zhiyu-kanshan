/**
 * 看山伙伴。
 * [MOCK] 皮肤/共同记忆/成长值本地演示；性格面板与桌宠窗口来自后端。
 */

import type { PetState } from '@shared/contracts'
import { ArrowRight, BookOpen, Heart, Sparkles, Utensils, Zap } from 'lucide-react'
import type React from 'react'
import { useState } from 'react'
import type { Persona } from '@/lib/persona'
import type { PetSnapshot } from '@/lib/petSnapshot'
import { PetAvatar } from '@/pet/PetAvatar'
import Heading from '../components/Heading'
import MemoryPanel from '../components/MemoryPanel'
import SubTabs, { SubPanel } from '../components/SubTabs'
import { skins } from '../data'
import PersonalityHighlight, { MOCK_PERSONALITY } from '../PersonalityHighlight'
import PersonaPanel, { type PersonaPage } from '../PersonaPanel'
import { type Page, type PetTab, petStateLabel, petTabs } from '../workspaceStore'

const MEMORY_PAGES = [
  { key: 'memories', label: '记得的事' },
  { key: 'cards', label: '一起看过的卡' }
] as const
type MemoryPage = (typeof MEMORY_PAGES)[number]['key']

interface Props {
  name: string
  skin: number
  preview: number | null
  petState: PetState
  petTab: PetTab
  view: PetSnapshot
  persona: Persona | null
  onPreview: (i: number | null) => void
  onApplySkin: () => void
  onPetTab: (t: PetTab) => void
  onPetTabKey: (e: React.KeyboardEvent) => void
  onFeed: () => void
  onPet: () => void
  onOpenPersonality: () => void
  onGo: (p: Page) => void
}

export default function PetPage({
  name,
  skin,
  preview,
  petState,
  petTab,
  view,
  persona,
  onPreview,
  onApplySkin,
  onPetTab,
  onPetTabKey,
  onFeed,
  onPet,
  onOpenPersonality,
  onGo
}: Props) {
  const active = preview ?? skin
  // 浏览器演示版的桌面浮宠是静态形象，这里顺带说明一下
  const webDemo = (window as unknown as { __mock?: unknown }).__mock !== undefined

  const [personaPage, setPersonaPage] = useState<PersonaPage>('type')
  const [memoryPage, setMemoryPage] = useState<MemoryPage>('memories')
  /** 从性格卡进入时始终落在「类型」子页，保证能看到主/副人格 */
  const openPersonality = () => {
    setPersonaPage('type')
    onOpenPersonality()
  }

  // 性格演示数据只在 Web 演示版使用，桌面端没有真实人格时保持「观察中」
  const demoPersona = webDemo && !persona?.main
  return (
    <>
      <Heading
        label="你好，我是你的看山"
        sub="换的是衣服，不变的是一起读过的世界。"
        action={
          <span className="pill">
            <Heart size={15} />
            陪伴不需要赶进度
          </span>
        }
      />
      <div className="pet-layout">
        <section className="pet-showcase" style={{ background: skins[active].color }}>
          <span className="pill light">
            {preview !== null ? '正在试穿' : '当前装扮'} · {skins[active].tag}
          </span>
          <div className="showcase-stars">
            ✦ <span>✧</span> ✦
          </div>
          <PetAvatar skin={active} state={petState} size={290} label={name} animated={false} />
          <h2>
            {name} <span className="level">Lv.{view.level}</span>
          </h2>
          <p>{skins[active].desc}</p>
          <div className="progress-label">
            <span>本级成长</span>
            <strong>
              {view.progress} <small>/ {view.levelSize}</small>
            </strong>
          </div>
          <div className="progress">
            <i style={{ width: `${Math.round((view.progress / view.levelSize) * 100)}%` }} />
          </div>
          <div className="button-row">
            <button className="button primary" onClick={onFeed}>
              <Utensils size={16} />
              喂一口 · 待用 {view.energyLeft}
            </button>
            <button className="button" onClick={onPet}>
              <Heart size={16} />
              摸摸头
            </button>
          </div>
          {preview !== null && (
            <div className="button-row">
              <button className="button primary" onClick={onApplySkin}>
                应用这套装扮
              </button>
              <button className="text-button" onClick={() => onPreview(null)}>
                取消试穿
              </button>
            </div>
          )}
          <div className="showcase-status">
            当前状态：{petStateLabel[petState]} · 外观不会改变性格
            {webDemo ? ' · Web 演示版仅提供静态形象' : ''}
          </div>
        </section>
        <section>
          <div className="pet-metrics">
            <PersonalityHighlight
              main={persona?.main ?? (demoPersona ? MOCK_PERSONALITY.main : null)}
              recent={persona?.main ? (persona.recent ?? null) : demoPersona ? MOCK_PERSONALITY.recent : null}
              demo={demoPersona}
              onOpen={openPersonality}
            />
            {[
              {
                icon: Utensils,
                label: '饱食度',
                value: `${view.satiety}/${view.satietyMax}`,
                sub: '每 3 小时自然消耗 1 点'
              },
              { icon: Zap, label: '待用能量', value: view.energyLeft, sub: '每收一张知识卡 +1' },
              {
                icon: BookOpen,
                label: '知识卡',
                value: view.cardCount,
                sub: `累计收下 ${view.earned} 张`
              }
            ].map((m) => (
              <div className="panel" key={m.label}>
                <m.icon size={20} />
                <span>{m.label}</span>
                <strong>{m.value}</strong>
                <small>{m.sub}</small>
              </div>
            ))}
          </div>
          <div className="tabs" role="tablist" aria-label="看山伙伴">
            {petTabs.map((t) => (
              <button
                key={t}
                id={`pet-tab-${t}`}
                role="tab"
                aria-selected={petTab === t}
                aria-controls={`pet-panel-${t}`}
                tabIndex={petTab === t ? 0 : -1}
                className={petTab === t ? 'active' : ''}
                onClick={() => onPetTab(t)}
                onKeyDown={onPetTabKey}
              >
                {t}
              </button>
            ))}
          </div>
          {petTab === '衣橱' && (
            <div id="pet-panel-衣橱" role="tabpanel" aria-labelledby="pet-tab-衣橱" className="skin-grid">
              {skins.map((sk, i) => (
                <button
                  key={sk.name}
                  className={`skin-card ${skin === i ? 'selected' : ''} ${preview === i ? 'preview' : ''}`}
                  aria-pressed={skin === i}
                  onClick={() => onPreview(i)}
                  style={{ background: sk.color }}
                >
                  <PetAvatar skin={i} state="idle" size={64} label={sk.name} animated={false} />
                  <strong>{sk.name}</strong>
                  <small>{skin === i ? '✓ 正在穿着' : preview === i ? '试穿中' : '点击试穿'}</small>
                </button>
              ))}
            </div>
          )}
          {petTab === '性格' && (
            <div id="pet-panel-性格" role="tabpanel" aria-labelledby="pet-tab-性格">
              <PersonaPanel page={personaPage} onPageChange={setPersonaPage} />
            </div>
          )}
          {petTab === '共同记忆' && (
            <div id="pet-panel-共同记忆" role="tabpanel" aria-labelledby="pet-tab-共同记忆">
              <SubTabs
                items={MEMORY_PAGES}
                active={memoryPage}
                onChange={setMemoryPage}
                idPrefix="memory"
                label="共同记忆分页"
              />
              <SubPanel idPrefix="memory" itemKey="memories" active={memoryPage}>
                <MemoryPanel />
              </SubPanel>
              <SubPanel idPrefix="memory" itemKey="cards" active={memoryPage}>
                <div className="panel memory-list">
                  <h2>一起看过的卡</h2>
                  {view.memories.length ? (
                    view.memories.map((m) => (
                      <div className="memory" key={m.id}>
                        <span>
                          <Sparkles size={17} />
                        </span>
                        <div>
                          <small>
                            {m.baseName} · {new Date(m.at).toLocaleDateString('zh-CN')}
                          </small>
                          <h3>{m.title}</h3>
                          <p>知识留在这里，陪伴也留在这里。</p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="empty">
                      <Sparkles size={26} />
                      <h3>还没有一起看过的卡</h3>
                      <p>去发现页收下第一张知识卡，这里会留下一起看过的卡。</p>
                      <button className="button primary" onClick={() => onGo('discover')}>
                        去收一张卡
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </SubPanel>
            </div>
          )}
        </section>
      </div>
    </>
  )
}
