// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import MonthStepper from '../../src/components/MonthStepper.vue'

const mountStepper = (modelValue: string, current = '2026-12') =>
  mount(MonthStepper, { props: { modelValue, current } })

describe('MonthStepper', () => {
  it('当前月：显示月份、标记 aria-disabled 且不产生事件', async () => {
    const wrapper = mountStepper('2026-12')
    const label = wrapper.get('.cl-month-label')

    expect(label.text()).toBe('2026年12月')
    expect(label.attributes('aria-label')).toBe('2026年12月，当前月')
    expect(label.attributes('aria-disabled')).toBe('true')
    expect(wrapper.find('.cl-month-dot').exists()).toBe(false)

    await label.trigger('click')
    expect(wrapper.emitted('current')).toBeUndefined()
  })

  it('非当前月：出现圆点、可点击并发出 current 事件', async () => {
    const wrapper = mountStepper('2026-11')
    const label = wrapper.get('.cl-month-label')

    expect(label.attributes('aria-label')).toBe('2026年11月，非当前月，回到本月')
    expect(label.attributes('aria-disabled')).toBeUndefined()
    expect(wrapper.find('.cl-month-dot').exists()).toBe(true)

    await label.trigger('click')
    expect(wrapper.emitted('current')).toHaveLength(1)
  })

  it('箭头发出上个月 / 下个月，并正确处理跨年边界', async () => {
    const wrapper = mountStepper('2026-01')
    const [prev, next] = wrapper.findAll('.cl-month-arrow')

    expect(prev.attributes('aria-label')).toBe('上个月')
    expect(next.attributes('aria-label')).toBe('下个月')

    await prev.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['2025-12'])

    await next.trigger('click')
    expect(wrapper.emitted('update:modelValue')?.[1]).toEqual(['2026-02'])
  })

  it('三个按钮都是 type=button，避免在表单里误提交', () => {
    const wrapper = mountStepper('2026-12')
    for (const button of wrapper.findAll('button')) {
      expect(button.attributes('type')).toBe('button')
    }
  })
})
