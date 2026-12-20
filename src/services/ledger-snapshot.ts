import type { Transaction as DbTransaction } from 'dexie'
import type { AppSettings, Category, Loan, LoanRepayment, Refund, Transaction } from '../domain/types'
import { db } from '../repositories/db'
import { encodeLedgerValue, LedgerValueError } from './ledger-value'

export interface LedgerSnapshot {
  transactions: Transaction[]
  refunds: Refund[]
  categories: Category[]
  settings: AppSettings[]
  loans?: Loan[]
  loanRepayments?: LoanRepayment[]
}

export interface LedgerSnapshotWithToken {
  snapshot: LedgerSnapshot
  token: string
}

// 完整性检查必须区分缺失字段、显式 undefined 和负零等特殊数值。
function scalar(value: unknown) {
  return (
    value === undefined ||
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0))
  )
}

// 每行独立克隆。连续同形的扁平记录共享一次字段名，复杂行独立编码引用图。
// 每段由类型前缀和换行分隔；JSON 字符串的换行会转义，用户字段无法与分隔符混淆。
function* rowParts<T extends object>(rows: readonly T[], key: (row: T) => string) {
  if (rows.some((row) => typeof key(row) !== 'string')) throw new LedgerValueError('主键类型异常')
  // IndexedDB 的 getAll 通常已经按主键排列。
  const ordered = rows.some((row, i) => i > 0 && key(row) < key(rows[i - 1]))
    ? [...rows].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
    : rows
  let previousKeys: string[] = []
  let columns: string[] = []
  for (const row of ordered) {
    const keys = Object.keys(row)
    const sameKeys = keys.length === previousKeys.length && keys.every((name, i) => name === previousKeys[i])
    const sorted = sameKeys ? columns : [...keys].sort()
    const values = []
    for (const name of sorted) {
      const item = row[name as keyof T]
      if (!scalar(item)) break
      // 标量行没有用户数组，空数组可唯一表示显式 undefined。
      values.push(item === undefined ? [] : item)
    }
    if (values.length !== keys.length || Array.isArray(row)) {
      yield 'g' + JSON.stringify(encodeLedgerValue(row)) + '\n'
      continue
    }
    if (!sameKeys) {
      if (sorted.length !== columns.length || sorted.some((name, i) => name !== columns[i])) {
        yield 'k' + JSON.stringify(sorted) + '\n'
      }
      columns = sorted
      previousKeys = keys
    }
    yield 'v' + JSON.stringify(values) + '\n'
  }
}

function* snapshotParts(snapshot: LedgerSnapshot) {
  yield 'transactions\n'
  yield* rowParts(snapshot.transactions, (row) => row.id)
  yield 'refunds\n'
  yield* rowParts(snapshot.refunds, (row) => row.id)
  yield 'categories\n'
  yield* rowParts(snapshot.categories, (row) => row.id)
  yield 'settings\n'
  yield* rowParts(snapshot.settings, (row) => row.key)
  yield 'loans\n'
  yield* rowParts(snapshot.loans ?? [], (row) => row.id)
  yield 'loanRepayments\n'
  yield* rowParts(snapshot.loanRepayments ?? [], (row) => row.id)
}

export function snapshotToken(snapshot: LedgerSnapshot): string {
  return Array.from(snapshotParts(snapshot)).join('')
}

// 最终事务内逐段比较，不构造第二份全库字符串。
export function matchesSnapshot(snapshot: LedgerSnapshot, token: string): boolean {
  let offset = 0
  for (const part of snapshotParts(snapshot)) {
    if (!token.startsWith(part, offset)) return false
    offset += part.length
  }
  return offset === token.length
}

export async function readSnapshotInTransaction(transaction: DbTransaction): Promise<LedgerSnapshot> {
  const [transactions, refunds, categories, settings, loans, loanRepayments] = await Promise.all([
    transaction.table<Transaction, string>('transactions').toArray(),
    transaction.table<Refund, string>('refunds').toArray(),
    transaction.table<Category, string>('categories').toArray(),
    transaction.table<AppSettings, string>('settings').toArray(),
    transaction.table<Loan, string>('loans').toArray(),
    transaction.table<LoanRepayment, string>('loanRepayments').toArray(),
  ])
  return { transactions, refunds, categories, settings, loans, loanRepayments }
}

export function readLedgerTables(): Promise<LedgerSnapshot> {
  return db.transaction('r', [db.transactions, db.refunds, db.categories, db.settings, db.loans, db.loanRepayments], readSnapshotInTransaction)
}

export async function readLedgerSnapshot(): Promise<LedgerSnapshotWithToken> {
  const snapshot = await readLedgerTables()
  return { snapshot, token: snapshotToken(snapshot) }
}
