import Dexie, { type Table, type Transaction as DbTransaction } from 'dexie'
import type { AppSettings, Category, Loan, LoanRepayment, Refund, Transaction } from '../domain/types'
import type { BirthdayVideoStoredRecord } from '../domain/birthday-video'
import { DEFAULT_CATEGORIES, V3_DEFAULT_CATEGORIES } from '../domain/categories'
import { planV5Categories } from '../domain/category'
import { inspectLedgerIntegrity, type LedgerIntegrityIssue } from '../domain/ledger-integrity'

/** Adds new default categories without overwriting user data. Safe to run inside a Dexie upgrade. */
export async function applyV3CategoryMigration(categories: Table<Category, string>): Promise<void> {
  const existing = await categories.toArray()
  const existingIds = new Set(existing.map((category) => category.id))
  const missing = V3_DEFAULT_CATEGORIES.filter((category) => !existingIds.has(category.id))
  if (missing.length) {
    // v1/v2 跨级升级时，先排除已经被历史交易占用、却缺少分类的 ID。
    const referenced = await categories.db
      .table('transactions')
      .where('categoryId')
      .anyOf(missing.map((row) => row.id))
      .uniqueKeys()
    const safe = missing.filter((row) => !referenced.includes(row.id))
    if (safe.length) await categories.bulkAdd(safe.map((row) => ({ ...row })))
  }
  const daily = existing.find((category) => category.id === 'expense-6')
  if (daily?.name === '日用') await categories.update('expense-6', { name: '日用百货' })
}

// 升级及运行期使用同一个事务快照。即使同名分类暂时挡住补齐，也要提示悬空引用。
async function inspectCategories(tx: DbTransaction, onlyMissing = false) {
  const rows = await tx.table<Category, string>('categories').toArray()
  const missing = rows.every((row) => typeof row.name === 'string') ? planV5Categories(rows).missing : []
  if (onlyMissing && !missing.length) return { safe: [], warnings: [], issues: [] }
  const [transactions, refunds, settings] = await Promise.all([
    tx.table<Transaction, string>('transactions').toArray(),
    tx.table<Refund, string>('refunds').toArray(),
    tx.storeNames.includes('settings') ? tx.table<AppSettings, string>('settings').toArray() : undefined,
  ])
  const report = inspectLedgerIntegrity({ transactions, refunds, categories: rows, settings })
  // 空分类表也不能用默认项接管任何历史引用。
  const addedIds = new Set(DEFAULT_CATEGORIES.map((item) => item.id))
  const blocked = new Set(
    report.issues
      .filter((issue) => issue.code === 'missing-category' && issue.categoryId && addedIds.has(issue.categoryId))
      .map((issue) => issue.categoryId),
  )
  const safe = missing.filter((row) => !blocked.has(row.id))
  const warnings: string[] = []
  const summarized = new Set<LedgerIntegrityIssue>()
  for (const id of blocked) {
    const originals = transactions.filter((row) => row.categoryId === id)
    const originalIds = new Set(originals.map((row) => row.id))
    const relatedRefunds = refunds.filter((row) => originalIds.has(row.transactionId))
    const reason = report.issues.find(
      (issue) => issue.transactionId && originalIds.has(issue.transactionId) && issue.code !== 'missing-category',
    )
    if (reason) summarized.add(reason)
    warnings.push(
      `分类 ${id} 缺失，涉及 ${originals.length} 笔账单和 ${relatedRefunds.length} 笔退款。${reason ? reason.message + '。' : ''}已保留原记录，未自动归类。请先核对原账单和有效备份。`,
    )
  }
  for (const issue of report.issues) {
    if (summarized.has(issue)) continue
    if (issue.code === 'missing-category' && issue.categoryId && blocked.has(issue.categoryId)) continue
    const owner = issue.code === 'refund-overflow' ? issue.transactionId : issue.refundId
    warnings.push(owner ? `${issue.message}（${owner}）` : issue.message)
  }
  return { safe, warnings, issues: report.issues }
}

export async function completeCategories(tx: DbTransaction) {
  const { safe } = await inspectCategories(tx, true)
  if (safe.length) await tx.table<Category, string>('categories').bulkAdd(safe)
}

export const STALE_DATABASE_MESSAGE = '账本版本已变化，当前页面已停止写入。请先复制未保存的内容，再刷新页面。'

export class LedgerDatabase extends Dexie {
  transactions!: Table<Transaction, string>
  refunds!: Table<Refund, string>
  categories!: Table<Category, string>
  settings!: Table<AppSettings, string>
  birthdayVideos!: Table<BirthdayVideoStoredRecord, string>
  loans!: Table<Loan, string>
  loanRepayments!: Table<LoanRepayment, string>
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
    this.version(5).upgrade(completeCategories)
    this.version(6).stores({
      loans: 'id, borrower, date, dueDate',
      loanRepayments: 'id, loanId, date',
    })

    // Dexie 默认允许旧实例在 versionchange 后自动重连，且可能以更高的原生版本打开。
    this.on('versionchange', () => {
      this.close({ disableAutoOpen: true })
      return false
    })
    this.on(
      'ready',
      () => {
        if (this.backendDB().version > this.verno * 10) throw new Error(STALE_DATABASE_MESSAGE)
      },
      true,
    )
  }
}
export const db = new LedgerDatabase()

export function categoryIntegrity() {
  return db.transaction('r', db.categories, db.transactions, db.refunds, db.settings, (tx) => inspectCategories(tx))
}

// 读订阅仅触发检查，写入前必须在独立读写事务中重算，避免并发重复补齐。
export function reconcileCategories() {
  return db.transaction('rw', db.categories, db.transactions, db.refunds, completeCategories)
}

export async function initializeDatabase() {
  await db.open()
  await reconcileCategories()
}
