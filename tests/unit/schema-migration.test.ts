import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db, applyV3CategoryMigration } from '../../src/repositories/db'
import type { Category } from '../../src/domain/types'

const DB_NAME = 'caelum-ledger'
const V2_STORES = {
  transactions: 'id, type, categoryId, date, [date+type]',
  categories: 'id, type, sortOrder, isActive',
  settings: 'key',
  birthdayVideos: 'id',
}

function legacyCategory(id: string, name: string, type: Category['type'], sortOrder: number): Category {
  return { id, name, type, icon: '旧', sortOrder, isActive: true }
}

const OLD_DAILY = legacyCategory('expense-6', '日用', 'expense', 6)
const CUSTOM = legacyCategory('custom-cat', '自建分类', 'expense', 99)
const EXPENSE_0 = legacyCategory('expense-0', '餐饮', 'expense', 0)
const INCOME_0 = legacyCategory('income-0', '工资', 'income', 0)
const OLD_TRANSACTION = {
  id: 'legacy-tx', type: 'expense', amount: 1234, categoryId: 'expense-6',
  date: '2026-10-08', note: '升级前遗留', createdAt: 101, updatedAt: 102,
}
const LEGACY_VIDEO = { id: 'legacy-video', fileName: 'keep.mp4', size: 12, format: 'mp4', importedAt: 55 }

beforeAll(async () => {
  await db.close()
  await Dexie.delete(DB_NAME)
  const legacy = new Dexie(DB_NAME)
  legacy.version(2).stores(V2_STORES)
  await legacy.open()
  await legacy.table('categories').bulkAdd([OLD_DAILY, CUSTOM, EXPENSE_0, INCOME_0])
  await legacy.table('transactions').add(OLD_TRANSACTION)
  await legacy.table('settings').add({ key: 'keep-me', value: true, updatedAt: 1 })
  await legacy.table('birthdayVideos').add(LEGACY_VIDEO)
  legacy.close()
  await db.open()
})

afterAll(async () => {
  await db.close()
  await Dexie.delete(DB_NAME)
})

describe('Dexie v2 → v5 数据迁移', () => {
  it('补齐新默认分类、日用改名，同时保留旧交易、设置和自建分类', async () => {
    expect(db.verno).toBe(5)
    expect(await db.categories.get('expense-12')).toMatchObject({ name: '人情往来', icon: 'hand-heart' })
    expect(await db.categories.get('income-5')).toMatchObject({ name: '礼金', icon: 'gift' })
    expect(await db.refunds.count()).toBe(0)
    const all = await db.categories.toArray()
    expect(all.find(category => category.id === 'expense-6')?.name).toBe('日用百货')
    expect(all.find(category => category.id === 'custom-cat')).toEqual(CUSTOM)
    expect(all.filter((category) => category.type === 'expense' && category.id.startsWith('expense-'))).toHaveLength(13)
    expect(all.filter((category) => category.type === 'income')).toHaveLength(6)
    for (const id of ['expense-8', 'expense-9', 'expense-10', 'expense-11']) {
      expect(all.some(category => category.id === id)).toBe(true)
    }
    expect(await db.transactions.get('legacy-tx')).toEqual(OLD_TRANSACTION)
    expect(await db.settings.get('keep-me')).toEqual({ key: 'keep-me', value: true, updatedAt: 1 })
    expect(await db.birthdayVideos.get(LEGACY_VIDEO.id)).toEqual(LEGACY_VIDEO)
  })

  it('不覆盖用户已经改过的日用分类名称', async () => {
    await db.categories.update('expense-6', { name: '居家杂货' })
    await applyV3CategoryMigration(db.categories)
    expect((await db.categories.get('expense-6'))?.name).toBe('居家杂货')
  })
})

describe('迁移失败回滚', () => {
  it('升级回调写入新分类后抛错时，旧数据不会被部分改写', async () => {
    const name = 'caelum-ledger-upgrade-rollback'
    await Dexie.delete(name)
    const legacy = new Dexie(name)
    legacy.version(2).stores(V2_STORES)
    await legacy.open()
    await legacy.table('categories').bulkAdd([OLD_DAILY, EXPENSE_0])
    await legacy.table('transactions').add(OLD_TRANSACTION)
    legacy.close()

    const failing = new Dexie(name)
    failing.version(2).stores(V2_STORES)
    failing.version(3).stores({
      transactions: 'id, type, categoryId, date, [date+type], project, importKey',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key',
      birthdayVideos: 'id',
    }).upgrade(async tx => {
      await applyV3CategoryMigration(tx.table<Category, string>('categories'))
      throw new Error('注入迁移失败')
    })
    await expect(failing.open()).rejects.toThrow(/注入迁移失败/)
    failing.close()

    const reopened = new Dexie(name)
    reopened.version(2).stores(V2_STORES)
    await reopened.open()
    const categories = await reopened.table('categories').toArray()
    expect(categories.map((category: Category) => category.id).sort()).toEqual(['expense-0', 'expense-6'])
    expect(categories.find((category: Category) => category.id === 'expense-6')?.name).toBe('日用')
    expect(await reopened.table('transactions').get('legacy-tx')).toEqual(OLD_TRANSACTION)
    reopened.close()
    await Dexie.delete(name)
  })
})
