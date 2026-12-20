import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { db } from '../../src/repositories/db'
import type { Category } from '../../src/domain/types'

const DB_NAME = 'caelum-ledger'
const OLD_DAILY: Category = { id: 'expense-6', name: '日用', type: 'expense', icon: '旧', sortOrder: 6, isActive: true }
const CUSTOM: Category = { id: 'custom-cat', name: '自建分类', type: 'expense', icon: '旧', sortOrder: 99, isActive: true }
const OLD_TRANSACTION = {
  id: 'v1-tx', type: 'expense', amount: 888, categoryId: 'expense-6', date: '2026-09-09',
  note: 'v1 旧账', createdAt: 11, updatedAt: 12,
}
const OLD_SETTING = { key: 'v1-keep', value: { dark: false }, updatedAt: 13 }

beforeAll(async () => {
  await db.close()
  await Dexie.delete(DB_NAME)
  const legacy = new Dexie(DB_NAME)
  legacy.version(1).stores({
    transactions: 'id, type, categoryId, date, [date+type]',
    categories: 'id, type, sortOrder, isActive',
    settings: 'key',
  })
  await legacy.open()
  await legacy.table('categories').bulkAdd([OLD_DAILY, CUSTOM])
  await legacy.table('transactions').add(OLD_TRANSACTION)
  await legacy.table('settings').add(OLD_SETTING)
  legacy.close()
  await db.open()
})

afterAll(async () => {
  try { await db.close() } finally { await Dexie.delete(DB_NAME) }
})

describe('Dexie v1 → v5 完整数据迁移', () => {
  it('v1 旧交易、分类、设置全部保留，并补出 v2 生日视频表与 v3 字段索引', async () => {
    expect(db.verno).toBe(6)
    expect(await db.categories.get('expense-12')).toMatchObject({ name: '人情往来', icon: 'hand-heart' })
    expect(await db.categories.get('income-5')).toMatchObject({ name: '礼金', icon: 'gift' })
    expect(await db.refunds.count()).toBe(0)
    expect(db.tables.map(table => table.name)).toEqual(expect.arrayContaining(['transactions', 'categories', 'settings', 'birthdayVideos']))
    expect(await db.transactions.get('v1-tx')).toEqual(OLD_TRANSACTION)
    expect(await db.settings.get('v1-keep')).toEqual(OLD_SETTING)
    const categories = await db.categories.toArray()
    expect(categories.find(category => category.id === 'custom-cat')).toEqual(CUSTOM)
    expect(categories.find(category => category.id === 'expense-6')?.name).toBe('日用百货')
    expect(categories.filter((category) => category.id.startsWith('expense-'))).toHaveLength(13)
    expect(await db.birthdayVideos.count()).toBe(0)
  })
})
