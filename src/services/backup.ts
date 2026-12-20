import { planV5Categories } from '../domain/category'
import { encodeLedgerValue, isJsonTree, LedgerValueError, type ValueGraph } from './ledger-value'
import { db } from '../repositories/db'
import { ledgerRepository } from '../repositories/ledger'
import { inspectLedgerIntegrity, type LedgerIntegrityIssue } from '../domain/ledger-integrity'
import { matchesSnapshot, readLedgerTables, readSnapshotInTransaction, type LedgerSnapshot } from './ledger-snapshot'
import { publishLedgerSync } from './ledger-sync'
import type { BackupFile } from '../domain/types'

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

export type DiagnosticBackupFile = {
  format: typeof DIAGNOSTIC_BACKUP_FORMAT
  schemaVersion: 3
  exportedAt: string
  restorable: false
  integrityIssues: LedgerIntegrityIssue[]
} & (
  | ({ encoding: 'json' } & LedgerSnapshot)
  | ({ encoding: 'structured-rows-v1' } & Record<keyof LedgerSnapshot, ValueGraph[]>)
)

function invalid(message: string): never {
  throw new Error(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

const tableNames = ['transactions', 'refunds', 'categories', 'settings'] as const
const optionalKeys = {
  transactions: ['time', 'project', 'importKey'],
  refunds: ['time'],
  categories: [],
  settings: [],
} as const
const tableLabels = { transactions: '账单', refunds: '退款', categories: '分类', settings: '设置' }

// 所有入口共用领域校验。文件另检查 JSON 能否无损表达每行，仓储的可选空字段允许缺省。
function inspectSnapshot(snapshot: LedgerSnapshot): LedgerIntegrityIssue[] {
  const { issues } = inspectLedgerIntegrity(snapshot)
  for (const table of tableNames) {
    for (const [index, row] of snapshot[table].entries()) {
      if (isJsonTree(row, optionalKeys[table])) continue
      const key = table === 'settings' ? snapshot.settings[index].key : snapshot[table][index].id
      const id = typeof key === 'string' ? key : undefined
      issues.push({
        code: 'non-json-value',
        message: `第 ${index + 1} 条${tableLabels[table]}含有无法用 JSON 无损表示的值`,
        ...{
          transactions: { transactionId: id },
          refunds: { refundId: id },
          categories: { categoryId: id },
          settings: { settingKey: id },
        }[table],
      })
    }
  }
  return issues
}

function checkBackupFile(data: unknown): BackupFile {
  if (!isRecord(data)) invalid('备份文件格式无效')
  if (data.format !== BACKUP_FORMAT || data.restorable === false) invalid('不支持此备份文件或版本')
  if (data.schemaVersion !== 1 && data.schemaVersion !== 2 && data.schemaVersion !== SCHEMA_VERSION)
    invalid('备份文件版本不兼容，仅支持 schemaVersion 1、2 或 3')
  if (data.schemaVersion !== SCHEMA_VERSION && data.refunds !== undefined) invalid('旧版备份不应包含退款数据')
  const refunds = data.schemaVersion === SCHEMA_VERSION ? data.refunds : []
  if (!Array.isArray(refunds)) invalid('备份文件缺少退款数据')
  const { transactions, categories, settings, exportedAt } = data
  if (!Array.isArray(transactions) || !Array.isArray(categories) || !Array.isArray(settings)) {
    invalid('备份文件缺少账单、分类或设置数据')
  }
  if (typeof exportedAt !== 'string' || !exportedAt) invalid('备份文件缺少导出时间')
  const snapshot = { transactions, refunds, categories, settings }
  for (const table of tableNames) {
    for (const [index, row] of snapshot[table].entries()) {
      if (!isRecord(row)) invalid(`第 ${index + 1} 条${tableLabels[table]}数据无效`)
    }
  }
  const [issue] = inspectSnapshot(snapshot)
  if (issue) invalid(issue.message)
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt, ...snapshot }
}

export function validateBackup(data: unknown): BackupFile {
  // 验证可无损表达后脱离 Vue Proxy，保留项目原文和历史扩展。写事务等待期间输入也不会变化。
  return JSON.parse(JSON.stringify(checkBackupFile(data)))
}

export function parseBackupJson(text: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    invalid('备份文件不是有效的 JSON，请选择由本应用导出的备份文件')
  }
  // 文件刚刚解析，预览无需再次拷贝整个账本。
  return checkBackupFile(data)
}

export async function createBackup(): Promise<BackupFile> {
  const snapshot = await readLedgerTables()
  const issues = inspectSnapshot(snapshot)
  if (issues.length) throw new BackupIntegrityError(issues)
  return { format: BACKUP_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), ...snapshot }
}

export async function createDiagnosticBackup(): Promise<DiagnosticBackupFile> {
  const snapshot = await readLedgerTables()
  const header = {
    format: DIAGNOSTIC_BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    restorable: false,
    integrityIssues: inspectSnapshot(snapshot),
  } as const
  if (tableNames.every((table) => snapshot[table].every((row) => isJsonTree(row)))) {
    return { ...header, encoding: 'json', ...snapshot }
  }
  // IndexedDB 逐行结构化克隆，引用只在一行内共享。标签只在独立诊断格式中解释。
  return {
    ...header,
    encoding: 'structured-rows-v1',
    transactions: snapshot.transactions.map(encodeLedgerValue),
    refunds: snapshot.refunds.map(encodeLedgerValue),
    categories: snapshot.categories.map(encodeLedgerValue),
    settings: snapshot.settings.map(encodeLedgerValue),
  }
}

export async function restoreBackup(data: unknown, expectedSnapshotToken: string): Promise<void> {
  if (typeof expectedSnapshotToken !== 'string' || !expectedSnapshotToken) throw new RestoreConflictError()
  const file = validateBackup(data)
  const { missing } = planV5Categories(file.categories)
  try {
    await db.transaction('rw', db.transactions, db.refunds, db.categories, db.settings, async (transaction) => {
      const current = await readSnapshotInTransaction(transaction)
      if (!matchesSnapshot(current, expectedSnapshotToken)) throw new RestoreConflictError()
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
    if (error instanceof RestoreConflictError || error instanceof LedgerValueError) throw error
    throw new Error('恢复失败：数据库写入未完成，原账本已保留')
  }
  publishLedgerSync('restore')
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
