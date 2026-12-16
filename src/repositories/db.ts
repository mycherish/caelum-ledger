import Dexie, { type Table } from 'dexie'
import type { AppSettings, Category, Transaction } from '../domain/types'
import type { BirthdayVideoStoredRecord } from '../domain/birthday-video'
import { DEFAULT_CATEGORIES } from '../domain/categories'

export class LedgerDatabase extends Dexie {
  transactions!: Table<Transaction, string>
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
  }
}
export const db = new LedgerDatabase()

export async function initializeDatabase() {
  if (await db.categories.count() === 0) await db.categories.bulkAdd([...DEFAULT_CATEGORIES])
  await db.open()
}
