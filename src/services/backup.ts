import { db } from '../repositories/db'
import { isValidLocalDate, isValidLocalTime } from '../domain/date'
import { normalizeProjectName, PROJECT_MAX_LENGTH } from '../domain/project'
import type { AppSettings, BackupFile, Category, Transaction, TransactionType } from '../domain/types'

const BACKUP_FORMAT = 'caelum-ledger-backup'
const SCHEMA_VERSION = 2

function invalid(message: string): never {
  throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTransactionType(value: unknown): value is TransactionType {
  return value === 'expense' || value === 'income'
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value)
}

function requireNonEmptyString(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.length === 0) invalid(message)
  return value
}

function requireText(value: unknown, message: string): string {
  if (typeof value !== 'string') invalid(message)
  return value
}

function requireTimestamp(value: unknown, message: string): number {
  if (!isSafeInteger(value) || value < 0) invalid(message)
  return value
}

function requireAmount(value: unknown, message: string): number {
  if (!isSafeInteger(value) || value <= 0) invalid(message)
  return value
}

function validateTransaction(value: unknown, index: number): Transaction {
  if (!isRecord(value)) invalid(`第 ${index + 1} 条账单数据无效`)

  const id = requireNonEmptyString(value.id, `第 ${index + 1} 条账单缺少有效 ID`)
  const type = value.type
  if (!isTransactionType(type)) invalid(`第 ${index + 1} 条账单的收支类型无效`)
  const amount = requireAmount(value.amount, `第 ${index + 1} 条账单的金额必须是大于 0 的整数分`)
  const categoryId = requireNonEmptyString(value.categoryId, `第 ${index + 1} 条账单缺少分类 ID`)
  const date = requireNonEmptyString(value.date, `第 ${index + 1} 条账单缺少日期`)
  if (!isValidLocalDate(date)) invalid(`第 ${index + 1} 条账单的日期无效`)
  const note = requireText(value.note, `第 ${index + 1} 条账单的备注无效`)
  const createdAt = requireTimestamp(value.createdAt, `第 ${index + 1} 条账单的创建时间无效`)
  const updatedAt = requireTimestamp(value.updatedAt, `第 ${index + 1} 条账单的更新时间无效`)

  let time: string | undefined
  if (value.time !== undefined) {
    if (typeof value.time !== 'string' || !isValidLocalTime(value.time)) invalid(`第 ${index + 1} 条账单的时间无效`)
    time = value.time
  }

  let project: string | undefined
  if (value.project !== undefined) {
    if (typeof value.project !== 'string') invalid(`第 ${index + 1} 条账单的项目无效`)
    project = normalizeProjectName(value.project)
    if (!project || project.length > PROJECT_MAX_LENGTH) invalid(`第 ${index + 1} 条账单的项目无效`)
  }

  let importKey: string | undefined
  if (value.importKey !== undefined) {
    if (typeof value.importKey !== 'string' || value.importKey.length === 0) invalid(`第 ${index + 1} 条账单的导入标识无效`)
    importKey = value.importKey
  }

  return { id, type, amount, categoryId, date, note, createdAt, updatedAt, ...(time ? { time } : {}), ...(project ? { project } : {}), ...(importKey ? { importKey } : {}) }
}

function validateCategory(value: unknown, index: number): Category {
  if (!isRecord(value)) invalid(`第 ${index + 1} 个分类数据无效`)

  const id = requireNonEmptyString(value.id, `第 ${index + 1} 个分类缺少有效 ID`)
  const name = requireNonEmptyString(value.name, `第 ${index + 1} 个分类名称无效`)
  const type = value.type
  if (!isTransactionType(type)) invalid(`第 ${index + 1} 个分类的收支类型无效`)
  const icon = requireNonEmptyString(value.icon, `第 ${index + 1} 个分类缺少图标`)
  const sortOrder = requireTimestamp(value.sortOrder, `第 ${index + 1} 个分类的排序值无效`)
  const isActive = value.isActive
  if (typeof isActive !== 'boolean') invalid(`第 ${index + 1} 个分类的启用状态无效`)

  return { id, name, type, icon, sortOrder, isActive }
}

function validateSetting(value: unknown, index: number): AppSettings {
  if (!isRecord(value)) invalid(`第 ${index + 1} 项设置数据无效`)

  const key = requireNonEmptyString(value.key, `第 ${index + 1} 项设置缺少有效 key`)
  if (!Object.prototype.hasOwnProperty.call(value, 'value')) invalid(`第 ${index + 1} 项设置缺少 value`)
  const updatedAt = requireTimestamp(value.updatedAt, `第 ${index + 1} 项设置的更新时间无效`)

  return { key, value: value.value, updatedAt }
}

export function validateBackup(data: unknown): BackupFile {
  if (!isRecord(data)) invalid('备份文件格式无效')
  if (data.format !== BACKUP_FORMAT) invalid('不支持此备份文件或版本')
  if (data.schemaVersion !== 1 && data.schemaVersion !== SCHEMA_VERSION) invalid('备份文件版本不兼容，仅支持 schemaVersion 1 或 2')
  if (!Array.isArray(data.transactions) || !Array.isArray(data.categories) || !Array.isArray(data.settings)) {
    invalid('备份文件缺少账单、分类或设置数据')
  }

  const exportedAt = requireNonEmptyString(data.exportedAt, '备份文件缺少导出时间')
  const transactions = data.transactions.map((item, index) => validateTransaction(item, index))
  const categories = data.categories.map((item, index) => validateCategory(item, index))
  const settings = data.settings.map((item, index) => validateSetting(item, index))

  const transactionIds = new Set<string>()
  for (const transaction of transactions) {
    if (transactionIds.has(transaction.id)) invalid(`备份文件存在重复的账单 ID：${transaction.id}`)
    transactionIds.add(transaction.id)
  }

  const categoryIds = new Set<string>()
  const categoryById = new Map<string, Category>()
  for (const category of categories) {
    if (categoryIds.has(category.id)) invalid(`备份文件存在重复的分类 ID：${category.id}`)
    categoryIds.add(category.id)
    categoryById.set(category.id, category)
  }

  const settingKeys = new Set<string>()
  for (const setting of settings) {
    if (settingKeys.has(setting.key)) invalid(`备份文件存在重复的设置项：${setting.key}`)
    settingKeys.add(setting.key)
  }

  for (const [index, transaction] of transactions.entries()) {
    const category = categoryById.get(transaction.categoryId)
    if (!category) invalid(`第 ${index + 1} 条账单引用了不存在的分类：${transaction.categoryId}`)
    if (category.type !== transaction.type) invalid(`第 ${index + 1} 条账单的分类与收支类型不一致`)
  }

  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, transactions, categories, settings }
}

export function parseBackupJson(text: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    invalid('备份文件不是有效的 JSON，请选择由本应用导出的备份文件')
  }
  return validateBackup(data)
}

export async function createBackup(): Promise<BackupFile> {
  const snapshot = await db.transaction('r', db.transactions, db.categories, db.settings, async () => ({
    transactions: await db.transactions.toArray(),
    categories: await db.categories.toArray(),
    settings: await db.settings.toArray(),
  }))
  return { format: 'caelum-ledger-backup', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...snapshot }
}

export async function restoreBackup(data: unknown): Promise<void> {
  const file = validateBackup(data)
  try {
    await db.transaction('rw', db.transactions, db.categories, db.settings, async () => {
      await db.transactions.clear()
      await db.categories.clear()
      await db.settings.clear()
      await db.transactions.bulkAdd(file.transactions)
      await db.categories.bulkAdd(file.categories)
      await db.settings.bulkAdd(file.settings)
    })
  } catch {
    throw new Error('恢复失败：数据库写入未完成，原账本已保留')
  }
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
  const lines = [['日期','时间','类型','金额(元)','分类','项目','备注'], ...rows.map(r => [r.date, r.time ?? '', r.type === 'expense' ? '支出' : '收入', (r.amount / 100).toFixed(2), names.get(r.categoryId) ?? '已删除分类', r.project ?? '', r.note])]
  downloadFile('caelum-ledger.csv', '\ufeff' + lines.map(line => line.map(escape).join(',')).join('\r\n'), 'text/csv;charset=utf-8')
}
