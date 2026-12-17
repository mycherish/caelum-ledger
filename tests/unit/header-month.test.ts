// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { defineComponent, h, nextTick } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentMonthKey } from '../../src/domain/date'
import {
  HEADER_MONTH_STORAGE_KEY, provideHeaderMonth, useHeaderMonth, type HeaderMonthContext,
} from '../../src/composables/useHeaderMonth'

let contexts: HeaderMonthContext[] = []
let wrappers: Array<{ unmount: () => void }> = []

const Host = defineComponent({
  setup() {
    const context = provideHeaderMonth()
    contexts.push(context)
    const child = useHeaderMonth()
    return () => h('span', child?.month.value ?? 'missing')
  },
})

function mountHeader() {
  const wrapper = mount(Host)
  wrappers.push(wrapper)
  return wrapper
}

beforeEach(() => {
  contexts = []
  wrappers = []
  window.localStorage.clear()
})

afterEach(() => {
  for (const wrapper of wrappers) wrapper.unmount()
  wrappers = []
  window.localStorage.clear()
  vi.restoreAllMocks()
})

describe('顶栏月份上下文的重进恢复', () => {
  it('用户切到历史月份后卸载重新进入，恢复该月份而不是重置到当前月', async () => {
    mountHeader()
    const first = contexts.at(-1)!
    expect(first.month.value).toBe(currentMonthKey())

    first.set('2026-11')
    await nextTick()
    expect(window.localStorage.getItem(HEADER_MONTH_STORAGE_KEY)).toBe('2026-11')
    wrappers[0].unmount()

    mountHeader()
    const reopened = contexts.at(-1)!
    expect(reopened.month.value).toBe('2026-11')
    expect(reopened.month.value).not.toBe(currentMonthKey())
  })

  it('shift 跨年与 reset 回到本月都会写回存储，供下一次进入使用', async () => {
    mountHeader()
    const context = contexts.at(-1)!
    context.set('2026-01'); await nextTick()
    context.shift(-1); await nextTick()
    expect(context.month.value).toBe('2025-12')
    expect(window.localStorage.getItem(HEADER_MONTH_STORAGE_KEY)).toBe('2025-12')

    context.reset(); await nextTick()
    expect(context.month.value).toBe(currentMonthKey())
    expect(window.localStorage.getItem(HEADER_MONTH_STORAGE_KEY)).toBe(currentMonthKey())
  })

  it('存储值不是合法 YYYY-MM 时不崩溃，回落到当前月', () => {
    window.localStorage.setItem(HEADER_MONTH_STORAGE_KEY, '2026-13')
    mountHeader()
    expect(contexts.at(-1)!.month.value).toBe(currentMonthKey())
  })

  it('localStorage 读取/写入抛错（隐私模式或受限）时月份切换仍可用', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    mountHeader()
    const context = contexts.at(-1)!
    expect(context.month.value).toBe(currentMonthKey())
    expect(() => context.set('2026-11')).not.toThrow()
    await nextTick()
    expect(context.month.value).toBe('2026-11')
  })
})
