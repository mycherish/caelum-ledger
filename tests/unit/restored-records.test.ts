import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Refund, Transaction } from '../../src/domain/types'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { createBackup, parseBackupJson } from '../../src/services/backup'
import { saveRecord } from '../../src/views/record-save'
import { restoreWithPreview } from '../restore-with-preview'

const original: Transaction = {
  id: 'purchase',
  type: 'expense',
  amount: 10000,
  categoryId: 'expense-0',
  date: '2024-01-31',
  time: '17:02',
  project: '出差',
  note: '原单',
  importKey: 'csv:old',
  createdAt: 0,
  updatedAt: 2,
}
const refund: Refund = {
  id: 'payment',
  transactionId: original.id,
  amount: 3000,
  date: '2024-02-01',
  time: '09:30',
  note: '部分退回',
  createdAt: 3,
  updatedAt: 4,
}

beforeEach(async () => {
  await initializeDatabase()
})
afterEach(async () => {
  await db.delete()
})

async function editNote(row: Transaction) {
  await saveRecord(
    { ...row, editingId: row.id, note: '修改备注' },
    {
      createId: () => {
        throw new Error('编辑不应新建 ID')
      },
      save: ledgerRepository.save,
      setSaving: () => {},
      setError: (message) => {
        if (message) throw new Error(message)
      },
      navigate: () => {},
      now: () => 10,
    },
  )
}

it('恢复后只改备注，交易和退款的扩展、创建时间及原单关联在再次备份时仍完整', async () => {
  const transaction = { ...original, legacyField: { history: [true, null, '旧凭证'] } }
  const payment = { ...refund, legacyField: 42, extra: { source: '旧退款' } }
  const file = { ...(await createBackup()), transactions: [transaction], refunds: [payment] }
  await restoreWithPreview(parseBackupJson(JSON.stringify(file)))
  await editNote(original)
  await refundRepository.save({ ...refund, note: '修改退款' })
  const saved = parseBackupJson(JSON.stringify(await createBackup()))
  expect(saved.transactions).toStrictEqual([{ ...transaction, note: '修改备注', updatedAt: 10 }])
  expect(saved.refunds).toStrictEqual([{ ...payment, note: '修改退款', updatedAt: expect.any(Number) }])
  await restoreWithPreview(saved)
  expect(await db.transactions.toArray()).toStrictEqual(saved.transactions)
  expect(await db.refunds.toArray()).toStrictEqual(saved.refunds)
})

it('按事务内当前值合并，不让旧草稿覆盖扩展，同时允许显式清除时间', async () => {
  const old = { ...original, extra: '旧值' }
  await db.transactions.put({ ...original, extra: '最新值' })
  await db.refunds.put({ ...refund, extra: '最新退款' })
  await ledgerRepository.save({ ...old, time: undefined, amount: 8000 })
  await refundRepository.save({ ...refund, time: undefined, amount: 1500 })
  expect(await db.transactions.get(original.id)).toMatchObject({ extra: '最新值', amount: 8000, time: undefined })
  expect(await db.refunds.get(refund.id)).toMatchObject({ extra: '最新退款', amount: 1500, time: undefined })
})

it('编辑保留扩展中指向本行的循环引用与共享对象，拒绝超额时不写入', async () => {
  const metadata = { bytes: new Uint8Array([0, 9]) }
  const tx = { ...original, metadata, alias: metadata, self: null as unknown }
  const payment = { ...refund, self: null as unknown }
  tx.self = tx
  payment.self = payment
  await db.transactions.add(tx)
  await db.refunds.add(payment)
  await editNote(original)
  await refundRepository.save({ ...refund, note: '退款更新' })
  await expect(refundRepository.save({ ...refund, amount: 10001 })).rejects.toThrow('超过')
  const current = (await db.transactions.get(original.id)) as typeof tx
  const saved = (await db.refunds.get(refund.id)) as typeof payment
  expect(current.self).toBe(current)
  expect(current.alias).toBe(current.metadata)
  expect(current.metadata.bytes).toStrictEqual(metadata.bytes)
  expect(saved.self).toBe(saved)
  expect(saved.note).toBe('退款更新')
  expect(saved.amount).toBe(refund.amount)
})

it('历史交易自带的退款摘要只作为扩展保留，列表和跨月显示始终取实际退款', async () => {
  const stale = { count: 2, remaining: 0, refunded: 10000 }
  const row = { ...original, refundSummary: stale }
  await restoreWithPreview({ ...(await createBackup()), transactions: [row] })
  for (const month of [undefined, '2024-01']) {
    expect((await ledgerRepository.entries(month))[0]).not.toHaveProperty('refundSummary')
  }
  await refundRepository.save({ ...refund, id: undefined })
  const [payment] = await db.refunds.toArray()
  for (const month of [undefined, '2024-01']) {
    const entry = (await ledgerRepository.entries(month)).find((item) => item.id === original.id)
    expect(entry).toMatchObject({ refundSummary: { count: 1, remaining: 7000, refunded: 3000 } })
  }
  await refundRepository.remove(payment.id)
  expect((await ledgerRepository.entries())[0]).not.toHaveProperty('refundSummary')
  expect((await createBackup()).transactions[0]).toStrictEqual(row)
})

it('将带实时摘要的列表记录用于编辑，不把派生字段写入原单', async () => {
  await db.transactions.add(original)
  await db.refunds.add(refund)
  const [entry] = await ledgerRepository.entries('2024-01')
  if (entry.type !== 'expense') throw new Error('缺少原支出')
  expect(entry.refundSummary?.refunded).toBe(3000)
  await ledgerRepository.save({ ...entry, note: '更新' })
  expect(await db.transactions.get(original.id)).not.toHaveProperty('refundSummary')
})

it.each([
  { time: '27:99' },
  { time: '' },
  { categoryId: 'missing' },
  { categoryId: 'income-0' },
  { project: '  ' },
  { importKey: '' },
  { createdAt: -1 },
  { updatedAt: 1.25 },
  { note: null },
])('原单字段或分类关系异常 %j 时拒绝追加退款，保留原单和已有流水', async (bad) => {
  const damaged = { ...original, ...bad } as Transaction
  await db.transactions.add(damaged)
  await db.refunds.add(refund)
  await expect(refundRepository.save({ ...refund, id: undefined, amount: 1 })).rejects.toThrow('退款原账单')
  expect(await db.transactions.get(original.id)).toStrictEqual(damaged)
  expect(await db.refunds.toArray()).toStrictEqual([refund])
})

it('原分类停用不影响历史退款，写入事务必须同时锁定原单、退款与分类', async () => {
  await db.transactions.add(original)
  await db.categories.update(original.categoryId, { isActive: false })
  const stores: string[][] = []
  const hook = (_key: unknown, _row: Refund, tx: { storeNames: string[] }) => {
    stores.push([...tx.storeNames].sort())
  }
  db.refunds.hook('creating', hook)
  try {
    await refundRepository.save({ ...refund, id: undefined })
    expect(stores).toStrictEqual([['categories', 'refunds', 'transactions']])
    expect(await db.refunds.count()).toBe(1)
  } finally {
    db.refunds.hook('creating').unsubscribe(hook)
  }
})

it('先提交的分类方向变更在随后退款事务内生效', async () => {
  await db.transactions.add(original)
  const { LedgerDatabase } = await import('../../src/repositories/db')
  const peer = new LedgerDatabase()
  try {
    await peer.open()
    const change = peer.categories.update(original.categoryId, { type: 'income' })
    const attempt = refundRepository.save({ ...refund, id: undefined })
    await expect(attempt).rejects.toThrow('退款原账单')
    expect(await change).toBe(1)
    expect(await db.refunds.count()).toBe(0)
    expect(await db.transactions.get(original.id)).toStrictEqual(original)
  } finally {
    peer.close()
  }
})
