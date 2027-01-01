// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { nextTick, ref } from 'vue'
import { HEADER_MONTH_KEY } from '../../src/composables/useHeaderMonth'
import AppTopBar from '../../src/components/AppTopBar.vue'
import LedgerView from '../../src/views/LedgerView.vue'
import { RECORD_GESTURE_CONTEXT, type RecordGestureContext } from '../../src/composables/useRecordGesture'
import { DEFAULT_CATEGORIES } from '../../src/domain/categories'
import type { Transaction } from '../../src/domain/types'

const repo = vi.hoisted(() => ({
  entries: vi.fn(), categories: vi.fn(), entryCount: vi.fn(),
}))
vi.mock('../../src/repositories/ledger', () => ({ ledgerRepository: repo }))

const ROWS: Transaction[] = [
  { id: 'a', type: 'expense', amount: 100, categoryId: 'expense-0', date: '2026-12-17', time: '08:30', project: 'Coffee', note: '早晨拿铁', createdAt: 1, updatedAt: 1 },
  { id: 'b', type: 'expense', amount: 200, categoryId: 'expense-1', date: '2026-12-16', time: '12:00', project: 'SubWay', note: '工作午餐', createdAt: 2, updatedAt: 2 },
  { id: 'c', type: 'expense', amount: 300, categoryId: 'expense-3', date: '2026-12-15', project: undefined, note: 'Netflix 月费', createdAt: 3, updatedAt: 3 },
  { id: 'd', type: 'expense', amount: 400, categoryId: 'expense-1', date: '2026-12-14', time: '10:00', project: 'Coffee', note: '周末午餐', createdAt: 4, updatedAt: 4 },
]
const Blank = { render: () => null }
const wrappers: Array<{ unmount: () => void }> = []

async function mountLedger(provide: Record<string, unknown> = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank },
      { path: '/record', component: Blank, meta: { overlay: true } },
      { path: '/statistics', component: Blank },
      { path: '/settings', component: Blank },
    ],
  })
  await router.push('/'); await router.isReady()
  const wrapper = mount(LedgerView, { global: { plugins: [router], provide }, attachTo: document.body })
  wrappers.push(wrapper)
  await flushPromises(); await nextTick()
  return wrapper
}
const rowIds = (wrapper: Awaited<ReturnType<typeof mountLedger>>) => wrapper.findAll('.cl-row-main').map((row) => row.attributes('aria-label')?.split('，')[0])

describe('LedgerView 搜索与分类筛选集成', () => {
  beforeEach(() => {
    repo.entries.mockReset().mockResolvedValue(ROWS.map((row) => ({ ...row })))
    repo.categories.mockReset().mockResolvedValue(DEFAULT_CATEGORIES.map((row) => ({ ...row })))
    repo.entryCount.mockReset().mockResolvedValue(ROWS.length)
  })
  afterEach(() => { for (const wrapper of wrappers) wrapper.unmount(); wrappers.length = 0 })

  it('日期与搜索相交，重选只清日期，日历不重查数据库', async () => {
    const month = ref('2026-12')
    const view = await mountLedger({ [HEADER_MONTH_KEY]: { month, current: month } })
    const total = view.get('.cl-hero-amount').text()
    await view.get('.controls [aria-expanded]').trigger('click')
    const day = view.get('[data-date="2026-12-17"]')
    await day.trigger('click')
    expect(rowIds(view)).toHaveLength(1)
    await view.get('.ledger-search-toggle').trigger('click')
    await view.get('.ledger-search input').setValue('午餐')
    expect(rowIds(view)).toHaveLength(0)
    await day.trigger('click')
    expect(rowIds(view)).toHaveLength(2)
    expect(view.get('.cl-hero-amount').text()).toBe(total)
    expect(repo.entries).toHaveBeenCalledTimes(1)
  })

  it('首屏折叠搜索和明细，关闭搜索后恢复全部流水及按钮焦点', async () => {
    repo.entryCount.mockResolvedValue(162)
    const view = await mountLedger()
    const toggle = view.get('.ledger-search-toggle')
    const search = view.get('.ledger-search input')
    expect(search.isVisible()).toBe(false)
    expect(view.get('.ledger-other-month-hint').isVisible()).toBe(false)
    await view.get('.cl-hero-toggle').trigger('click')
    expect(view.get('.ledger-other-month-hint').isVisible()).toBe(true)
    await toggle.trigger('click')
    await nextTick()
    expect(document.activeElement).toBe(search.element)
    await search.setValue('拿铁')
    expect(rowIds(view)).toHaveLength(1)
    await search.trigger('keydown', { key: 'Escape' })
    expect(rowIds(view)).toHaveLength(4)
    expect(search.isVisible()).toBe(false)
    expect(document.activeElement).toBe(toggle.element)
  })

  it('到账月只有退款时仍可搜索原备注，展示净退回并链接至对应退款', async () => {
    repo.entries.mockResolvedValue([{ ...ROWS[0], type: 'refund', id: 'r', transactionId: 'a', note: '补差', originalNote: '拿铁' }])
    const wrapper = await mountLedger()
    expect(wrapper.get('.cl-hero-caption').text()).toBe('本月净退回')
    expect(wrapper.get('.cl-hero-chips').text()).toContain('收入¥0.00')
    expect(wrapper.get('.cl-hero-chips').text()).toContain('结余¥1.00')
    expect(wrapper.get('.cl-hero-amount').text()).toContain('+¥1.00')
    expect(wrapper.get('.cl-day-total').text()).toBe('净退回 +¥1.00')
    await wrapper.get('.ledger-search input').setValue('拿铁')
    expect(wrapper.get('.cl-row-amount').text()).toBe('+¥1.00')
    await wrapper.get('.cl-row-main').trigger('click')
    await flushPromises()
    expect(wrapper.vm.$route.query).toMatchObject({ id: 'a', refundId: 'r' })
  })

  it('输入实时只搜项目和备注：忽略大小写与首尾空格，部分关键词即可匹配项目或备注', async () => {
    const wrapper = await mountLedger()
    const search = wrapper.get('.ledger-search input')
    expect(search.attributes('placeholder')).toBe('搜索项目或备注')
    expect(rowIds(wrapper)).toEqual(['编辑：Coffee', '编辑：SubWay', '编辑：居住', '编辑：Coffee'])

    await search.setValue('  cof  '); await nextTick()
    expect(rowIds(wrapper)).toEqual(['编辑：Coffee', '编辑：Coffee'])
    await search.setValue('WAY'); await nextTick()
    expect(rowIds(wrapper)).toEqual(['编辑：SubWay'])
    await search.setValue('月费'); await nextTick()
    expect(rowIds(wrapper)).toEqual(['编辑：居住'])
    await search.setValue('餐饮'); await nextTick()
    expect(rowIds(wrapper)).toEqual([])
    expect(wrapper.get('.cl-empty-title').text()).toBe('没有匹配的账单')
  })

  it('当前月只占全部记录一部分时，明确提示其他月份还有多少笔，避免误判历史导入丢失', async () => {
    repo.entryCount.mockResolvedValue(159)
    repo.entries.mockResolvedValue([ROWS[0]])
    const wrapper = await mountLedger()

    expect(wrapper.get('.ledger-other-month-hint').text()).toContain('其他月份还有 158 笔')
    expect(wrapper.get('.ledger-other-month-hint').text()).toContain('切换月份')
    await wrapper.get('.ledger-search input').setValue('不会命中')
    await nextTick()
    expect(wrapper.get('.ledger-other-month-hint').text()).toContain('其他月份还有 158 笔')
  })

  it('从有结果变为零结果时，把无结果空态滚入视野；有结果或空态切换不重复滚动', async () => {
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined)
    try {
      const wrapper = await mountLedger()
      expect(scrollIntoView).not.toHaveBeenCalled()
      const search = wrapper.get('.ledger-search input')

      await search.setValue('餐饮'); await nextTick()
      expect(wrapper.get('.cl-empty-title').text()).toBe('没有匹配的账单')
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView.mock.contexts[0]).toBe(wrapper.get('.cl-empty').element)
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: 'nearest' })

      await search.setValue('月费'); await nextTick()
      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      await search.setValue('不存在'); await nextTick()
      expect(scrollIntoView).toHaveBeenCalledTimes(2)

      const clear = wrapper.findAll('button').find((button) => button.text() === '清除筛选')!
      await clear.trigger('click'); await nextTick()
      expect(scrollIntoView).toHaveBeenCalledTimes(2)
    } finally {
      scrollIntoView.mockRestore()
    }
  })

  it('分类筛选使用自定义分组菜单：选中后关闭并仅显示该类账单；清除筛选恢复全部', async () => {
    const wrapper = await mountLedger()
    const trigger = () => wrapper.get('.ledger-category-trigger')
    const option = (label: string) => wrapper.findAll('.ledger-category-option').find((item) => item.text().includes(label))!
    expect(wrapper.find('select').exists()).toBe(false)
    expect(trigger().text()).toContain('全部分类')
    expect(trigger().attributes('aria-haspopup')).toBe('listbox')
    expect(trigger().attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(false)

    await trigger().trigger('click')
    expect(trigger().attributes('aria-expanded')).toBe('true')
    expect(trigger().attributes('aria-controls')).toBe(wrapper.get('.ledger-category-menu').attributes('id'))
    expect(wrapper.findAll('.ledger-category-group-label').map((group) => group.text())).toEqual(['支出', '收入'])
    expect(wrapper.findAll('.ledger-category-option')).toHaveLength(DEFAULT_CATEGORIES.length + 1)
    expect(wrapper.findAll('.ledger-category-option')[0].text()).toBe('全部分类')

    await option('交通').trigger('click'); await nextTick()
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(false)
    expect(trigger().attributes('aria-expanded')).toBe('false')
    expect(trigger().text()).toContain('交通')
    expect(rowIds(wrapper)).toEqual(['编辑：SubWay', '编辑：Coffee'])
    expect(wrapper.get('.ledger-section-count').text()).toBe('2 / 4 笔')

    await trigger().trigger('click')
    const selected = option('交通')
    expect(selected.attributes('aria-selected')).toBe('true')
    expect(selected.classes()).toContain('ledger-category-option--selected')
    expect(selected.find('.ledger-category-check').exists()).toBe(true)
    const all = option('全部分类')
    expect(all.attributes('aria-selected')).toBe('false')
    expect(all.find('.ledger-category-check').exists()).toBe(false)
    await selected.trigger('click'); await nextTick()

    await wrapper.get('.ledger-search input').setValue('  COFFEE  '); await nextTick()
    expect(rowIds(wrapper)).toEqual(['编辑：Coffee'])
    expect(wrapper.get('.ledger-section-count').text()).toBe('1 / 4 笔')
    await wrapper.get('.ledger-search input').setValue('午餐'); await nextTick()
    expect(rowIds(wrapper)).toEqual(['编辑：SubWay', '编辑：Coffee'])
    await wrapper.get('.ledger-search input').setValue('月费'); await nextTick()
    expect(rowIds(wrapper)).toEqual([])
    const clear = wrapper.findAll('button').find((button) => button.text() === '清除筛选')!
    await clear.trigger('click'); await nextTick()
    expect(rowIds(wrapper)).toHaveLength(4)
    expect((wrapper.get('.ledger-search input').element as HTMLInputElement).value).toBe('')
    expect(trigger().text()).toContain('全部分类')
  })

  it('自定义菜单：点击外部关闭；Escape 关闭并把焦点还给触发按钮', async () => {
    const wrapper = await mountLedger()
    const trigger = wrapper.get('.ledger-category-trigger')
    await trigger.trigger('click')
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(true)

    wrapper.get('.ledger-search input').element.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(false)
    expect(trigger.attributes('aria-expanded')).toBe('false')

    trigger.element.focus()
    await trigger.trigger('click')
    await trigger.trigger('keydown', { key: 'Escape' })
    await nextTick(); await nextTick()
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(false)
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger.element)
  })

  it('键盘可用：ArrowDown 打开菜单并移动活动选项，Enter 选中后关闭', async () => {
    const wrapper = await mountLedger()
    const trigger = wrapper.get('.ledger-category-trigger')
    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    const options = wrapper.findAll('.ledger-category-option')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(trigger.attributes('aria-activedescendant')).toBe(options[0].attributes('id'))

    await trigger.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(trigger.attributes('aria-activedescendant')).toBe(options[1].attributes('id'))
    await trigger.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(wrapper.find('.ledger-category-menu').exists()).toBe(false)
    expect(trigger.text()).toContain(options[1].text())
    expect(rowIds(wrapper)).toEqual(['编辑：Coffee'])
  })

  it('点击账单行的真实 click 同步交给 App 注入的手势 opener；opener 接管后不再异步路由', async () => {
    const open = vi.fn(() => true)
    const gesture: RecordGestureContext = { active: ref(false), sheet: ref(null), open }
    const wrapper = await mountLedger({ [RECORD_GESTURE_CONTEXT]: gesture })
    const click = wrapper.get('.cl-row-main').trigger('click')
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith({ editingId: 'a' })
    await click
    expect(wrapper.vm.$route.path).toBe('/')
    expect(wrapper.vm.$route.query).toEqual({})
  })

  it('空账本「记一笔」CTA 同样同步走手势 opener；没有 opener 的独立挂载仍退回路由', async () => {
    repo.entries.mockResolvedValue([])
    repo.entryCount.mockResolvedValue(0)
    const open = vi.fn(() => true)
    const gesture: RecordGestureContext = { active: ref(false), sheet: ref(null), open }
    const wrapper = await mountLedger({ [RECORD_GESTURE_CONTEXT]: gesture })
    const cta = wrapper.findAll('button').find((button) => button.text().trim() === '记一笔')!
    const click = cta.trigger('click')
    expect(open).toHaveBeenCalledTimes(1)
    expect(open).toHaveBeenCalledWith({})
    await click
    expect(wrapper.vm.$route.path).toBe('/')

    const fallback = await mountLedger()
    await fallback.findAll('button').find((button) => button.text().trim() === '记一笔')!.trigger('click')
    await flushPromises()
    expect(fallback.vm.$route.path).toBe('/record')
  })

  it('生日过后账本页显示归档「生日贺卡」入口，点击仍打开同一生日体验', async () => {
    const openBirthdayGift = vi.fn()
    const wrapper = mount(AppTopBar, {
      props: { ledger: true },
      global: {
        stubs: { RouterLink: true },
        provide: { birthdayGiftVisible: ref(true), birthdayArchiveVisible: ref(true), openBirthdayGift },
      },
    })
    wrappers.push(wrapper)

    const entry = wrapper.get('.cl-bday-entry')
    expect(entry.text()).toContain('生日贺卡')
    expect(entry.attributes('aria-label')).toBe('重看生日贺卡')
    await entry.trigger('click')
    expect(openBirthdayGift).toHaveBeenCalledTimes(1)
  })
})
