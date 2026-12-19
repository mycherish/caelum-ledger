import Dexie, { type Table } from 'dexie'
import type { AppSettings, Category, Refund, Transaction } from '../domain/types'
import type { BirthdayVideoStoredRecord } from '../domain/birthday-video'
import { DEFAULT_CATEGORIES, V3_DEFAULT_CATEGORIES } from '../domain/categories'
import { planV5Categories } from '../domain/category'

/** Adds new default categories without overwriting user data. Safe to run inside a Dexie upgrade. */
export async function applyV3CategoryMigration(categories: Table<Category, string>): Promise<void> {
  const existing = await categories.toArray()
  const existingIds = new Set(existing.map((category) => category.id))
  const missing = V3_DEFAULT_CATEGORIES.filter((category) => !existingIds.has(category.id))
  if (missing.length) await categories.bulkAdd(missing.map((category) => ({ ...category })))
  const daily = existing.find((category) => category.id === 'expense-6')
  if (daily?.name === '日用') await categories.update('expense-6', { name: '日用百货' })
}

export class LedgerDatabase extends Dexie {
  transactions!: Table<Transaction, string>
  refunds!: Table<Refund, string>
  categories!: Table<Category, string>
  settings!: Table<AppSettings, string>
  birthdayVideos!: Table<BirthdayVideoStoredRecord, string>
  constructor() {
    super('caelum-ledger')
    this.version(1).stores({
      transactions: 'id, type, categoryId, date, [date+type]',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key'
    })
    // v2 只新增生日视频表；原三张表完整保留，不使用 clear/upgrade 改写账本。
    this.version(2).stores({
      transactions: 'id, type, categoryId, date, [date+type]',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key',
      birthdayVideos: 'id'
    })
    // v3：只新增可选字段/索引和缺失的默认分类；不重写旧交易，不 clear 任何表。
    this.version(3).stores({
      transactions: 'id, type, categoryId, date, [date+type], project, importKey',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key',
      birthdayVideos: 'id'
    }).upgrade(async (tx) => {
      await applyV3CategoryMigration(tx.table<Category, string>('categories'))
    })
    // v4 仅追加退款表，保留原账单及本地视频。
    this.version(4).stores({ refunds: 'id, transactionId, date' })
    // 继承全部表与索引，只在升级事务中追加缺失分类，写入失败由 Dexie 整体回滚。
    this.version(5).upgrade(async (tx) => {
      const categories = tx.table<Category, string>('categories')
      const { missing } = planV5Categories(await categories.toArray())
      if (missing.length) await categories.bulkAdd(missing)
    })
  }
}
export const db = new LedgerDatabase()

export async function initializeDatabase() {
  await db.open()
  await db.transaction('rw', db.categories, async () => {
    if ((await db.categories.count()) === 0) await db.categories.bulkAdd([...DEFAULT_CATEGORIES])
  })
}
