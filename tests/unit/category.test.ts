import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '../../src/domain/categories'
import { categoryIconGroups, resolveCategoryIcon, isCategoryIcon } from '../../src/domain/category-icons'
import { isDefaultCategory, prepareCategory, type CategoryDraft } from '../../src/domain/category'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository as ledger } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { createBackup, createLedgerCsv } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'

const draft: CategoryDraft = { type: 'expense', name: '宠物', icon: 'paw-print', isActive: true }

describe('分类规则', () => {
  it('43 个稳定标识和旧值一一对应，覆盖全部默认分类', () => {
    const icons = categoryIconGroups.flatMap((group) => [...group.icons])
    expect(icons).toHaveLength(43)
    expect(new Set(icons.map((icon) => icon.id)).size).toBe(43)
    expect(icons.map((icon) => icon.legacy).join('')).toBe(
      '餐食饮行购住用衣车电家孩宠医药护健养工学书课数讯网办娱旅游影音友情礼薪奖兼理收金福杂其',
    )
    for (const option of icons) {
      expect(option.id).toMatch(/^[a-z]+(?:-[a-z0-9]+)*$/)
      expect(isCategoryIcon(option.id)).toBe(true)
      expect(isCategoryIcon(option.legacy)).toBe(false)
      expect(resolveCategoryIcon(option.legacy)).toBe(resolveCategoryIcon(option.id))
    }
    expect(DEFAULT_CATEGORIES.every((row) => resolveCategoryIcon(row.icon))).toBe(true)
    expect(resolveCategoryIcon('旧')).toBeUndefined()
    expect(resolveCategoryIcon(' ')).toBeUndefined()
    expect(isDefaultCategory(DEFAULT_CATEGORIES[0])).toBe(true)
    expect(isDefaultCategory({ ...DEFAULT_CATEGORIES[0], id: 'expense-custom' })).toBe(false)
  })

  it.each(['', '   ', '一二三四五六七八九十百千万'])('拒绝不合法的分类名称 %s', (name) => {
    expect(() => prepareCategory([], { ...draft, name })).toThrow('名称')
  })
  it.each(['', '餐', '旧', '购物', '⭐'])('禁止新选目录以外的图标 %s', (icon) => {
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
    expect(expense).toMatchObject({ ...draft, sortOrder: 13 })
    expect(income).toMatchObject({ name: '宠物', type: 'income', sortOrder: 6 })
    expect(income.id).not.toBe(expense.id)
    const updated = await ledger.saveCategory({ ...draft, name: '宠物用品', icon: 'shopping-basket' }, expense)
    expect(updated).toEqual({ ...expense, name: '宠物用品', icon: 'shopping-basket' })
    await expect(ledger.saveCategory({ ...draft, name: '餐饮' }, updated)).rejects.toThrow('同名')
    expect(await db.categories.get(updated.id)).toEqual(updated)
    const builtin = DEFAULT_CATEGORIES[0]
    await expect(ledger.saveCategory({ ...builtin, name: '吃饭' }, builtin)).rejects.toThrow('默认')
    await expect(ledger.saveCategory({ ...builtin, isActive: false }, builtin)).rejects.toThrow('默认')
    const changed = await ledger.saveCategory({ ...builtin, icon: 'apple' }, builtin)
    expect(changed).toEqual({ ...builtin, icon: 'apple' })
    await expect(ledger.saveCategory({ ...builtin, icon: 'car-front' }, builtin)).rejects.toThrow('变更')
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
        await ledger.saveCategory({ ...draft, name: '宠物食品', icon: 'apple', isActive: false }, original)
        expect((await db.categories.get(original.id))?.icon).toBe('apple')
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
    const disabled = await ledger.saveCategory({ ...draft, name: '宠物食品', icon: 'apple', isActive: false }, original)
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
    expect(db.verno).toBe(5)
    await db.categories.clear()
    await restoreWithPreview(JSON.parse(JSON.stringify(backup)))
    expect(await db.categories.get(original.id)).toEqual(disabled)
    expect(await db.refunds.get(refundId)).toEqual(refund)
    const active = await ledger.saveCategory({ ...disabled, isActive: true }, disabled)
    expect(await ledger.categories('expense')).toContainEqual(active)
    await ledger.save({ ...tx, id: 'new' })
  })

  it.each([1, 2, 3])('JSON v%i 恢复后仅主动选图标的分类写入 ID，新旧图标在 v3 中共存', async (schemaVersion) => {
    const before = await createBackup()
    const history = { ...draft, id: 'history', icon: '宠', sortOrder: 20 }
    const unknown = { ...history, id: 'unknown', name: '旧分类', icon: 'some-old-symbol' }
    await restoreWithPreview({
      ...before,
      schemaVersion,
      categories: [...before.categories, history, unknown],
      refunds: schemaVersion === 3 ? [] : undefined,
    })
    const disabled = await ledger.saveCategory({ ...history, isActive: false }, history)
    expect(disabled.icon).toBe('宠')
    const restored = await ledger.saveCategory({ ...disabled, isActive: true }, disabled)
    expect(restored).toEqual(history)
    const edited = await ledger.saveCategory({ ...restored, icon: 'heart' }, restored)
    expect(edited).toEqual({ ...history, icon: 'heart' })
    const exported = await createBackup()
    expect(exported.schemaVersion).toBe(3)
    expect(exported.categories).toEqual(expect.arrayContaining([...before.categories, edited, unknown]))
    await restoreWithPreview(JSON.parse(JSON.stringify(exported)))
    expect((await createBackup()).categories).toEqual(exported.categories)
  })

  it.each([1, 2, 3])('旧 JSON v%i 的目录外图标、长名称和排序保持原值', async (schemaVersion) => {
    const legacy = { ...draft, id: 'legacy', icon: '旧', sortOrder: 99, name: '这是一个很长很长很长的旧分类名称' }
    const backup = await createBackup()
    await restoreWithPreview({
      ...backup,
      schemaVersion,
      categories: [legacy],
      refunds: schemaVersion === 3 ? [] : undefined,
    })
    const disabled = await ledger.saveCategory({ ...legacy, isActive: false }, legacy)
    expect(disabled).toEqual({ ...legacy, isActive: false })
    const renamed = await ledger.saveCategory({ ...disabled, name: '旧分类' }, disabled)
    expect(renamed.icon).toBe('旧')
    expect((await createBackup()).categories).toEqual([
      expect.objectContaining({ id: 'expense-12' }),
      expect.objectContaining({ id: 'income-5' }),
      renamed,
    ])
  })
})

describe('名称字素与查重', () => {
  it.each(['\u0301', '\u200b', '\u200e\u2060\ufeff', '\u200d\uFE0F', '\u034f'])('拒绝不可见名称 %s', (name) => {
    expect(() => prepareCategory([], { ...draft, name })).toThrow('名称')
  })
  it('去掉不可见格式字符并统一连续空白与 NFC', () => {
    expect(prepareCategory([], { ...draft, name: '  e\u0301\u200b  \t 家  ' }).name).toBe('é 家')
    expect(() => prepareCategory(DEFAULT_CATEGORIES, { ...draft, name: '餐\u200b饮' })).toThrow('同名')
  })
  it('改名及恢复使用相同规则，保留历史原值', () => {
    const old = { ...draft, id: 'x', sortOrder: 15, isActive: false, name: ' Ｃof\u200bfee　 店 ' }
    const active = { ...old, id: 'y', isActive: true, name: 'coffee 店' }
    expect(() => prepareCategory([active], { ...old, isActive: true }, old)).toThrow('同名')
    expect(() => prepareCategory([active], { ...old, name: 'Coffee   店' }, old)).toThrow('同名')
    expect(prepareCategory([], { ...old, isActive: true }, old).name).toBe(old.name)
  })
  it.each(['p', '𠮷', 'e\u0301', '👨‍👩‍👧‍👦', '👩🏽‍💻', '❤️', '1️⃣'])('按可见字素限制 12 个 %s', (unit) => {
    expect(prepareCategory([], { ...draft, name: unit.repeat(12) }).name).toBe(unit.repeat(12).normalize('NFC'))
    expect(() => prepareCategory([], { ...draft, name: unit.repeat(13) })).toThrow('名称')
  })
})

it('多字符历史图标不能按首字符错误映射', () => {
  for (const value of ['餐图标-legacy', ' 👨‍👩‍👧‍👦旧', '\u200b', '__proto__'])
    expect(resolveCategoryIcon(value)).toBeUndefined()
})
it('多字符历史图标在 JSON 和改名后保持原值', async () => {
  await db.open()
  try {
    const original = { ...draft, id: 'old-icon', icon: '旧图标-legacy', sortOrder: 99 }
    await db.categories.put(original)
    await restoreWithPreview(JSON.parse(JSON.stringify(await createBackup())))
    await ledger.saveCategory({ ...original, name: '保留原图标' }, original)
    expect((await createBackup()).categories.find((c) => c.id === original.id)?.icon).toBe(original.icon)
  } finally {
    db.close()
  }
})

it('缺少分词器的浏览器仍可组合重音、国旗和家庭表情', async () => {
  vi.resetModules()
  vi.stubGlobal('Intl', { Segmenter: undefined })
  try {
    const { graphemes } = await import('../../src/domain/graphemes')
    expect([...graphemes('e\u0301🇨🇳👨‍👩‍👧‍👦👩🏽‍💻')]).toEqual(['e\u0301', '🇨🇳', '👨‍👩‍👧‍👦', '👩🏽‍💻'])
  } finally {
    vi.unstubAllGlobals()
    vi.resetModules()
  }
})
