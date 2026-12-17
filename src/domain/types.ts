export type TransactionType = 'expense' | 'income'
export interface Transaction {
  id: string
  type: TransactionType
  amount: number // integer fen
  categoryId: string
  date: string // local calendar date: YYYY-MM-DD
  time?: string // optional local time: HH:mm
  project?: string // optional project name
  note: string
  createdAt: number
  updatedAt: number
  importKey?: string // optional provenance key for CSV import idempotency
}
export interface Category {
  id: string
  name: string
  type: TransactionType
  icon: string
  sortOrder: number
  isActive: boolean
}
export interface AppSettings { key: string; value: unknown; updatedAt: number }
export interface BackupFile {
  format: 'caelum-ledger-backup'
  schemaVersion: number
  exportedAt: string
  transactions: Transaction[]
  categories: Category[]
  settings: AppSettings[]
}
