import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import type { Transaction } from '../../src/domain/types'

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  const now = Date.now()
  return {
    id: 'tx-1', type: 'expense', amount: 1250, categoryId: 'expense-0',
    date: '2026-12-10', note: '午饭', createdAt: now, updatedAt: now,
    ...overrides
  }
}

beforeEach(async () => {
  await db.open()
  await db.transactions.clear()
  await db.categories.clear()
  await db.settings.clear()
  await initializeDatabase()
})

afterAll(() => { db.close() })

describe('ledger repository', () => {
  it('seeds the built-in categories once', async () => {
    expect(await ledgerRepository.categories('expense')).toHaveLength(8)
    expect(await ledgerRepository.categories('income')).toHaveLength(5)
  })
  it('creates expense and income records with integer fen amounts and calendar dates', async () => {
    await ledgerRepository.save(transaction({ note: ' 午饭 ' }))
    await ledgerRepository.save(transaction({ id: 'tx-2', type: 'income', amount: 500000, categoryId: 'income-0', date: '2026-12-09', note: '' }))
    const expense = await ledgerRepository.get('tx-1')
    expect(expense).toMatchObject({ type: 'expense', amount: 1250, date: '2026-12-10', note: '午饭' })
    const rows = await ledgerRepository.list('2026-12')
    expect(rows.map(row => row.id)).toEqual(['tx-1', 'tx-2'])
    expect(await ledgerRepository.totals('2026-12')).toEqual({ income: 500000, expense: 1250 })
  })
  it('updates an existing record in place without duplicates and keeps createdAt', async () => {
    const original = transaction({ createdAt: 1000 })
    await ledgerRepository.save(original)
    await ledgerRepository.save({ ...original, amount: 999, note: '晚饭', updatedAt: 2000 })
    expect(await db.transactions.count()).toBe(1)
    const row = await ledgerRepository.get('tx-1')
    expect(row).toMatchObject({ amount: 999, note: '晚饭', createdAt: 1000, updatedAt: 2000 })
  })
  it('deletes a record', async () => {
    await ledgerRepository.save(transaction())
    await ledgerRepository.remove('tx-1')
    expect(await ledgerRepository.get('tx-1')).toBeUndefined()
    expect(await ledgerRepository.list('2026-12')).toEqual([])
  })
  it('keeps data after closing and reopening the database', async () => {
    await ledgerRepository.save(transaction())
    db.close()
    await db.open()
    expect((await ledgerRepository.get('tx-1'))?.amount).toBe(1250)
  })
  it('rejects zero, fractional fen and invalid dates', async () => {
    await expect(ledgerRepository.save(transaction({ amount: 0 }))).rejects.toThrow('金额')
    await expect(ledgerRepository.save(transaction({ amount: 1.5 }))).rejects.toThrow('金额')
    await expect(ledgerRepository.save(transaction({ date: '2026-02-30' }))).rejects.toThrow('日期')
  })
})
