// @vitest-environment happy-dom
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import StatisticsView from '../../src/views/StatisticsView.vue'
import { localDate, monthKey, shiftMonthKey } from '../../src/domain/date'
import type { LedgerEntry } from '../../src/domain/types'

const repo = vi.hoisted(() => ({ statisticsEntries: vi.fn(), categories: vi.fn() }))
vi.mock('../../src/repositories/ledger', () => ({ ledgerRepository: repo }))

afterEach(() => vi.resetAllMocks())

it('切月只查询比较区间，全部项目按需加载并复用结果', async () => {
  const date = localDate()
  const current = monthKey(date)
  const previous = shiftMonthKey(current, -1)
  const older = shiftMonthKey(current, -2)
  const row: LedgerEntry = {
    id: 'old',
    type: 'expense',
    categoryId: 'expense-0',
    date: older + '-01',
    note: '',
    project: '历史项目',
    amount: 100,
    createdAt: 1,
    updatedAt: 1,
  }
  repo.categories.mockResolvedValue([])
  repo.statisticsEntries.mockImplementation((from?: string) => Promise.resolve(from ? [] : [row]))
  const view = mount(StatisticsView, { global: { stubs: { BottomSheet: true } } })
  try {
    await flushPromises()
    expect(repo.statisticsEntries.mock.calls).toEqual([[previous, current]])
    await view.get('[aria-label="上个月"]').trigger('click')
    await flushPromises()
    expect(repo.statisticsEntries.mock.calls).toEqual([
      [previous, current],
      [older, previous],
    ])
    const buttons = view.findAll('[aria-label="项目范围"] button')
    await buttons[1]!.trigger('click')
    await flushPromises()
    expect(repo.statisticsEntries.mock.calls.at(-1)).toEqual([])
    expect(view.get('.project-panel').text()).toContain('历史项目')
    await buttons[0]!.trigger('click')
    await buttons[1]!.trigger('click')
    await flushPromises()
    expect(repo.statisticsEntries).toHaveBeenCalledTimes(3)
  } finally {
    view.unmount()
  }
})
