import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES, V5_CATEGORY_ADDITIONS } from '../../src/domain/categories'
import { hasInvalidDefaultOrigin, isDefaultCategory, isV5Default } from '../../src/domain/category'
import { inspectLedgerIntegrity } from '../../src/domain/ledger-integrity'
import type { Transaction } from '../../src/domain/types'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { createBackup, createDiagnosticBackup } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'

const expense = V5_CATEGORY_ADDITIONS[0]
const income = V5_CATEGORY_ADDITIONS[1]
const tx: Transaction = {
  id: 'compat-tx',
  type: 'expense',
  amount: 100,
  categoryId: 'expense-0',
  date: '2024-01-01',
  note: '兼容测试',
  createdAt: 1,
  updatedAt: 1,
}

afterEach(async () => {
  await db.delete()
})

describe('Phase 2.2-C 默认分类来源兼容', () => {
  it('缺失来源标记的旧分类按历史自定义处理，不被误锁定或回填标记', async () => {
    await initializeDatabase()
    const legacy = { ...expense }
    await db.categories.put(legacy)
    await initializeDatabase()

    const current = (await db.categories.get(expense.id))!
    expect(current).toEqual(legacy)
    expect(isV5Default(current)).toBe(false)
    expect(isDefaultCategory(current)).toBe(false)
    expect(hasInvalidDefaultOrigin(current)).toBe(false)

    const renamed = await ledgerRepository.saveCategory({ ...current, name: '旧人情' }, current)
    expect(renamed).toEqual({ ...legacy, name: '旧人情' })
  })

  it.each([1, 2, 3])('v%i 备份中缺少来源标记时保持原值，其他缺失新增项才补入有效标记', async (schemaVersion) => {
    await initializeDatabase()
    const base = await createBackup()
    const legacy = { ...expense }
    await restoreWithPreview({
      ...base,
      schemaVersion,
      categories: [legacy],
      transactions: [],
      refunds: schemaVersion === 3 ? [] : undefined,
    })

    expect(await db.categories.get(expense.id)).toEqual(legacy)
    expect(await db.categories.get(income.id)).toMatchObject({
      ...income,
      defaultOrigin: 'v5',
    })
    expect(isV5Default((await db.categories.get(expense.id))!)).toBe(false)
  })

  it('旧页面写回同 ID 新分类时不静默升级身份，重开仍按旧来源处理', async () => {
    await initializeDatabase()
    await db.categories.put({ ...expense })
    db.close()
    await initializeDatabase()

    const current = (await db.categories.get(expense.id))!
    expect(current).toEqual(expense)
    expect(isDefaultCategory(current)).toBe(false)
    expect((await createBackup()).categories).toEqual(expect.arrayContaining([expense]))
  })

  it('有效 v5 标记必须同时匹配新增 ID、方向和规范化名称', () => {
    expect(isV5Default({ ...expense, defaultOrigin: 'v5' })).toBe(true)
    for (const row of [
      { ...expense, id: 'expense-other', defaultOrigin: 'v5' },
      { ...expense, type: 'income' as const, defaultOrigin: 'v5' },
      { ...expense, name: '其他人情', defaultOrigin: 'v5' },
    ]) {
      expect(hasInvalidDefaultOrigin(row)).toBe(false)
      expect(isV5Default(row)).toBe(false)
    }
  })

  it('旧页面改写名称后，失配的 v5 标记不会继续锁定分类，主动保存时清除标记', async () => {
    await initializeDatabase()
    const stale = { ...expense, name: '旧用途', defaultOrigin: 'v5' as const }
    await db.categories.put(stale)
    const saved = await ledgerRepository.saveCategory({ ...stale, name: '新用途' }, stale)
    const expected = { ...expense, name: '新用途' }
    expect(saved).toEqual(expected)
    expect(await db.categories.get(expense.id)).toEqual(expected)
  })

  it('未知或错配来源标记阻止标准备份和编辑，但诊断备份保留原始值', async () => {
    await initializeDatabase()
    await db.transactions.put(tx)
    const invalid = { ...expense, defaultOrigin: 'future-v6' as never }
    await db.categories.put(invalid)

    const report = inspectLedgerIntegrity({
      transactions: [tx],
      refunds: [],
      categories: [invalid, ...DEFAULT_CATEGORIES.filter((row) => row.id !== expense.id)],
      settings: [],
    })
    expect(report.issues).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'defaultOrigin' })]))
    await expect(createBackup()).rejects.toMatchObject({
      issues: expect.arrayContaining([expect.objectContaining({ field: 'defaultOrigin' })]),
    })
    const diagnostic = await createDiagnosticBackup()
    expect(diagnostic.restorable).toBe(false)
    expect(diagnostic.encoding).toBe('json')
    expect(diagnostic.categories).toEqual(expect.arrayContaining([invalid]))
    await expect(ledgerRepository.saveCategory({ ...invalid, icon: 'gift' }, invalid)).rejects.toThrow('来源标记')
    expect(await db.categories.get(expense.id)).toEqual(invalid)
  })

  it('未知来源标记的备份在清空前被拒绝，当前账本保持不变', async () => {
    await initializeDatabase()
    await db.transactions.put(tx)
    const before = await db.transactions.toArray()
    const bad = await createBackup()
    bad.categories = bad.categories.map((row) =>
      row.id === expense.id ? { ...row, defaultOrigin: 'future-v6' as never } : row,
    )

    await expect(restoreWithPreview(bad)).rejects.toThrow('来源标记')
    expect(await db.transactions.toArray()).toEqual(before)
    expect(await db.categories.get(expense.id)).toMatchObject({
      id: expense.id,
      defaultOrigin: 'v5',
    })
  })
})
