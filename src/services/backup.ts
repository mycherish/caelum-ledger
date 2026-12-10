import { db } from '../repositories/db'
import type { BackupFile, Category, Transaction, AppSettings } from '../domain/types'

export async function createBackup(): Promise<BackupFile> {
  const [transactions, categories, settings] = await Promise.all([db.transactions.toArray(), db.categories.toArray(), db.settings.toArray()])
  return { format: 'caelum-ledger-backup', schemaVersion: 1, exportedAt: new Date().toISOString(), transactions, categories, settings }
}
export async function restoreBackup(data: unknown) {
  if (!data || typeof data !== 'object') throw new Error('备份文件格式无效')
  const file = data as Partial<BackupFile>
  if (file.format !== 'caelum-ledger-backup' || file.schemaVersion !== 1 || !Array.isArray(file.transactions) || !Array.isArray(file.categories) || !Array.isArray(file.settings)) throw new Error('不支持此备份文件或版本')
  const validTransactions = file.transactions.every((x: Transaction) => typeof x.id === 'string' && Number.isSafeInteger(x.amount) && x.amount >= 0 && ['income','expense'].includes(x.type) && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
  const validCategories = file.categories.every((x: Category) => typeof x.id === 'string' && typeof x.name === 'string' && ['income','expense'].includes(x.type))
  if (!validTransactions || !validCategories) throw new Error('备份文件包含无效数据')
  await db.transaction('rw', db.transactions, db.categories, db.settings, async () => {
    await db.transactions.clear(); await db.categories.clear(); await db.settings.clear()
    await db.transactions.bulkAdd(file.transactions as Transaction[])
    await db.categories.bulkAdd(file.categories as Category[])
    await db.settings.bulkAdd(file.settings as AppSettings[])
  })
}
export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}
export async function exportCsv() {
  const rows = await db.transactions.orderBy('date').toArray()
  const categories = await db.categories.toArray()
  const names = new Map(categories.map(c => [c.id, c.name]))
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const lines = [['日期','类型','金额(元)','分类','备注'], ...rows.map(r => [r.date, r.type === 'expense' ? '支出' : '收入', (r.amount / 100).toFixed(2), names.get(r.categoryId) ?? '已删除分类', r.note])]
  downloadFile('caelum-ledger.csv', '\ufeff' + lines.map(line => line.map(escape).join(',')).join('\r\n'), 'text/csv;charset=utf-8')
}
