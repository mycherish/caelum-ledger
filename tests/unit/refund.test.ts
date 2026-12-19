import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository as ledger } from '../../src/repositories/ledger'
import { refundRepository as refunds } from '../../src/repositories/refund'
import { createBackup, restoreBackup, validateBackup } from '../../src/services/backup'
import { readLedgerSnapshot } from '../../src/services/ledger-snapshot'
import { restoreWithPreview } from '../restore-with-preview'
import { refundSummary } from '../../src/domain/refund'
import { V3_DEFAULT_CATEGORIES } from '../../src/domain/categories'
import type { Transaction } from '../../src/domain/types'

const original: Transaction = {
  id: 'expense',
  type: 'expense',
  categoryId: 'expense-0',
  project: '出差',
  importKey: 'csv:test',
  amount: 29901,
  date: '2023-12-31',
  note: '原单',
  createdAt: 1,
  updatedAt: 1,
}
const draft = { transactionId: original.id, amount: 5001, date: '2024-01-01', time: '09:30', note: ' 差价 ' }

beforeAll(async () => {
  const legacy = new Dexie('caelum-ledger')
  legacy.version(3).stores({
    transactions: 'id, type, categoryId, date, [date+type], project, importKey',
    categories: 'id, type, sortOrder, isActive',
    settings: 'key',
    birthdayVideos: 'id',
  })
  await legacy.open()
  await legacy.table('categories').bulkAdd([...V3_DEFAULT_CATEGORIES])
  await legacy.table('transactions').add(original)
  await legacy.table('birthdayVideos').add({ id: 'video', size: 12 })
  legacy.close()
  await db.open()
  await initializeDatabase()
})

beforeEach(async () => {
  await db.refunds.clear()
})
afterAll(() => db.close())

describe('关联退款', () => {
  it('从 v3 升级至 v5，保留导入标识及视频，按原单和日期查退款', async () => {
    expect(db.verno).toBe(5)
    expect(await ledger.get(original.id)).toEqual(original)
    expect(await db.birthdayVideos.get('video')).toMatchObject({ size: 12 })
    expect(db.refunds.schema.indexes.map((index) => index.name)).toEqual(
      expect.arrayContaining(['transactionId', 'date']),
    )
  })

  it('多次部分退款可补齐到分，编辑只扣除其他退款，重开仍保留原单', async () => {
    const id = await refunds.save(draft)
    const before = await db.refunds.get(id)
    await refunds.save({ ...draft, amount: 24900 })
    await expect(refunds.save({ ...draft, id, amount: 5002 })).rejects.toThrow('超过')
    db.close()
    await db.open()
    const rows = await refunds.forTransaction(original.id)
    expect(refundSummary(original, rows)).toEqual({ refunded: 29901, remaining: 0, count: 2 })
    expect(await ledger.get(original.id)).toEqual(original)
    await refunds.save({ ...draft, id, amount: 1 })
    expect(await db.refunds.get(id)).toMatchObject({ amount: 1, note: '差价', createdAt: before!.createdAt })
    await refunds.remove(id)
    await expect(refunds.save({ ...draft, id })).rejects.toThrow('已被删除')
    expect(refundSummary(original, await refunds.forTransaction(original.id)).remaining).toBe(5001)
  })

  it.each([
    { amount: 0 },
    { amount: -1 },
    { amount: 1.5 },
    { amount: Number.MAX_SAFE_INTEGER + 1 },
    { date: '2023-12-30' },
    { date: '2024-02-30' },
    { date: '9999-01-01' },
    { time: '24:00' },
    { transactionId: 'missing' },
  ])('拒绝非法退款 %j', async (change) => {
    await expect(refunds.save({ ...draft, ...change })).rejects.toThrow(/退款/)
    expect(await refunds.count()).toBe(0)
  })

  it('并发写入串行复核余额，禁止跨单修改、改收入、删单、减额和移到退款日之后', async () => {
    const full = { ...draft, amount: original.amount }
    const results = await Promise.allSettled([refunds.save(full), refunds.save(full)])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    expect(await refunds.count()).toBe(1)
    const [row] = await refunds.forTransaction(original.id)
    await expect(refunds.save({ ...draft, id: row.id, transactionId: 'other' })).rejects.toThrow('更换')
    await expect(ledger.save({ ...original, type: 'income' })).rejects.toThrow('支出')
    await expect(ledger.save({ ...original, amount: 29900 })).rejects.toThrow('超过')
    await expect(ledger.save({ ...original, date: '2024-01-02' })).rejects.toThrow('早于')
    await expect(ledger.remove(original.id)).rejects.toThrow('关联')
    await ledger.save({ ...original, id: 'income', type: 'income', categoryId: 'income-0' })
    await expect(refunds.save({ ...draft, transactionId: 'income' })).rejects.toThrow('支出')
    await ledger.remove('income')
    await refunds.remove(row.id)
    await ledger.remove(original.id)
    expect(await ledger.get(original.id)).toBeUndefined()
    await ledger.save(original)
  })
})

describe('退款备份', () => {
  it('v3 完整往返，v1/v2 替换恢复时不残留旧退款', async () => {
    await refunds.save(draft)
    const file = await createBackup()
    expect(file.schemaVersion).toBe(3)
    expect(file.refunds).toHaveLength(1)
    const { refunds: saved, ...legacy } = file
    for (const schemaVersion of [1, 2]) {
      await restoreWithPreview({ ...legacy, schemaVersion })
      expect(await refunds.count()).toBe(0)
      await restoreWithPreview(JSON.parse(JSON.stringify(file)))
      expect(await db.refunds.toArray()).toEqual(saved)
    }
  })

  it('损坏、重复、无原单、日期错误及超额的退款在写事务之前即被拒绝', async () => {
    await refunds.save(draft)
    const file = await createBackup()
    const [item] = file.refunds
    const { token } = await readLedgerSnapshot()
    const spy = vi.spyOn(db, 'transaction')
    try {
      for (const invalid of [
        null,
        undefined,
        [item, item],
        [{ ...item, transactionId: 'missing' }],
        [{ ...item, amount: 1.2 }],
        [{ ...item, time: 9 }],
        [{ ...item, date: '2023-12-20' }],
        [item, { ...item, id: 'other', amount: original.amount }],
      ]) {
        await expect(restoreBackup({ ...file, refunds: invalid }, token)).rejects.toThrow(/退款/)
      }
      expect(() => validateBackup({ ...file, schemaVersion: 2 })).toThrow(/旧版/)
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
    expect(await db.refunds.toArray()).toEqual(file.refunds)
  })

  it('恢复中断时连同原单回滚', async () => {
    const empty = await createBackup()
    await refunds.save(draft)
    const spy = vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('fail'))
    try {
      await expect(restoreWithPreview({ ...empty, transactions: [] })).rejects.toThrow('恢复失败')
    } finally {
      spy.mockRestore()
    }
    expect(await refunds.count()).toBe(1)
    expect(await ledger.get(original.id)).toMatchObject(original)
  })
})
