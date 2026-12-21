import type { Loan, LoanRepayment, Transaction } from './types'

/** 本金流水的语义。它们影响资金方向，但不属于普通收入或支出。 */
export type LoanPrincipalMovement =
  | 'lend-principal'
  | 'lend-repayment'
  | 'borrow-principal'
  | 'borrow-repayment'

export interface LoanPrincipalLink {
  movement: LoanPrincipalMovement
  loanId?: string
  repaymentId?: string
}

const movementLabels: Record<LoanPrincipalMovement, string> = {
  'lend-principal': '借出本金',
  'lend-repayment': '收回本金',
  'borrow-principal': '借入本金',
  'borrow-repayment': '归还本金',
}

export function loanPrincipalLabel(movement: LoanPrincipalMovement): string {
  return movementLabels[movement]
}

export function isLoanPrincipalMovement(value: unknown): value is LoanPrincipalMovement {
  return (
    value === 'lend-principal' ||
    value === 'lend-repayment' ||
    value === 'borrow-principal' ||
    value === 'borrow-repayment'
  )
}

export function isLoanPrincipalEntry(value: { loanPrincipal?: LoanPrincipalLink }): boolean {
  return Boolean(value.loanPrincipal && isLoanPrincipalMovement(value.loanPrincipal.movement))
}

function compact(value: string): string {
  return value.replace(/\s+/g, '').toLocaleLowerCase()
}

function transactionText(transaction: Transaction): string {
  return compact(`${transaction.project ?? ''} ${transaction.note}`)
}

function includesBorrower(transaction: Transaction, borrower: string): boolean {
  const person = compact(borrower)
  return person.length > 0 && transactionText(transaction).includes(person)
}

function hasAny(text: string, values: readonly string[]): boolean {
  return values.some(value => text.includes(value))
}

/**
 * 关联旧版本中误导入的普通交易。
 * 只接受金额、日期、收支方向、借贷关键词和对方姓名均匹配的唯一候选，不凭分类名称猜测。
 */
export function linkLegacyLoanPrincipalTransactions(
  transactions: readonly Transaction[],
  loans: readonly Loan[],
  repayments: readonly LoanRepayment[],
): Map<string, LoanPrincipalLink> {
  const links = new Map<string, LoanPrincipalLink>()
  const validLoans = loans.filter(loan => Number.isSafeInteger(loan.amount) && loan.amount > 0)
  const validRepayments = repayments.filter(item => Number.isSafeInteger(item.amount) && item.amount > 0)

  const legacyRows = transactions.filter(transaction => transactionText(transaction).length > 0)
  const principalMatches = new Map<string, Transaction[]>()
  const repaymentMatches = new Map<string, Transaction[]>()

  for (const transaction of legacyRows) {
    const text = transactionText(transaction)
    const matchingLoans = validLoans.filter(loan =>
      transaction.type === 'expense' &&
      transaction.amount === loan.amount &&
      transaction.date === loan.date &&
      hasAny(text, ['借出', '借给', '借款']) &&
      includesBorrower(transaction, loan.borrower),
    )
    if (matchingLoans.length === 1) {
      const list = principalMatches.get(matchingLoans[0].id) ?? []
      list.push(transaction)
      principalMatches.set(matchingLoans[0].id, list)
    }

    const matchingRepayments = validRepayments.filter(repayment => {
      const loan = validLoans.find(item => item.id === repayment.loanId)
      return Boolean(
        loan &&
        transaction.type === 'income' &&
        transaction.amount === repayment.amount &&
        transaction.date === repayment.date &&
        hasAny(text, ['收回', '归还', '还款', '还钱']) &&
        includesBorrower(transaction, loan.borrower),
      )
    })
    if (matchingRepayments.length === 1) {
      const list = repaymentMatches.get(matchingRepayments[0].id) ?? []
      list.push(transaction)
      repaymentMatches.set(matchingRepayments[0].id, list)
    }
  }

  for (const [loanId, rows] of principalMatches) {
    if (rows.length === 1) links.set(rows[0].id, { movement: 'lend-principal', loanId })
  }
  for (const [repaymentId, rows] of repaymentMatches) {
    if (rows.length !== 1 || links.has(rows[0].id)) continue
    const repayment = validRepayments.find(item => item.id === repaymentId)
    if (repayment) links.set(rows[0].id, { movement: 'lend-repayment', loanId: repayment.loanId, repaymentId })
  }
  return links
}

const csvLoanMovementPatterns: Array<{ movement: LoanPrincipalMovement; patterns: readonly RegExp[] }> = [
  { movement: 'lend-principal', patterns: [/^借出(?:本金)?$/u, /^借给/u, /^借出/u] },
  { movement: 'lend-repayment', patterns: [/^收回(?:本金)?$/u, /^收回/u] },
  { movement: 'borrow-principal', patterns: [/^借入(?:本金)?$/u, /^借到/u, /^借入/u] },
  {
    movement: 'borrow-repayment',
    patterns: [/^归还(?:本金)?$/u, /^还款(?:本金)?$/u, /^还钱/u, /^归还/u],
  },
]

/** 从 CSV 的类型、项目或备注识别本金行，防止它被降级成普通收入或支出。 */
export function detectCsvLoanPrincipalMovement(values: readonly string[]): LoanPrincipalMovement | undefined {
  for (const value of values) {
    const text = value.trim()
    if (!text) continue
    const matched = csvLoanMovementPatterns.find(item => item.patterns.some(pattern => pattern.test(text)))
    if (matched) return matched.movement
  }
  return undefined
}
