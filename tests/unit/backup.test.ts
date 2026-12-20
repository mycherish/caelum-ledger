import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { createBackup, parseBackupJson, validateBackup } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'
import { ledgerRepository } from '../../src/repositories/ledger'
import type { AppSettings, BackupFile, Category, Transaction } from '../../src/domain/types'

function transaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: 'tx-1',
    type: 'expense',
    amount: 1250,
    categoryId: 'expense-0',
    date: '2026-12-10',
    note: '午饭',
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    ...overrides
  }
}

function category(id = 'expense-0', overrides: Partial<Category> = {}): Category {
  return {
    id,
    name: '餐饮',
    type: 'expense',
    icon: '餐',
    sortOrder: 0,
    isActive: true,
    ...overrides
  }
}

function setting(overrides: Partial<AppSettings> = {}): AppSettings {
  return { key: 'theme', value: 'light', updatedAt: 1700000000000, ...overrides }
}

type BackupFixture = Omit<BackupFile, 'schemaVersion' | 'refunds'> & { schemaVersion: number; refunds?: BackupFile['refunds'] }

function backup(overrides: Partial<BackupFixture> = {}): BackupFixture {
  return {
    format: 'caelum-ledger-backup',
    schemaVersion: 1,
    exportedAt: '2026-12-10T00:00:00.000Z',
    transactions: [transaction()],
    categories: [category()],
    settings: [setting()],
    ...overrides
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function without<T extends object>(value: T, key: keyof T): Record<string, unknown> {
  const copy = { ...value } as Record<string, unknown>
  delete copy[key as string]
  return copy
}

beforeEach(async () => {
  await db.open()
  await db.refunds.clear()
  await db.transactions.clear()
  await db.categories.clear()
  await db.settings.clear()
  await initializeDatabase()
})

afterAll(() => {
  db.close()
})

describe('JSON backup validation and import', () => {
  it('validates a backup without touching the database', async () => {
    await db.transactions.put(transaction({ id: 'old' }))

    const validated = validateBackup(clone(backup()))

    expect(validated.transactions).toHaveLength(1)
    expect(validated.categories).toHaveLength(1)
    expect(validated.settings).toHaveLength(1)
    expect(await db.transactions.count()).toBe(1)
    expect(await db.transactions.get('old')).toBeDefined()
  })

  it('restores a valid backup and replaces the current ledger', async () => {
    await db.transactions.put(transaction({ id: 'old', amount: 999 }))

    await restoreWithPreview(clone(backup()))

    expect(await db.transactions.count()).toBe(1)
    expect(await db.transactions.get('old')).toBeUndefined()
    expect(await db.transactions.get('tx-1')).toMatchObject({
      id: 'tx-1', type: 'expense', amount: 1250, categoryId: 'expense-0', date: '2026-12-10', note: '午饭'
    })
    expect(await db.categories.count()).toBe(3)
    expect(await db.categories.get('expense-0')).toMatchObject({ name: '餐饮', type: 'expense' })
    expect(await db.settings.get('theme')).toMatchObject({ value: 'light' })
  })

  it('round-trips data produced by createBackup', async () => {
    await db.transactions.put(transaction())
    await db.settings.put(setting({ key: 'currency' }))
    const exported = await createBackup()

    await db.transactions.clear()
    await db.categories.clear()
    await db.settings.clear()
    await restoreWithPreview(exported)

    expect(await db.transactions.count()).toBe(1)
    expect(await db.categories.count()).toBeGreaterThan(0)
    expect(await db.settings.get('currency')).toMatchObject({ value: 'light' })
  })

  it('schemaVersion 3 保留时间、项目和 importKey，并兼容旧版 v1 备份', async () => {
    const current = transaction({ time: '17:04', project: 'Coffee', importKey: 'csv:abc', note: '原项目：Americano' })
    await db.transactions.put(current)
    const exported = await createBackup()
    expect(exported.schemaVersion).toBe(4)
    await db.transactions.clear()
    await restoreWithPreview(exported)
    expect(await db.transactions.get('tx-1')).toEqual(current)

    const legacy = clone(backup({ schemaVersion: 1 }))
    const validated = validateBackup(legacy)
    expect(validated.transactions[0].time).toBeUndefined()
    expect(validated.schemaVersion).toBe(4)
  })

  it('拒绝 v2 备份中格式错误的时间、项目或 importKey', () => {
    expect(() => validateBackup(backup({ schemaVersion: 2, transactions: [transaction({ time: '25:00' })] }))).toThrow('时间无效')
    expect(() => validateBackup(backup({ schemaVersion: 2, transactions: [transaction({ project: '   ' })] }))).toThrow('项目无效')
    expect(() => validateBackup(backup({ schemaVersion: 2, transactions: [transaction({ importKey: '' })] }))).toThrow('导入标识无效')
  })

  it('rejects empty, malformed, unsupported and incompatible backups', async () => {
    await expect(restoreWithPreview(null)).rejects.toThrow('备份文件格式无效')
    await expect(restoreWithPreview('')).rejects.toThrow('备份文件格式无效')
    await expect(restoreWithPreview({})).rejects.toThrow('不支持此备份文件或版本')
    await expect(restoreWithPreview(backup({ format: 'other' as BackupFile['format'] }))).rejects.toThrow('不支持此备份文件或版本')
    await expect(restoreWithPreview(backup({ schemaVersion: 5 }))).rejects.toThrow('备份文件版本不兼容')
    await expect(restoreWithPreview(without(backup(), 'exportedAt') as unknown)).rejects.toThrow('备份文件缺少导出时间')
    await expect(restoreWithPreview({ format: 'caelum-ledger-backup', schemaVersion: 1 } as unknown)).rejects.toThrow('备份文件缺少账单、分类或设置数据')
  })

  it('rejects invalid JSON text with a Chinese error', () => {
    expect(() => parseBackupJson('{ not valid json')).toThrow('备份文件不是有效的 JSON')
    expect(parseBackupJson(JSON.stringify(backup())).transactions).toHaveLength(1)
  })

  it('rejects missing required transaction fields', async () => {
    const fields: Array<keyof Transaction> = ['id', 'type', 'amount', 'categoryId', 'date', 'note', 'createdAt', 'updatedAt']
    for (const field of fields) {
      const bad = backup({ transactions: [without(transaction(), field) as unknown as Transaction] })
      await expect(restoreWithPreview(bad)).rejects.toThrow(/账单/)
    }
  })

  it('rejects missing required category fields', async () => {
    const fields: Array<keyof Category> = ['id', 'name', 'type', 'icon', 'sortOrder', 'isActive']
    for (const field of fields) {
      const bad = backup({ categories: [without(category(), field) as unknown as Category] })
      await expect(restoreWithPreview(bad)).rejects.toThrow(/分类/)
    }
  })

  it('rejects incomplete settings', async () => {
    await expect(restoreWithPreview(backup({ settings: [without(setting(), 'key') as unknown as AppSettings] }))).rejects.toThrow(/设置/)
    await expect(restoreWithPreview(backup({ settings: [without(setting(), 'value') as unknown as AppSettings] }))).rejects.toThrow(/设置/)
    await expect(restoreWithPreview(backup({ settings: [{ ...setting(), updatedAt: 'x' } as unknown as AppSettings] }))).rejects.toThrow(/设置/)
  })

  it('rejects zero, negative, fractional and non-numeric amounts', async () => {
    for (const amount of [0, -1, 1.5, '100']) {
      await expect(restoreWithPreview(backup({ transactions: [transaction({ amount: amount as number })] }))).rejects.toThrow(/金额/)
    }
  })

  it('rejects invalid and impossible calendar dates', async () => {
    for (const date of ['2026-02-30', '2026/12/10', '2026-2-1', '20261210', '', '2026-13-01']) {
      await expect(restoreWithPreview(backup({ transactions: [transaction({ date })] }))).rejects.toThrow(/日期/)
    }
  })

  it('rejects invalid types and mismatched category types', async () => {
    await expect(restoreWithPreview(backup({ transactions: [transaction({ type: 'transfer' as Transaction['type'] })] }))).rejects.toThrow(/类型/)
    await expect(restoreWithPreview(backup({ categories: [category('expense-0', { type: 'transfer' as Category['type'] })] }))).rejects.toThrow(/类型/)
    await expect(restoreWithPreview(backup({ categories: [category('expense-0', { type: 'income' })] }))).rejects.toThrow(/分类与收支类型不一致/)
  })

  it('rejects transactions referencing a category that does not exist', async () => {
    await expect(restoreWithPreview(backup({ transactions: [transaction({ categoryId: 'missing-category' })] }))).rejects.toThrow(/不存在的分类/)
  })

  it('rejects duplicate transaction IDs, category IDs and setting keys', async () => {
    await expect(restoreWithPreview(backup({
      transactions: [transaction({ id: 'dup' }), transaction({ id: 'dup' })]
    }))).rejects.toThrow(/重复的账单 ID/)

    await expect(restoreWithPreview(backup({
      categories: [category('expense-0'), category('expense-0')]
    }))).rejects.toThrow(/重复的分类 ID/)

    await expect(restoreWithPreview(backup({
      settings: [setting(), setting()]
    }))).rejects.toThrow(/重复的设置项/)
  })

  it('does not modify the current ledger when validation fails', async () => {
    await db.transactions.put(transaction({ id: 'old' }))
    await db.settings.put(setting({ key: 'old-key' }))

    await expect(restoreWithPreview(backup({ transactions: [transaction({ amount: 0 })] }))).rejects.toThrow(/金额/)

    expect(await db.transactions.count()).toBe(1)
    expect(await db.transactions.get('old')).toBeDefined()
    expect(await db.settings.get('old-key')).toBeDefined()
  })

  it('rolls back all stores when a database write fails mid-transaction', async () => {
    await db.transactions.put(transaction({ id: 'old' }))
    await db.settings.put(setting({ key: 'old-key' }))
    const before = { transactions: await db.transactions.count(), categories: await db.categories.count(), settings: await db.settings.count() }
    const spy = vi.spyOn(db.settings, 'bulkAdd').mockRejectedValueOnce(new Error('forced database failure'))

    try {
      await expect(restoreWithPreview(clone(backup()))).rejects.toThrow('恢复失败')
    } finally {
      spy.mockRestore()
    }

    expect(await db.transactions.count()).toBe(before.transactions)
    expect(await db.transactions.get('old')).toBeDefined()
    expect(await db.categories.count()).toBe(before.categories)
    expect(await db.settings.get('old-key')).toBeDefined()
  })

  it('computes correct totals after import', async () => {
    await restoreWithPreview(clone(backup({
      transactions: [
        transaction({ id: 'expense-1', amount: 1250, type: 'expense', date: '2026-12-10' }),
        transaction({ id: 'income-1', amount: 500000, type: 'income', categoryId: 'income-0', date: '2026-12-09' })
      ],
      categories: [category('expense-0'), category('income-0', { name: '工资', type: 'income', icon: '薪' })]
    })))

    expect(await db.transactions.count()).toBe(2)
    expect(await ledgerRepository.totals('2026-12')).toEqual({ income: 500000, expense: 1250 })
  })

  it('keeps imported data after the database is closed and reopened (page refresh)', async () => {
    await restoreWithPreview(clone(backup()))

    db.close()
    await db.open()

    expect(await db.transactions.count()).toBe(1)
    expect((await db.transactions.get('tx-1'))?.amount).toBe(1250)
    expect(await db.categories.count()).toBe(3)
    expect(await db.settings.count()).toBe(1)
  })

  it('allows an empty backup at service level; the UI requires extra confirmation', async () => {
    await db.transactions.put(transaction({ id: 'old' }))

    await restoreWithPreview(backup({ transactions: [], categories: [], settings: [] }))

    expect(await db.transactions.count()).toBe(0)
    expect(await db.categories.count()).toBe(19)
    expect(await db.settings.count()).toBe(0)
  })
})
