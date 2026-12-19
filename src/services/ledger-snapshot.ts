import type { Transaction as DbTransaction } from 'dexie'
import type { AppSettings, Category, Refund, Transaction } from '../domain/types'
import { db } from '../repositories/db'

export interface LedgerSnapshot {
  transactions: Transaction[]
  refunds: Refund[]
  categories: Category[]
  settings: AppSettings[]
}

export interface LedgerSnapshotWithToken {
  snapshot: LedgerSnapshot
  token: string
}

function sortById<T extends { id: string }>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => a.id.localeCompare(b.id))
}

function sortSettings(rows: readonly AppSettings[]): AppSettings[] {
  return [...rows].sort((a, b) => a.key.localeCompare(b.key))
}

export function snapshotToken(snapshot: LedgerSnapshot): string {
  return JSON.stringify({
    transactions: sortById(snapshot.transactions),
    refunds: sortById(snapshot.refunds),
    categories: sortById(snapshot.categories),
    settings: sortSettings(snapshot.settings),
  })
}

export async function readSnapshotInTransaction(transaction: DbTransaction): Promise<LedgerSnapshot> {
  const [transactions, refunds, categories, settings] = await Promise.all([
    transaction.table<Transaction, string>('transactions').toArray(),
    transaction.table<Refund, string>('refunds').toArray(),
    transaction.table<Category, string>('categories').toArray(),
    transaction.table<AppSettings, string>('settings').toArray(),
  ])
  return { transactions, refunds, categories, settings }
}

export async function readLedgerSnapshot(): Promise<LedgerSnapshotWithToken> {
  return db.transaction('r', db.transactions, db.refunds, db.categories, db.settings, async (transaction) => {
    const snapshot = await readSnapshotInTransaction(transaction)
    return { snapshot, token: snapshotToken(snapshot) }
  })
}
