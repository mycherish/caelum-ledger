import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../src/repositories/db'
import type { Category, Transaction } from '../../src/domain/types'
import {
  BackupIntegrityError,
  RestoreConflictError,
  createBackup,
  createDiagnosticBackup,
  parseBackupJson,
  restoreBackup,
} from '../../src/services/backup'
import { readLedgerSnapshot } from '../../src/services/ledger-snapshot'

const transaction: Transaction = {
  id: 'tx-1',
  type: 'expense',
  amount: 10000,
  categoryId: 'expense-0',
  date: '2024-01-01',
  note: '原始账单',
  createdAt: 1,
  updatedAt: 1,
}

const refund = {
  id: 'refund-1',
  transactionId: transaction.id,
  amount: 1000,
  date: '2024-01-02',
  note: '原始退款',
  createdAt: 2,
  updatedAt: 2,
}

const setting = { key: 'theme', value: 'light', updatedAt: 3 }

async function prepare() {
  await db.transactions.put(transaction)
  await db.refunds.put(refund)
  await db.settings.put(setting)
  const { snapshot, token } = await readLedgerSnapshot()
  const backup = await createBackup()
  return { snapshot, token, backup }
}

async function currentSnapshot() {
  return (await readLedgerSnapshot()).snapshot
}

beforeEach(async () => {
  await db.open()
  await db.transactions.clear()
  await db.refunds.clear()
  await db.categories.clear()
  await db.settings.clear()
  const { initializeDatabase } = await import('../../src/repositories/db')
  await initializeDatabase()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

describe('恢复快照一致性保护', () => {
  it.each([
    ['新增交易', async () => db.transactions.add({ ...transaction, id: 'tx-2' })],
    ['修改交易且数量不变', async () => db.transactions.update(transaction.id, { note: '内容已变化' })],
    ['删除交易', async () => db.transactions.delete(transaction.id)],
    ['新增退款', async () => db.refunds.add({ ...refund, id: 'refund-2', amount: 500 })],
    ['修改退款且数量不变', async () => db.refunds.update(refund.id, { note: '退款内容已变化' })],
    ['删除退款', async () => db.refunds.delete(refund.id)],
    ['修改分类', async () => db.categories.update('expense-0', { icon: 'changed-icon' })],
    ['修改设置', async () => db.settings.update(setting.key, { value: 'dark' })],
  ])('%s 后在清空前中止恢复并保留四表', async (_label, mutate) => {
    const { backup, token } = await prepare()
    await mutate()
    const changed = await currentSnapshot()

    await expect(restoreBackup(backup, token)).rejects.toBeInstanceOf(RestoreConflictError)
    expect(await currentSnapshot()).toEqual(changed)
  })

  it('快照未变化时仍能在同一恢复事务中替换四张表', async () => {
    const { backup, snapshot, token } = await prepare()
    await restoreBackup(backup, token)
    expect(await currentSnapshot()).toEqual(snapshot)
  })

  it('恢复写入中途失败时四张表整体回滚', async () => {
    const { backup, snapshot, token } = await prepare()
    const bulkAdd = vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('模拟设置写入失败'))

    await expect(restoreBackup(backup, token)).rejects.toThrow('原账本已保留')
    expect(bulkAdd).toHaveBeenCalled()
    expect(await currentSnapshot()).toEqual(snapshot)
  })
})

describe('标准备份和诊断备份边界', () => {
  it('正常账本导出后可以立即恢复', async () => {
    const { backup } = await prepare()
    await db.transactions.update(transaction.id, { note: '临时内容' })
    await restoreBackup(backup)
    expect(await currentSnapshot()).toMatchObject({
      transactions: [transaction],
      refunds: [refund],
      settings: [setting],
    })
  })

  it('发现分类、交易及退款关联异常时阻止标准备份', async () => {
    const missingCategoryTx = { ...transaction, id: 'missing-category-tx', categoryId: 'missing-category' }
    const mismatchTx = { ...transaction, id: 'mismatch-tx', type: 'income' as const, categoryId: 'expense-0' }
    const orphanRefund = { ...refund, id: 'orphan-refund', transactionId: 'missing-transaction' }
    const incomeRefundTx = { ...transaction, id: 'income-tx', type: 'income' as const, categoryId: 'income-0' }
    const incomeRefund = { ...refund, id: 'income-refund', transactionId: incomeRefundTx.id }
    const overflowRefund = {
      ...refund,
      id: 'overflow-refund',
      amount: transaction.amount,
      transactionId: transaction.id,
    }
    await db.transactions.bulkPut([missingCategoryTx, mismatchTx, incomeRefundTx])
    await db.refunds.bulkPut([orphanRefund, incomeRefund, overflowRefund])

    await expect(createBackup()).rejects.toBeInstanceOf(BackupIntegrityError)
  })

  it('诊断备份保留四张表的原始数据并明确不可恢复', async () => {
    const malformed = { ...transaction, categoryId: 'missing-category' }
    await db.transactions.put(malformed)
    await db.refunds.put({ ...refund, transactionId: malformed.id })

    const diagnostic = await createDiagnosticBackup()
    expect(diagnostic.restorable).toBe(false)
    expect(diagnostic.transactions).toEqual([malformed])
    expect(diagnostic.refunds).toEqual([{ ...refund, transactionId: malformed.id }])
    expect(diagnostic.categories.length).toBeGreaterThan(0)
    expect(diagnostic.settings).toEqual([])
    expect(diagnostic.integrityIssues.map((issue) => issue.code)).toContain('missing-category')
    expect(() => parseBackupJson(JSON.stringify(diagnostic))).toThrow('不支持此备份文件或版本')
  })

  it('完整性异常不会通过诊断导出静默改写分类或退款关系', async () => {
    const custom: Category = {
      id: 'custom-category',
      name: '自定义',
      type: 'expense',
      icon: 'custom',
      sortOrder: 99,
      isActive: true,
    }
    await db.categories.put(custom)
    await db.transactions.put({ ...transaction, categoryId: custom.id })
    await db.refunds.put(refund)
    const diagnostic = await createDiagnosticBackup()
    expect(diagnostic.transactions[0].categoryId).toBe(custom.id)
    expect(diagnostic.refunds[0].transactionId).toBe(transaction.id)
    expect(diagnostic.categories).toContainEqual(custom)
  })
})
