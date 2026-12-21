import type { LoanPrincipalLink } from './loan-movement'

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
/** 退款独立记流水，项目和分类始终取自原支出。 */
export interface Refund {
  id: string
  transactionId: string
  amount: number // positive integer fen
  date: string
  time?: string
  note: string
  createdAt: number
  updatedAt: number
}
export interface RefundSummary {
  refunded: number
  remaining: number
  count: number
}

/** 只读流水，退款的展示信息按原单实时补全，不写入交易表。 */
export type LedgerEntry =
  | (Transaction & { refundSummary?: RefundSummary; loanPrincipal?: LoanPrincipalLink })
  | (Refund & {
      type: 'refund'
      categoryId: string
      project?: string
      originalNote: string
      loanPrincipal?: LoanPrincipalLink
    })

export interface Category {
  /** 只标记由应用补入的 v5 默认项。无来源的历史占位记录仍按自定义分类管理。 */
  defaultOrigin?: 'v5'
  id: string
  name: string
  type: TransactionType
  icon: string
  sortOrder: number
  isActive: boolean
}
export interface AppSettings {
  key: string
  value: unknown
  updatedAt: number
}
export type LoanStatus = 'pending' | 'partial' | 'settled'
export interface Loan {
  id: string
  borrower: string
  amount: number
  date: string
  dueDate?: string
  account?: string
  note: string
  createdAt: number
  updatedAt: number
}
export interface LoanRepayment {
  id: string
  loanId: string
  amount: number
  date: string
  account?: string
  note: string
  createdAt: number
  updatedAt: number
}
export interface LoanSummary extends Loan {
  repaid: number
  remaining: number
  status: LoanStatus
  overdue: boolean
  repaymentCount: number
  repayments: LoanRepayment[]
}
export interface BackupFile {
  format: 'caelum-ledger-backup'
  schemaVersion: 4
  exportedAt: string
  transactions: Transaction[]
  refunds: Refund[]
  categories: Category[]
  settings: AppSettings[]
  loans: Loan[]
  loanRepayments: LoanRepayment[]
}
