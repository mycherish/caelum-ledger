import { describe, expect, it } from 'vitest'
import { buildCategoryRankings, rankCategories } from '../../src/domain/category-suggestions'
import type { Category, Transaction, TransactionType } from '../../src/domain/types'

function category(id: string, type: TransactionType, sortOrder: number, isActive = true): Category {
  return { id, name: id, icon: '·', type, sortOrder, isActive }
}

function tx(id: string, categoryId: string, date: string, overrides: Partial<Transaction> = {}): Transaction {
  return { id, type: 'expense', amount: 100, categoryId, date, note: '', createdAt: 1, updatedAt: 1, ...overrides }
}

const CATEGORIES: Category[] = [
  category('A', 'expense', 1),
  category('B', 'expense', 2),
  category('C', 'expense', 3),
  category('D', 'expense', 4),
  category('Pay', 'income', 1),
  category('Bonus', 'income', 2),
  category('Retired', 'expense', 0, false),
]
const TODAY = '2026-04-01'
const names = (categories: Category[]) => categories.map((item) => item.id)

describe('记账分类使用频率排序', () => {
  it('无历史时按 sortOrder，再按传入顺序稳定排序；只保留该收支类型的启用分类', () => {
    const input = [category('B', 'expense', 2), category('A', 'expense', 1), category('A2', 'expense', 1), category('Old', 'expense', 0, false), category('Pay', 'income', 1)]
    expect(names(rankCategories([], input, 'expense', TODAY))).toEqual(['A', 'A2', 'B'])
    expect(names(rankCategories([], input, 'income', TODAY))).toEqual(['Pay'])
  })

  it('先按最近 90 天次数：完全以 today 的本地日历日为窗口终点，且只比较同一收支类型', () => {
    const rows = [
      tx('b1', 'B', '2026-02-01'), tx('b2', 'B', '2026-02-02'),
      tx('c1', 'C', '2026-03-01'),
      tx('a1', 'A', '2026-01-01'),
      tx('income', 'Pay', '2026-03-20', { type: 'income' }),
      tx('retired', 'Retired', '2026-03-20'),
    ]
    expect(names(rankCategories(rows, CATEGORIES, 'expense', TODAY))).toEqual(['B', 'C', 'A', 'D'])
    expect(names(rankCategories(rows, CATEGORIES, 'income', TODAY))).toEqual(['Pay', 'Bonus'])
  })

  it('90 天边界含 today 与前 89 天；第 91 天只计入历史累计', () => {
    const rows = [tx('boundary', 'B', '2026-01-02'), tx('too-old', 'A', '2026-01-01')]
    expect(names(rankCategories(rows, CATEGORIES, 'expense', TODAY))).toEqual(['B', 'A', 'C', 'D'])
  })

  it('最近 90 天次数相同时，最近使用日期/时间更新的优先（缺时间视为当天更早）', () => {
    const rows = [
      tx('a', 'A', '2026-03-01', { time: '23:00' }),
      tx('b', 'B', '2026-03-01'),
      tx('c', 'C', '2026-03-02', { time: '08:00' }),
      tx('d', 'D', '2026-03-02', { time: '08:01' }),
    ]
    expect(names(rankCategories(rows, CATEGORIES, 'expense', TODAY))).toEqual(['D', 'C', 'A', 'B'])
  })

  it('次数与最近使用时间都相同时，先比历史累计次数，再回默认顺序', () => {
    const rows = [
      tx('a-old-1', 'A', '2025-01-01'), tx('a-old-2', 'A', '2025-01-02'),
      tx('b-old-1', 'B', '2025-01-01'),
      tx('a-recent', 'A', '2026-03-01', { time: '10:00' }),
      tx('b-recent', 'B', '2026-03-01', { time: '10:00' }),
      tx('b-recent-2', 'B', '2026-03-01', { time: '10:00' }),
      tx('c-recent', 'C', '2026-03-01', { time: '10:00' }),
      tx('c-recent-2', 'C', '2026-03-01', { time: '10:00' }),
      tx('d-recent', 'D', '2026-03-01', { time: '10:00' }),
      tx('d-recent-2', 'D', '2026-03-01', { time: '10:00' }),
    ]
    // B 最近一次使用的时间比 A 新；C、D 与 B 最近时间相同，按历史累计再按默认序
    expect(names(rankCategories(rows, CATEGORIES, 'expense', TODAY))).toEqual(['B', 'C', 'D', 'A'])
  })

  it('最近一次使用时间相同时仍按历史累计次数排序，不受录入顺序影响', () => {
    const rows = [
      tx('a-old-1', 'A', '2025-01-01'), tx('a-old-2', 'A', '2025-01-02'),
      tx('b-old-1', 'B', '2025-01-01'),
      tx('a-recent', 'A', '2026-03-01', { time: '10:00' }),
      tx('b-recent', 'B', '2026-03-01', { time: '10:00' }),
    ]
    expect(names(rankCategories(rows, CATEGORIES, 'expense', TODAY))).toEqual(['A', 'B', 'C', 'D'])
  })

  it('构建时为支出和收入分别输出稳定排名，不修改原数组或分类对象', () => {
    const input = CATEGORIES.map((item) => ({ ...item }))
    const snapshot = JSON.stringify(input)
    const rows = [tx('pay', 'Pay', '2026-03-01', { type: 'income' }), tx('bonus', 'Bonus', '2026-03-02', { type: 'income' })]
    const ranking = buildCategoryRankings(rows, input, TODAY)

    expect(names(ranking.income)).toEqual(['Bonus', 'Pay'])
    expect(names(ranking.expense)).toEqual(['A', 'B', 'C', 'D'])
    expect(JSON.stringify(input)).toBe(snapshot)
    expect(ranking.expense[0]).toBe(input[0])
  })
})
