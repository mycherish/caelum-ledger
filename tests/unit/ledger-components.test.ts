// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DayGroup from '../../src/components/DayGroup.vue'
import HeroCard from '../../src/components/HeroCard.vue'
import TransactionRow from '../../src/components/TransactionRow.vue'

describe('HeroCard', () => {
  it('以本月支出为主数字，同时展示收入与结余', () => {
    const wrapper = mount(HeroCard, { props: { expense: 333350, income: 1280000, balance: 946650 } })

    expect(wrapper.get('.cl-hero-caption').text()).toBe('本月支出')
    expect(wrapper.get('.cl-hero-amount').text().replace(/\s+/g, '')).toBe('¥3,333.50')
    expect(wrapper.text()).toContain('¥9,466.50')
    expect(wrapper.text()).toContain('¥12,800.00')
    expect(wrapper.get('.cl-hero-amount').attributes('aria-label')).toBe('支出¥3,333.50')
  })

  it('空账本也显示三个 ¥0.00，不隐藏卡片也不显示破折号', () => {
    const wrapper = mount(HeroCard, { props: { expense: 0, income: 0, balance: 0 } })
    const text = wrapper.text()

    expect(text.match(/¥0\.00/g)).toHaveLength(3)
    expect(text).not.toContain('—')
  })

  it('结余为负用「−」而不是红色（深绿材质上红字对比不足）', () => {
    const wrapper = mount(HeroCard, { props: { expense: 500000, income: 100000, balance: -400000 } })
    const text = wrapper.text()

    expect(text).toContain('−¥4,000.00')
    expect(wrapper.html()).not.toContain('cl-danger')
    expect(wrapper.get('.cl-hero').attributes('data-tone')).toBe('negative')
  })

  it('长支出使用紧凑字阶类，不把完整金额交给裁剪', () => {
    const wrapper = mount(HeroCard, { props: { expense: 99999999999, income: 0, balance: -99999999999 } })

    expect(wrapper.get('.cl-hero-amount').text().replace(/\s+/g, '')).toBe('¥999,999,999.99')
    expect(wrapper.get('.cl-hero-amount').classes()).toContain('cl-hero-amount--xlong')
  })

  it('退款保留净额口径，同时完整说明原支出与退款金额', () => {
    const wrapper = mount(HeroCard, { props: { expense: 333350, income: 500000, balance: 166650, refunded: 50000 } })

    expect(wrapper.get('.cl-hero-refund').text()).toBe('原支出 ¥3,833.50 · 退款 ¥500.00')
    expect(wrapper.get('.cl-hero-amount').text().replace(/\s+/g, '')).toBe('¥3,333.50')
    expect(wrapper.get('.cl-hero-chips').text()).toContain('¥1,666.50')
  })
})

describe('TransactionRow', () => {
  const base = { id: 'tx-1', name: '餐饮', icon: '餐', note: '午饭 · 牛肉面', amount: 3860 }

  it('支出显示 − 与支出色，收入显示 + 与收入色', () => {
    const expense = mount(TransactionRow, { props: { ...base, type: 'expense' } })
    expect(expense.get('.cl-row-amount').text()).toBe('−¥38.60')
    expect(expense.get('.cl-row-amount').classes()).toContain('cl-row-amount--expense')

    const income = mount(TransactionRow, { props: { ...base, id: 'tx-2', amount: 1280000, type: 'income' } })
    expect(income.get('.cl-row-amount').text()).toBe('+¥12,800.00')
    expect(income.get('.cl-row-amount').classes()).toContain('cl-row-amount--income')
  })

  it('备注为空时不渲染备注行，且 aria-label 读「无备注」', () => {
    const wrapper = mount(TransactionRow, { props: { ...base, note: '   ', type: 'expense' } })

    expect(wrapper.find('.cl-row-note').exists()).toBe(false)
    expect(wrapper.get('.cl-row-main').attributes('aria-label')).toBe('编辑：餐饮，无备注，支出 38.60 元')
  })

  it('有备注时渲染备注并带 title 全文，aria-label 用完整备注', () => {
    const wrapper = mount(TransactionRow, { props: { ...base, type: 'expense' } })

    const note = wrapper.get('.cl-row-note')
    expect(note.text()).toBe('午饭 · 牛肉面')
    expect(note.attributes('title')).toBe('午饭 · 牛肉面')
    expect(wrapper.get('.cl-row-main').attributes('aria-label')).toBe('编辑：餐饮，午饭 · 牛肉面，支出 38.60 元')
  })

  it('列表行不再提供删除入口（1.4.4 已迁移到编辑 Sheet）', () => {
    const wrapper = mount(TransactionRow, { props: { ...base, type: 'expense' } })

    expect(wrapper.find('.cl-row-delete').exists()).toBe(false)
    expect(wrapper.findAll('button')).toHaveLength(1)
  })

  it('点整行只发出 edit，不再有 delete 事件', async () => {
    const wrapper = mount(TransactionRow, { props: { ...base, type: 'expense' } })

    await wrapper.get('.cl-row-main').trigger('click')
    expect(wrapper.emitted('edit')).toEqual([['tx-1']])
    expect(wrapper.emitted('delete')).toBeUndefined()
  })
})

describe('DayGroup', () => {
  it('渲染日期标题、当天笔数与当天支出合计', () => {
    const wrapper = mount(DayGroup, {
      props: { label: '今天 · 周日', count: 2, total: 5060 },
      slots: { default: '<div class="row">row</div>' },
    })

    expect(wrapper.get('.cl-day-title').text()).toBe('今天 · 周日')
    expect(wrapper.get('.cl-day-count').text()).toBe('2 笔')
    expect(wrapper.get('.cl-day-total').text()).toBe('−¥50.60')
    expect(wrapper.get('.cl-day-total').attributes('aria-label')).toBe('当日支出合计 50.60 元')
    expect(wrapper.get('.cl-card').attributes('role')).toBe('list')
    expect(wrapper.get('.cl-card').find('.row').exists()).toBe(true)
  })

  it('当天没有支出时右侧显示「—」，不冒充收入', () => {
    const wrapper = mount(DayGroup, { props: { label: '昨天 · 周六', count: 1, total: 0 } })

    expect(wrapper.get('.cl-day-total').text()).toBe('—')
    expect(wrapper.get('.cl-day-total').attributes('aria-label')).toBe('当日没有支出')
  })
})
