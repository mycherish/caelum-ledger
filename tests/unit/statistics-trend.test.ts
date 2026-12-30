import { describe, expect, it } from 'vitest'
import { dailyTotals } from '../../src/domain/statistics'
import type { LedgerEntry, Transaction } from '../../src/domain/types'

describe('每日收支趋势', () => {
  const entry: Transaction = {
    id: 'demo',
    type: 'expense',
    categoryId: 'expense-0',
    date: '2026-12-01',
    amount: 1200,
    note: '',
    createdAt: 1,
    updatedAt: 1,
  }

  it('按到账日绘制退款、排除借贷本金，并保留无流水日期', () => {
    const rows: LedgerEntry[] = [
      entry,
      {
        ...entry,
        id: 'refund',
        date: '2026-12-03',
        type: 'refund',
        transactionId: entry.id,
        originalNote: '',
        amount: 700,
      },
      { ...entry, id: 'income', date: '2026-12-02', type: 'income', amount: 10000 },
      { ...entry, id: 'loan', date: '2026-12-02', loanPrincipal: { movement: 'lend-principal' } },
    ]
    expect(dailyTotals(rows, 4, false)).toEqual([1200, 0, -700, 0])
    expect(dailyTotals(rows, 4, true)).toEqual([0, 10000, 0, 0])
  })
})
