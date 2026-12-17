import { db } from './db'
import { isValidLocalDate, isValidLocalTime } from '../domain/date'
import { normalizeProjectName, PROJECT_MAX_LENGTH } from '../domain/project'
import type { Category, Transaction, TransactionType } from '../domain/types'

function compareTransactionsNewestFirst(a: Transaction, b: Transaction): number {
  const byDate = b.date.localeCompare(a.date)
  if (byDate !== 0) return byDate
  const aHasTime = Boolean(a.time)
  const bHasTime = Boolean(b.time)
  if (aHasTime && bHasTime && a.time !== b.time) return b.time!.localeCompare(a.time!)
  if (aHasTime !== bHasTime) return aHasTime ? -1 : 1
  return b.createdAt - a.createdAt
}

export const ledgerRepository = {
  get: (id: string) => db.transactions.get(id),
  count: () => db.transactions.count(),
  list: async (month?: string) => { const rows = month ? await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray() : await db.transactions.toArray(); return rows.sort(compareTransactionsNewestFirst) },
  save: async (item: Transaction) => {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) throw new Error('金额必须是大于 0 的整数分')
    if (item.type !== 'expense' && item.type !== 'income') throw new Error('收支类型无效')
    if (!item.categoryId) throw new Error('请选择分类')
    if (!isValidLocalDate(item.date)) throw new Error('日期格式无效')
    if (item.time !== undefined && item.time !== '' && !isValidLocalTime(item.time)) throw new Error('时间格式无效')
    const project = item.project ? normalizeProjectName(item.project) : ''
    if (project.length > PROJECT_MAX_LENGTH) throw new Error('项目名称过长')
    return db.transactions.put({ ...item, time: item.time || undefined, project: project || undefined, note: item.note.trim(), importKey: item.importKey || undefined })
  },
  remove: async (id: string) => db.transactions.delete(id),
  categories: (type?: TransactionType) => type ? db.categories.where('type').equals(type).filter(category => category.isActive).sortBy('sortOrder') : db.categories.toArray(),
  saveCategory: (item: Category) => db.categories.put(item),
  totals: async (month: string) => {
    const rows = await db.transactions.where('date').between(`${month}-01`, `${month}-31`, true, true).toArray()
    return rows.reduce((acc, row) => { acc[row.type] += row.amount; return acc }, { income: 0, expense: 0 })
  }
}
