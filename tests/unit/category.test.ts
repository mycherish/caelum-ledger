import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../../src/domain/categories'
import { categoryIconGroups, displayCategoryIcon, isCategoryIcon } from '../../src/domain/category-icons'
import { isDefaultCategory, prepareCategory, type CategoryDraft } from '../../src/domain/category'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository as ledger } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { createBackup, createLedgerCsv, restoreBackup } from '../../src/services/backup'

const draft: CategoryDraft = { type: 'expense', name: '宠物', icon: '宠', isActive: true }

describe('分类规则', () => {
  it('本地图标均为唯一单字，覆盖所有默认图标，历史值独立渲染', () => {
    const icons = categoryIconGroups.flatMap((group) => [...group.icons])
    expect(new Set(icons).size).toBe(icons.length)
    expect(icons.every((icon) => /^\p{Script=Han}$/u.test(icon))).toBe(true)
    expect(DEFAULT_CATEGORIES.every((row) => isCategoryIcon(row.icon))).toBe(true)
    expect(displayCategoryIcon('旧')).toBe('旧')
    expect(displayCategoryIcon(' ')).toBe('其')
    expect(isDefaultCategory('expense-0')).toBe(true)
    expect(isDefaultCategory('expense-custom')).toBe(false)
  })

  it.each(['', '   ', '一二三四五六七八九十百千万'])('拒绝不合法的分类名称 %s', (name) => {
    expect(() => prepareCategory([], { ...draft, name })).toThrow('名称')
  })
  it.each(['', '旧', '购物', '⭐'])('禁止新选目录以外的图标 %s', (icon) => {
    expect(() => prepareCategory([], { ...draft, icon })).toThrow('图标')
  })
  it('同类型名称对首尾空格、全半角及大小写做统一比较', () => {
    const existing = { ...draft, id: 'custom', sortOrder: 1, name: 'Coffee' }
    expect(() => prepareCategory([existing], { ...draft, name: ' Ｃoffee ' })).toThrow('同名')
    expect(() => prepareCategory([existing], { ...draft, type: 'income' }, existing)).toThrow('分类类型')
  })
})

describe('分类持久化与历史数据', () => {
  beforeEach(async () => {
    await db.open()
    await Promise.all([db.categories.clear(), db.refunds.clear(), db.transactions.clear()])
    await initializeDatabase()
  })
  afterAll(() => db.close())

  it('分别追加同名收支分类，保留 ID、类型和原排序，只允许默认分类改图标', async () => {
    const expense = await ledger.saveCategory({ ...draft, name: ' 宠物 ' })
    const income = await ledger.saveCategory({ ...draft, type: 'income' })
    expect(expense).toMatchObject({ ...draft, sortOrder: 12 })
    expect(income).toMatchObject({ name: '宠物', type: 'income', sortOrder: 5 })
    expect(income.id).not.toBe(expense.id)
    const updated = await ledger.saveCategory({ ...draft, name: '宠物用品', icon: '用' }, expense)
    expect(updated).toEqual({ ...expense, name: '宠物用品', icon: '用' })
    await expect(ledger.saveCategory({ ...draft, name: '餐饮' }, updated)).rejects.toThrow('同名')
    expect(await db.categories.get(updated.id)).toEqual(updated)
    const builtin = DEFAULT_CATEGORIES[0]
    await expect(ledger.saveCategory({ ...builtin, name: '吃饭' }, builtin)).rejects.toThrow('默认')
    await expect(ledger.saveCategory({ ...builtin, isActive: false }, builtin)).rejects.toThrow('默认')
    const changed = await ledger.saveCategory({ ...builtin, icon: '食' }, builtin)
    expect(changed).toEqual({ ...builtin, icon: '食' })
    await expect(ledger.saveCategory({ ...builtin, icon: '行' }, builtin)).rejects.toThrow('变更')
    expect(await db.categories.get(builtin.id)).toEqual(changed)
  })

  it('并发创建只允许一个成功，编辑不存在的分类不能变成新增', async () => {
    const results = await Promise.allSettled([ledger.saveCategory(draft), ledger.saveCategory(draft)])
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(1)
    await expect(ledger.saveCategory(draft, { ...draft, id: 'missing', sortOrder: 45 })).rejects.toThrow('变更')
    expect(await db.categories.count()).toBe(DEFAULT_CATEGORIES.length + 1)
  })

  it('分类写入后事务中断，原图标、名称及状态一起回滚', async () => {
    const original = await ledger.saveCategory(draft)
    await expect(
      db.transaction('rw', db.categories, async () => {
        await ledger.saveCategory({ ...draft, name: '宠物食品', icon: '食', isActive: false }, original)
        expect((await db.categories.get(original.id))?.icon).toBe('食')
        throw new Error('模拟中断')
      }),
    ).rejects.toThrow('模拟中断')
    expect(await db.categories.get(original.id)).toEqual(original)
  })

  it('停用保留历史支出和跨月退款，禁止新账和重名，恢复后可继续使用', async () => {
    const original = await ledger.saveCategory(draft)
    const tx = {
      id: 'test',
      type: 'expense' as const,
      categoryId: original.id,
      date: '2024-01-01',
      amount: 500,
      note: '',
      createdAt: 1,
      updatedAt: 1,
    }
    await ledger.save(tx)
    const refundId = await refundRepository.save({
      transactionId: tx.id,
      date: '2024-02-02',
      amount: 120,
      note: '退差价',
    })
    const refund = await db.refunds.get(refundId)
    const disabled = await ledger.saveCategory({ ...draft, name: '宠物食品', icon: '食', isActive: false }, original)
    expect(await ledger.categories('expense')).not.toContainEqual(disabled)
    expect(await ledger.categories()).toContainEqual(disabled)
    await expect(ledger.saveCategory({ ...draft, name: disabled.name })).rejects.toThrow('停用')
    await expect(ledger.save({ ...tx, id: 'new' })).rejects.toThrow('已停用')
    expect(await ledger.get(tx.id)).toEqual(tx)
    expect(await db.refunds.get(refundId)).toEqual(refund)
    expect(await ledger.entries('2024-02')).toMatchObject([{ type: 'refund', categoryId: original.id }])
    expect(await ledger.totals('2024-02')).toEqual({ income: 0, expense: -120 })
    expect(await createLedgerCsv()).toContain('宠物食品')
    await ledger.save({ ...tx, note: '改备注' })
    const backup = await createBackup()
    expect(backup.schemaVersion).toBe(3)
    expect(db.verno).toBe(4)
    await db.categories.clear()
    await restoreBackup(JSON.parse(JSON.stringify(backup)))
    expect(await db.categories.get(original.id)).toEqual(disabled)
    expect(await db.refunds.get(refundId)).toEqual(refund)
    const active = await ledger.saveCategory({ ...disabled, isActive: true }, disabled)
    expect(await ledger.categories('expense')).toContainEqual(active)
    await ledger.save({ ...tx, id: 'new' })
  })

  it.each([1, 2, 3])('旧 JSON v%i 的目录外图标、长名称和排序保持原值', async (schemaVersion) => {
    const legacy = { ...draft, id: 'legacy', icon: '旧', sortOrder: 99, name: '这是一个很长很长很长的旧分类名称' }
    const backup = await createBackup()
    await restoreBackup({
      ...backup,
      schemaVersion,
      categories: [legacy],
      refunds: schemaVersion === 3 ? [] : undefined,
    })
    const disabled = await ledger.saveCategory({ ...legacy, isActive: false }, legacy)
    expect(disabled).toEqual({ ...legacy, isActive: false })
    const renamed = await ledger.saveCategory({ ...disabled, name: '旧分类' }, disabled)
    expect(renamed.icon).toBe('旧')
    expect((await createBackup()).categories).toEqual([renamed])
  })
})
