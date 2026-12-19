import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, LedgerDatabase } from '../../src/repositories/db'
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
    [
      '新增分类',
      async () =>
        db.categories.add({ id: 'c2', type: 'expense', name: '历史', icon: 'legacy', sortOrder: 99, isActive: true }),
    ],
    ['删除分类', async () => db.categories.delete('expense-0')],
    ['修改分类', async () => db.categories.update('expense-0', { icon: 'changed-icon' })],
    ['新增设置', async () => db.settings.put({ ...setting, key: 'new' })],
    ['删除设置', async () => db.settings.delete(setting.key)],
    ['修改设置', async () => db.settings.update(setting.key, { value: 'dark' })],
  ])('%s 后在清空前中止恢复并保留四表', async (_label, mutate) => {
    const { backup, token } = await prepare()
    await mutate()
    const changed = await currentSnapshot()
    const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
    await expect(restoreBackup(backup, token)).rejects.toBeInstanceOf(RestoreConflictError)
    expect(clear).not.toHaveBeenCalled()
    expect(await currentSnapshot()).toStrictEqual(changed)
  })

  it('快照未变化时仍能在同一恢复事务中替换四张表', async () => {
    const { backup, snapshot } = await prepare()
    await db.transactions.update(transaction.id, { note: '当前交易' })
    await db.refunds.update(refund.id, { amount: 1 })
    await db.categories.update('expense-0', { icon: 'current' })
    await db.settings.update(setting.key, { value: '当前设置' })
    const { token } = await readLedgerSnapshot()
    await restoreBackup(backup, token)
    expect(await currentSnapshot()).toStrictEqual(snapshot)
  })

  it('恢复写入中途失败时四张表整体回滚', async () => {
    const { backup, snapshot, token } = await prepare()
    const bulkAdd = vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('模拟设置写入失败'))

    await expect(
      restoreBackup({ ...backup, transactions: [{ ...transaction, note: '替换' }], refunds: [] }, token),
    ).rejects.toThrow('原账本已保留')
    expect(bulkAdd).toHaveBeenCalled()
    expect(await currentSnapshot()).toEqual(snapshot)
  })
})

describe('标准备份和诊断备份边界', () => {
  it('正常账本导出后可以立即恢复', async () => {
    const { backup } = await prepare()
    await db.transactions.update(transaction.id, { note: '临时内容' })
    await restoreBackup(backup, (await readLedgerSnapshot()).token)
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
      amount: transaction.amount + 1,
      transactionId: transaction.id,
    }
    await db.transactions.bulkPut([transaction, missingCategoryTx, mismatchTx, incomeRefundTx])
    await db.refunds.bulkPut([orphanRefund, incomeRefund, overflowRefund])

    const error = await createBackup().catch((cause: BackupIntegrityError) => cause)
    expect(error).toBeInstanceOf(BackupIntegrityError)
    if (!(error instanceof BackupIntegrityError)) throw new Error('异常备份未被阻止')
    expect(error.issues).toHaveLength(5)
    expect(error.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'missing-category', transactionId: missingCategoryTx.id }),
        expect.objectContaining({ code: 'category-type-mismatch', transactionId: mismatchTx.id }),
        expect.objectContaining({ code: 'orphan-refund', refundId: orphanRefund.id }),
        expect.objectContaining({
          code: 'refund-income-parent',
          transactionId: incomeRefundTx.id,
          refundId: incomeRefund.id,
        }),
        expect.objectContaining({
          code: 'refund-overflow',
          transactionId: transaction.id,
          refundIds: [overflowRefund.id],
        }),
      ]),
    )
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
    await db.refunds.put({ ...refund, amount: transaction.amount + 1 })
    const diagnostic = await createDiagnosticBackup()
    expect(diagnostic.integrityIssues).toMatchObject([
      { code: 'refund-overflow', transactionId: transaction.id, categoryId: custom.id, refundIds: [refund.id] },
    ])
    if (diagnostic.encoding !== 'json') throw new Error('普通数据应保持 JSON 可读')
    expect(diagnostic.transactions[0].categoryId).toBe(custom.id)
    expect(diagnostic.refunds[0].transactionId).toBe(transaction.id)
    expect(diagnostic.categories).toContainEqual(custom)
  })
})

it('最后一表的原生新增请求已成功后中止，四表所有写入一起回滚', async () => {
  const { snapshot, backup, token } = await prepare()
  const add = IDBObjectStore.prototype.add
  const successful: string[] = []
  const transactions = new Set<IDBTransaction>()
  vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
    const req = add.apply(this, args)
    req.addEventListener('success', () => {
      transactions.add(this.transaction)
      successful.push(this.name)
      if (this.name === 'settings') this.transaction.abort()
    })
    return req
  })
  const replacement = {
    ...backup,
    transactions: [{ ...transaction, id: 'other' }],
    refunds: [{ ...refund, transactionId: 'other' }],
    categories: backup.categories.map((row) => ({ ...row, icon: 'gift' })),
    settings: [{ ...setting, key: 'other' }],
  }
  await expect(restoreBackup(replacement, token)).rejects.toThrow('原账本已保留')
  expect(transactions.size).toBe(1)
  expect(successful).toHaveLength(22)
  expect(new Set(successful)).toEqual(new Set(['transactions', 'refunds', 'categories', 'settings']))
  expect(await currentSnapshot()).toStrictEqual(snapshot)
})

it('两个恢复请求共享同一预览时只提交一次，过期请求不清表', async () => {
  const { backup, token } = await prepare()
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
  const results = await Promise.allSettled(
    ['文件 A', '文件 B'].map((note) => restoreBackup({ ...backup, transactions: [{ ...transaction, note }] }, token)),
  )
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((result) => result.status === 'rejected')).toMatchObject({
    reason: expect.any(RestoreConflictError),
  })
  expect(clear).toHaveBeenCalledTimes(4)
  const final = await db.transactions.get(transaction.id)
  expect(final?.note).toBe(results[0].status === 'fulfilled' ? '文件 A' : '文件 B')
})

it('另一连接保留主键、数量和时间戳修改嵌套设置，恢复事务不能覆盖', async () => {
  const { backup } = await prepare()
  const other = new LedgerDatabase()
  const next = { ...setting, value: { nested: [{ enabled: false }] } }
  await db.settings.put({ ...setting, value: { nested: [{ enabled: true }] } })
  const { token } = await readLedgerSnapshot()
  try {
    await other.settings.put(next)
    const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
    await expect(restoreBackup(backup, token)).rejects.toBeInstanceOf(RestoreConflictError)
    expect(clear).not.toHaveBeenCalled()
    expect(await other.settings.get(setting.key)).toEqual(next)
  } finally {
    other.close()
  }
})
