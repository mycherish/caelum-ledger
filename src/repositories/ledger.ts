import { db } from './db'
import { isValidLocalDate } from '../domain/date'
import type { Category, Transaction, TransactionType } from '../domain/types'

export const ledgerRepository = {
  get: (id: string) => db.transactions.get(id),
  count: () => db.transactions.count(),
  list: async (month?: string) => { const rows = month ? await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray() : await db.transactions.toArray(); return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt) },
  save: async (item: Transaction) => {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) throw new Error('金额必须是大于 0 的整数分')
    if (item.type !== 'expense' && item.type !== 'income') throw new Error('收支类型无效')
    if (!item.categoryId) throw new Error('请选择分类')
    if (!isValidLocalDate(item.date)) throw new Error('日期格式无效')
    return db.transactions.put({ ...item, note: item.note.trim() })
  },
  remove: async (id: string) => db.transactions.delete(id),
  categories: (type?: TransactionType) => type ? db.categories.where('type').equals(type).filter(category => category.isActive).sortBy('sortOrder') : db.categories.toArray(),
  saveCategory: (item: Category) => db.categories.put(item),
  totals: async (month: string) => {
    const rows = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    return rows.reduce((acc, row) => { acc[row.type] += row.amount; return acc }, { income: 0, expense: 0 })
  }
}
