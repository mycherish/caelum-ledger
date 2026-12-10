import { db } from './db'
import type { Category, Transaction, TransactionType } from '../domain/types'

export const ledgerRepository = {
  list: async (month?: string) => { const rows = month ? await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray() : await db.transactions.toArray(); return rows.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt) },
  save: async (item: Transaction) => db.transactions.put(item),
  remove: async (id: string) => db.transactions.delete(id),
  categories: (type?: TransactionType) => type ? db.categories.where({ type, isActive: true }).sortBy('sortOrder') : db.categories.toArray(),
  saveCategory: (item: Category) => db.categories.put(item),
  totals: async (month: string) => {
    const rows = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    return rows.reduce((acc, row) => { acc[row.type] += row.amount; return acc }, { income: 0, expense: 0 })
  }
}
