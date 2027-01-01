// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  provideHeaderMonth,
  useHeaderMonth,
  type HeaderMonthContext,
} from '../../src/composables/useHeaderMonth'

let context: HeaderMonthContext
let unmount: () => void
const Child = defineComponent({
  setup() {
    context = useHeaderMonth()!
    return () => h('span', context.month.value)
  },
})

function openLedger() {
  const wrapper = mount(
    defineComponent({
      setup() {
        provideHeaderMonth()
        return () => h(Child)
      },
    }),
  )
  unmount = () => wrapper.unmount()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59))
})

afterEach(() => {
  unmount()
  localStorage.removeItem('caelum.ui.header-month')
  vi.useRealTimers()
})

describe('会话内的月份选择', () => {
  it('冷启动忽略旧缓存，重新打开回到本月', () => {
    localStorage.setItem('caelum.ui.header-month', '2026-12')
    vi.setSystemTime(new Date(2027, 0, 1))
    openLedger()
    expect(context.month.value).toBe('2027-01')
    context.shift(-2)
    expect(context.month.value).toBe('2026-11')
    expect(localStorage.getItem('caelum.ui.header-month')).toBe('2026-12')
    unmount()
    openLedger()
    expect(context.month.value).toBe('2027-01')
  })

  it.each([
    [new Date(2026, 11, 31, 23, 59, 59), '2027-01'],
    [new Date(2028, 1, 29, 23, 59, 59), '2028-03'],
    [new Date(2027, 3, 30, 23, 59, 59), '2027-05'],
  ] as const)('本地零点自动切换 %s', (start, expected) => {
    vi.setSystemTime(start)
    openLedger()
    vi.advanceTimersByTime(1000)
    expect(context.month.value).toBe(expected)
    expect(context.current.value).toBe(expected)
  })

  it.each(['focus', 'pageshow', 'visibilitychange'])('%s 恢复时同步，卸载后停止', (event) => {
    openLedger()
    const target = event === 'visibilitychange' ? document : window
    vi.setSystemTime(new Date(2027, 0, 1))
    target.dispatchEvent(new Event(event))
    expect(context.month.value).toBe('2027-01')
    const old = context
    unmount()
    vi.setSystemTime(new Date(2027, 1, 1))
    target.dispatchEvent(new Event(event))
    vi.advanceTimersByTime(86400000)
    expect(old.month.value).toBe('2027-01')
    openLedger()
  })

  it('跨月保留历史选择，回到本月后继续跟随', () => {
    openLedger()
    context.set('2026-10')
    vi.advanceTimersByTime(1000)
    window.dispatchEvent(new Event('pageshow'))
    expect(context.month.value).toBe('2026-10')
    expect(context.current.value).toBe('2027-01')
    context.reset()
    expect(context.month.value).toBe('2027-01')
    vi.setSystemTime(new Date(2027, 1, 1))
    window.dispatchEvent(new Event('focus'))
    expect(context.month.value).toBe('2027-02')
  })
})
