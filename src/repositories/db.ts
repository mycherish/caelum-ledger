import Dexie, { type Table } from 'dexie'
import type { AppSettings, Category, Transaction } from '../domain/types'

export class LedgerDatabase extends Dexie {
  transactions!: Table<Transaction, string>
  categories!: Table<Category, string>
  settings!: Table<AppSettings, string>
  constructor() {
    super('caelum-ledger')
    this.version(1).stores({
      transactions: 'id, type, categoryId, date, [date+type]',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key'
    })
  }
}
export const db = new LedgerDatabase()

const defaults: Category[] = [
  ...['餐饮','交通','购物','居住','娱乐','医疗','日用','其他'].map((name, i) => ({ id: `expense-${i}`, name, type: 'expense' as const, icon: ['餐','行','购','住','娱','医','用','其'][i], sortOrder: i, isActive: true })),
  ...['工资','奖金','兼职','理财','其他'].map((name, i) => ({ id: `income-${i}`, name, type: 'income' as const, icon: ['薪','奖','兼','理','其'][i], sortOrder: i, isActive: true }))
]
export async function initializeDatabase() {
  if (await db.categories.count() === 0) await db.categories.bulkAdd(defaults)
  await db.open()
}
