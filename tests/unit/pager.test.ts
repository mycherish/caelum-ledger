import { describe, expect, it } from 'vitest'
import { pageOffset, shouldTurn } from '../../src/composables/usePager'

describe('账本与统计有限分页', () => {
  it('两侧向内保持等距，向外拖动阻尼不超过 38px', () => {
    expect(pageOffset(-120, 390, false)).toBe(-120)
    expect(pageOffset(120, 390, true)).toBe(120)
    expect(pageOffset(240, 390, false)).toBeLessThan(38)
    expect(pageOffset(-240, 390, true)).toBeGreaterThan(-38)
    expect(pageOffset(-500, 390, false)).toBe(-390)
  })

  it('短拖、边界、快速反向均不提交，慢拖过三成或同向甩动才提交', () => {
    expect(shouldTurn(-220, 1, 390)).toBe(false)
    expect(shouldTurn(116, 0, 390)).toBe(false)
    expect(shouldTurn(117, 0, 390)).toBe(true)
    expect(shouldTurn(45, .7, 390)).toBe(true)
    expect(shouldTurn(145, -.8, 390)).toBe(false)
  })
})
