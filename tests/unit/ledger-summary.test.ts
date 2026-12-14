import { describe, expect, it } from 'vitest'
import {
  dayExpenseTotal,
  dayGroupLabel,
  groupTransactionsByDay,
  signedBalanceFen,
  signedFen,
  weekdayLabel,
} from '../../src/views/ledger-summary'

describe('dayGroupLabel', () => {
  it('今天 / 昨天 / 本年 / 跨年 四种标题格式', () => {
    expect(dayGroupLabel('2026-12-13', '2026-12-13')).toBe('今天 · 周日')
    expect(dayGroupLabel('2026-12-12', '2026-12-13')).toBe('昨天 · 周六')
    expect(dayGroupLabel('2026-11-30', '2026-12-13')).toBe('11月30日 · 周一')
    expect(dayGroupLabel('2025-12-31', '2026-12-13')).toBe('2025年12月31日 · 周三')
  })

  it('跨年边界：1 月 1 日的「昨天」是上一年 12 月 31 日', () => {
    expect(dayGroupLabel('2025-12-31', '2026-01-01')).toBe('昨天 · 周三')
    expect(dayGroupLabel('2026-01-01', '2026-01-01')).toBe('今天 · 周四')
  })

  it('星期用中文单字，与日期用 · 分隔', () => {
    expect(weekdayLabel('2026-12-13')).toBe('周日')
    expect(weekdayLabel('2026-12-14')).toBe('周一')
    expect(weekdayLabel('2026-12-19')).toBe('周六')
  })
})

describe('dayExpenseTotal（当天合计只算支出）', () => {
  it('只累加 expense，收入不计入', () => {
    const items = [
      { type: 'expense' as const, amount: 3860 },
      { type: 'income' as const, amount: 500000 },
      { type: 'expense' as const, amount: 1200 },
    ]
    expect(dayExpenseTotal(items)).toBe(5060)
  })

  it('当天只有收入时为 0，空数组为 0', () => {
    expect(dayExpenseTotal([{ type: 'income', amount: 100 }])).toBe(0)
    expect(dayExpenseTotal([])).toBe(0)
  })
})

describe('groupTransactionsByDay', () => {
  const rows = [
    { id: 'a', date: '2026-12-12', type: 'expense' as const, amount: 100 },
    { id: 'b', date: '2026-12-13', type: 'expense' as const, amount: 200 },
    { id: 'c', date: '2026-12-13', type: 'income' as const, amount: 900 },
    { id: 'd', date: '2026-12-13', type: 'expense' as const, amount: 300 },
  ]

  it('按日期倒序分组，并带上当天支出合计', () => {
    const groups = groupTransactionsByDay(rows, '2026-12-13')
    expect(groups.map((group) => group.date)).toEqual(['2026-12-13', '2026-12-12'])
    expect(groups[0].items).toHaveLength(3)
    expect(groups[0].expense).toBe(500)
    expect(groups[0].label).toBe('今天 · 周日')
    expect(groups[1].expense).toBe(100)
    expect(groups[1].label).toBe('昨天 · 周六')
  })

  it('所有日合计之和等于全部支出（可与月 totals.expense 对账）', () => {
    const groups = groupTransactionsByDay(rows, '2026-12-13')
    const sum = groups.reduce((total, group) => total + group.expense, 0)
    const monthExpense = rows.filter((row) => row.type === 'expense').reduce((total, row) => total + row.amount, 0)
    expect(sum).toBe(monthExpense)
  })

  it('空列表返回空分组', () => {
    expect(groupTransactionsByDay([], '2026-12-13')).toEqual([])
  })
})

describe('金额符号与格式', () => {
  it('支出用 −，收入用 +，带千分位与两位小数', () => {
    expect(signedFen(3860, 'expense')).toBe('−¥38.60')
    expect(signedFen(1280000, 'income')).toBe('+¥12,800.00')
  })

  it('结余为负时前置「−」且取绝对值', () => {
    expect(signedBalanceFen(-1200)).toBe('−¥12.00')
    expect(signedBalanceFen(0)).toBe('¥0.00')
    expect(signedBalanceFen(946650)).toBe('¥9,466.50')
  })
})
