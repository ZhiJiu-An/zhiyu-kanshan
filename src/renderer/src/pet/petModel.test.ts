import { PET_SIZES } from '@shared/petLayout'
import { describe, expect, it } from 'vitest'
import { modeOf } from './petModel'

describe('桌宠窗口档位', () => {
  it('聊天面板占用独立的 chat 档位', () => {
    expect(modeOf('chat')).toBe('chat')
    expect(PET_SIZES.chat.width).toBeGreaterThan(PET_SIZES.bubble.width)
    expect(PET_SIZES.chat.height).toBeGreaterThan(PET_SIZES.bubble.height)
  })

  it('其他阶段仍映射到原档位', () => {
    expect(modeOf('idle')).toBe('idle')
    expect(modeOf('teaser')).toBe('compact')
    expect(modeOf('list')).toBe('bubble')
    expect(modeOf('card')).toBe('bubble')
  })
})
