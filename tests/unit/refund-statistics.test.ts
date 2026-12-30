import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository as ledger } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { projectExpenses, rankCategoriesByExpense, summarize } from '../../src/domain/statistics'
import { groupTransactionsByDay } from '../../src/views/ledger-summary'
import { filterLedgerTransactions } from '../../src/views/ledger-filter'
import { parseCsvDocument } from '../../src/domain/csv'
import {
  buildCsvImportPreview,
  detectFieldMapping,
  suggestCategoryMapping,
  suggestProjectMapping,
} from '../../src/domain/csv-import'
import { createLedgerCsv } from '../../src/services/backup'
import { commitCsvImport } from '../../src/services/csv-import'
import type { Transaction } from '../../src/domain/types'

const expense: Transaction = {
  id: 'purchase',
  date: '2023-12-31',
  type: 'expense',
  amount: 29900,
  note: '运动鞋',
  project: '旅行',
  categoryId: 'expense-2',
  createdAt: 1,
  updatedAt: 1,
}
const refund = { transactionId: expense.id, date: '2024-01-02', amount: 5000, note: '补差,"测试"\n第二行' }

beforeEach(async () => {
  await db.open()
  await db.refunds.clear()
  await db.transactions.clear()
  await initializeDatabase()
  await ledger.save(expense)
})

afterAll(() => db.close())

describe('退款统计与流水', () => {
  it('跨年到账不改消费月，退款月无原单也能按原备注、项目、分类检索', async () => {
    const id = await refundRepository.save(refund)
    const [purchase] = await ledger.entries('2023-12')
    expect(purchase).toMatchObject({ amount: 29900, refundSummary: { refunded: 5000, remaining: 24900, count: 1 } })
    expect(await ledger.totals('2023-12')).toEqual({ income: 0, expense: 29900 })
    const jan = await ledger.entries('2024-01')
    expect(jan).toHaveLength(1)
    expect(jan[0]).toMatchObject({
      type: 'refund',
      id,
      project: '旅行',
      categoryId: 'expense-2',
      originalNote: '运动鞋',
    })
    expect(filterLedgerTransactions([{ ...jan[0], project: ' Ａ  旅行 ' }], 'a 旅行', '')).toHaveLength(1)
    for (const keyword of ['运动鞋', '旅行', '补差']) {
      expect(filterLedgerTransactions(jan, keyword, 'expense-2')).toHaveLength(1)
    }
    expect(filterLedgerTransactions(jan, '补差', 'expense-1')).toHaveLength(0)
    expect(summarize(jan)).toEqual({ gross: 0, refunded: 5000, expense: -5000, income: 0, balance: 5000 })
    expect(await ledger.entryCount()).toBe(2)
    expect(await ledger.count()).toBe(1)
    expect(await ledger.entries('2024-02')).toEqual([])
    await ledger.save({ ...expense, project: '春游', categoryId: 'expense-1' })
    expect((await ledger.entries('2024-01'))[0]).toMatchObject({ project: '春游', categoryId: 'expense-1' })
  })

  it('统计区间只读所选月份，区间外原单仍为到账退款提供项目和分类', async () => {
    const refundId = await refundRepository.save(refund)
    const window = await ledger.statisticsEntries('2024-01', '2024-02')
    expect(window).toHaveLength(1)
    expect(window[0]).toMatchObject({ id: refundId, project: expense.project, categoryId: expense.categoryId })
    expect(summarize(window).expense).toBe(-5000)
    expect(projectExpenses(await ledger.statisticsEntries())).toEqual(projectExpenses(await ledger.entries()))
  })

  it('多次退款按到账日分组，净退回不参与进度条，项目笔数不重复', async () => {
    await refundRepository.save(refund)
    await refundRepository.save({ ...refund, date: '2024-01-03', amount: 3000 })
    await ledger.save({
      ...expense,
      id: 'food',
      project: undefined,
      date: refund.date,
      amount: 10000,
      categoryId: 'expense-0',
    })
    await ledger.save({
      ...expense,
      id: 'salary',
      type: 'income',
      amount: 60000,
      date: refund.date,
      categoryId: 'income-0',
    })
    const jan = await ledger.entries('2024-01')
    const groups = groupTransactionsByDay(jan)
    expect(groups.map((item) => item.expense)).toEqual([-3000, 5000])
    expect(groups.reduce((sum, item) => sum + item.expense, 0)).toBe((await ledger.totals('2024-01')).expense)
    expect(summarize(jan)).toEqual({ gross: 10000, refunded: 8000, expense: 2000, income: 60000, balance: 58000 })
    expect(rankCategoriesByExpense(jan)).toEqual([
      { id: 'expense-0', value: 10000, percent: 100 },
      { id: 'expense-2', value: -8000, percent: 0 },
    ])
    expect(projectExpenses(await ledger.entries())).toEqual({
      total: 21900,
      withoutProjectCount: 1,
      ranking: [{ name: '旅行', count: 1, value: 21900 }],
    })
  })

  it('同日全部退回，净支出为零，删除后重新计算', async () => {
    const id = await refundRepository.save({ ...refund, date: expense.date, amount: expense.amount })
    const rows = await ledger.entries()
    expect(groupTransactionsByDay(rows)[0]).toMatchObject({ expense: 0, hasRefund: true })
    expect(rankCategoriesByExpense(rows)[0]).toMatchObject({ value: 0, percent: 0 })
    expect(projectExpenses(rows).total).toBe(0)
    expect(summarize(rows).balance).toBe(0)
    await refundRepository.remove(id)
    expect(summarize(await ledger.entries()).expense).toBe(29900)
  })

  it('CSV 带原单关联和独立类型，忽略类型列也不能把退款当收入导入', async () => {
    const id = await refundRepository.save(refund)
    const document = parseCsvDocument(await createLedgerCsv())
    expect(document.rows[0].slice(-2)).toEqual([expense.id, ''])
    expect(document.rows[1]).toEqual([refund.date, '', '退款', '50.00', '购物', '旅行', refund.note, id, expense.id])
    const mapping = detectFieldMapping(document.headers)
    const categories = await ledger.categories()
    for (const type of [mapping.type, null]) {
      const request = {
        document,
        mapping: { ...mapping, type },
        defaultType: 'income' as const,
        categoryMapping: suggestCategoryMapping(document, mapping, categories, 'expense'),
        projectMapping: suggestProjectMapping(document, mapping, []),
      }
      const preview = buildCsvImportPreview({ ...request, categories, existingTransactions: [] })
      expect(preview.rows[1].errors.join()).toContain('暂不支持导入退款')
      await expect(commitCsvImport(request)).rejects.toThrow('没有写入')
      expect(await ledger.entryCount()).toBe(2)
    }
  })
})
