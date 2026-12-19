import { isV5Default, planV5Categories } from '../domain/category'
import { db } from '../repositories/db'
import { ledgerRepository } from '../repositories/ledger'
import { isValidLocalDate, isValidLocalTime } from '../domain/date'
import { normalizeProjectName, PROJECT_MAX_LENGTH } from '../domain/project'
import { groupRefunds, validateRefunds } from '../domain/refund'
import { inspectLedgerIntegrity, type LedgerIntegrityIssue } from '../domain/ledger-integrity'
import { readLedgerSnapshot, readSnapshotInTransaction, snapshotToken, type LedgerSnapshot } from './ledger-snapshot'
import type { AppSettings, BackupFile, Category, Refund, Transaction, TransactionType } from '../domain/types'

const BACKUP_FORMAT = 'caelum-ledger-backup'
const DIAGNOSTIC_BACKUP_FORMAT = 'caelum-ledger-diagnostic-backup'
const SCHEMA_VERSION = 3

export class RestoreConflictError extends Error {
  constructor() {
    super('恢复已停止：预览后账本发生变化，请重新读取备份并确认')
    this.name = 'RestoreConflictError'
  }
}

export class BackupIntegrityError extends Error {
  constructor(public readonly issues: LedgerIntegrityIssue[]) {
    super(`无法生成标准备份：发现 ${issues.length} 项账本数据异常，请先核对或导出诊断备份`)
    this.name = 'BackupIntegrityError'
  }
}

export interface DiagnosticBackupFile {
  format: typeof DIAGNOSTIC_BACKUP_FORMAT
  schemaVersion: 3
  exportedAt: string
  restorable: false
  integrityIssues: LedgerIntegrityIssue[]
  transactions: Transaction[]
  refunds: Refund[]
  categories: Category[]
  settings: AppSettings[]
}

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

function validateRefund(value: unknown, index: number): Refund {
  const label = `第 ${index + 1} 条退款`
  if (!isRecord(value)) invalid(`${label}数据无效`)
  return {
    id: requireNonEmptyString(value.id, `${label}缺少 ID`),
    transactionId: requireNonEmptyString(value.transactionId, `${label}缺少原账单 ID`),
    amount: requireAmount(value.amount, `${label}金额无效`),
    date: requireText(value.date, `${label}日期无效`),
    ...(value.time === undefined ? {} : { time: requireText(value.time, `${label}时间无效`) }),
    note: requireText(value.note, `${label}备注无效`),
    createdAt: requireTimestamp(value.createdAt, `${label}创建时间无效`),
    updatedAt: requireTimestamp(value.updatedAt, `${label}更新时间无效`),
  }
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

  const row: Category = { id, name, type, icon, sortOrder, isActive }
  if (value.defaultOrigin === 'v5' && isV5Default({ ...row, defaultOrigin: 'v5' })) row.defaultOrigin = 'v5'
  return row
}

// 在事务前重建每层 JSON，避免嵌套的响应式代理进入 IndexedDB。
function copySettingValue(value: unknown): unknown {
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value)) return value
  if (Array.isArray(value)) return Array.from(value, copySettingValue)
  if (isRecord(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, copySettingValue(item)]))
  }
  invalid('设置值必须是有效的 JSON 数据')
}

function validateSetting(value: unknown, index: number): AppSettings {
  if (!isRecord(value)) invalid(`第 ${index + 1} 项设置数据无效`)

  const key = requireNonEmptyString(value.key, `第 ${index + 1} 项设置缺少有效 key`)
  if (!Object.prototype.hasOwnProperty.call(value, 'value')) invalid(`第 ${index + 1} 项设置缺少 value`)
  const updatedAt = requireTimestamp(value.updatedAt, `第 ${index + 1} 项设置的更新时间无效`)

  return { key, value: copySettingValue(value.value), updatedAt }
}

export function validateBackup(data: unknown): BackupFile {
  if (!isRecord(data)) invalid('备份文件格式无效')
  if (data.format !== BACKUP_FORMAT) invalid('不支持此备份文件或版本')
  if (data.schemaVersion !== 1 && data.schemaVersion !== 2 && data.schemaVersion !== SCHEMA_VERSION) invalid('备份文件版本不兼容，仅支持 schemaVersion 1、2 或 3')
  if (data.schemaVersion !== SCHEMA_VERSION && data.refunds !== undefined) invalid('旧版备份不应包含退款数据')
  const rawRefunds = data.schemaVersion === SCHEMA_VERSION ? data.refunds : []
  if (!Array.isArray(rawRefunds)) invalid('备份文件缺少退款数据')
  const refunds = rawRefunds.map(validateRefund)
  if (!Array.isArray(data.transactions) || !Array.isArray(data.categories) || !Array.isArray(data.settings)) {
    invalid('备份文件缺少账单、分类或设置数据')
  }

  const exportedAt = requireNonEmptyString(data.exportedAt, '备份文件缺少导出时间')
  const transactions = data.transactions.map((item, index) => validateTransaction(item, index))
  const categories = data.categories.map((item, index) => validateCategory(item, index))
  const settings = data.settings.map((item, index) => validateSetting(item, index))

  const transactionById = new Map<string, Transaction>()
  for (const transaction of transactions) {
    if (transactionById.has(transaction.id)) invalid(`备份文件存在重复的账单 ID：${transaction.id}`)
    transactionById.set(transaction.id, transaction)
  }
  if (new Set(refunds.map(item => item.id)).size !== refunds.length) invalid('备份文件存在重复的退款 ID')
  for (const [id, items] of groupRefunds(refunds)) {
    validateRefunds(transactionById.get(id), items)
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

  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, transactions, refunds, categories, settings }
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

function snapshotBackup(snapshot: LedgerSnapshot): BackupFile {
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...snapshot }
}

function inspectSnapshot(snapshot: LedgerSnapshot): LedgerIntegrityIssue[] {
  const issues = [...inspectLedgerIntegrity(snapshot).blocking]
  try {
    validateBackup(snapshotBackup(snapshot))
  } catch (error) {
    issues.push({
      code: 'invalid-record',
      message: error instanceof Error ? error.message : '账本数据无法生成可恢复备份',
    })
  }
  return issues.filter((issue, index, all) => all.findIndex((item) => item.message === issue.message) === index)
}

export async function createBackup(): Promise<BackupFile> {
  const { snapshot } = await readLedgerSnapshot()
  const issues = inspectSnapshot(snapshot)
  if (issues.length) throw new BackupIntegrityError(issues)
  return validateBackup(snapshotBackup(snapshot))
}

export async function createDiagnosticBackup(): Promise<DiagnosticBackupFile> {
  const { snapshot } = await readLedgerSnapshot()
  return {
    format: DIAGNOSTIC_BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    restorable: false,
    integrityIssues: inspectSnapshot(snapshot),
    ...snapshot,
  }
}

export async function restoreBackup(data: unknown, expectedSnapshotToken?: string): Promise<void> {
  const file = validateBackup(data)
  const { missing } = planV5Categories(file.categories)
  try {
    await db.transaction('rw', db.transactions, db.refunds, db.categories, db.settings, async (transaction) => {
      if (expectedSnapshotToken !== undefined) {
        const current = await readSnapshotInTransaction(transaction)
        if (snapshotToken(current) !== expectedSnapshotToken) throw new RestoreConflictError()
      }
      await db.transactions.clear()
      await db.refunds.clear()
      await db.categories.clear()
      await db.settings.clear()
      await db.transactions.bulkAdd(file.transactions)
      await db.refunds.bulkAdd(file.refunds)
      await db.categories.bulkAdd([...file.categories, ...missing])
      await db.settings.bulkAdd(file.settings)
    })
  } catch (error) {
    if (error instanceof RestoreConflictError) throw error
    throw new Error('恢复失败：数据库写入未完成，原账本已保留')
  }
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
}

export async function createLedgerCsv(): Promise<string> {
  const [rows, categories] = await db.transaction('r', db.transactions, db.refunds, db.categories, () =>
    Promise.all([ledgerRepository.entries(), db.categories.toArray()]))
  const names = new Map(categories.map(c => [c.id, c.name]))
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const labels = { expense: '支出', income: '收入', refund: '退款' }
  const lines = [['日期', '时间', '类型', '金额(元)', '分类', '项目', '备注', '流水ID', '原账单ID']]
  for (const row of rows.reverse()) {
    const amount = `${Math.floor(row.amount / 100)}.${String(row.amount % 100).padStart(2, '0')}`
    lines.push([row.date, row.time ?? '', labels[row.type], amount, names.get(row.categoryId) ?? '已删除分类',
      row.project ?? '', row.note, row.id, row.type === 'refund' ? row.transactionId : ''])
  }
  return '\ufeff' + lines.map(line => line.map(escape).join(',')).join('\r\n')
}

export async function exportCsv() {
  downloadFile('caelum-ledger.csv', await createLedgerCsv(), 'text/csv;charset=utf-8')
}
