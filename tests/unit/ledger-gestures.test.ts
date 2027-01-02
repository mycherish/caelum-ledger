import { describe, expect, it } from 'vitest'
import { axisOf, reached } from '../../src/composables/useLedgerGestures'

describe('快捷手势判定', () => {
  it('轻微抖动不抢点击，斜向不抢列表，双向主轴一致', () => {
    expect(axisOf(6, 6)).toBe('pending')
    expect(axisOf(10, -10)).toBe('diagonal')
    expect(axisOf(-27, 20)).toBe('x')
    expect(axisOf(-20, 27)).toBe('y')
  })

  it('距离足够或同向快甩，反向、短促和慢拖均不提交', () => {
    expect(reached(48, 0, 48)).toBe(true)
    expect(reached(24, .55, 48)).toBe(true)
    expect(reached(23, 3, 48)).toBe(false)
    expect(reached(35, -.8, 48)).toBe(false)
    expect(reached(39, .8, 98, 40, .6)).toBe(false)
    expect(reached(40, .59, 98, 40, .6)).toBe(false)
  })
})
