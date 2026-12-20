import { isValidLocalDate, localDate } from './date'
import { isValidAmountFen } from './money'
import type { Loan, LoanRepayment, LoanStatus, LoanSummary } from './types'

export const LOAN_FEATURE_KEY = 'features.loanManagement'

export interface LoanDraft {
  id?: string
  borrower: string
  amount: number
  date: string
  dueDate?: string
  account?: string
  note: string
}

export interface RepaymentDraft {
  id?: string
  loanId: string
  amount: number
  date: string
  account?: string
  note: string
}

export class LoanValidationError extends Error {}

function requiredText(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new LoanValidationError(`${label}不能为空`)
  return value.trim()
}

export function validateLoanDraft(draft: LoanDraft, today = localDate()): Omit<Loan, 'id' | 'createdAt' | 'updatedAt'> {
  const borrower = requiredText(draft.borrower, '借款人')
  if (!isValidAmountFen(draft.amount)) throw new LoanValidationError('借出金额必须是大于 0 的整数分')
  if (!isValidLocalDate(draft.date)) throw new LoanValidationError('借出日期无效')
  if (draft.date > today) throw new LoanValidationError('借出日期不能晚于今天')
  if (draft.dueDate !== undefined && draft.dueDate !== '') {
    if (!isValidLocalDate(draft.dueDate)) throw new LoanValidationError('预计归还日期无效')
    if (draft.dueDate < draft.date) throw new LoanValidationError('预计归还日期不能早于借出日期')
  }
  if (draft.account !== undefined && typeof draft.account !== 'string') throw new LoanValidationError('借出账户无效')
  if (typeof draft.note !== 'string') throw new LoanValidationError('备注无效')
  return {
    borrower,
    amount: draft.amount,
    date: draft.date,
    dueDate: draft.dueDate || undefined,
    account: draft.account?.trim() || undefined,
    note: draft.note.trim(),
  }
}

export function validateRepaymentDraft(
  draft: RepaymentDraft,
  loan: Loan,
  existingOthers: readonly LoanRepayment[],
  today = localDate(),
): Omit<LoanRepayment, 'id' | 'createdAt' | 'updatedAt'> {
  if (!isValidAmountFen(draft.amount)) throw new LoanValidationError('归还金额必须是大于 0 的整数分')
  if (!isValidLocalDate(draft.date)) throw new LoanValidationError('归还日期无效')
  if (draft.date < loan.date) throw new LoanValidationError('归还日期不能早于借出日期')
  if (draft.date > today) throw new LoanValidationError('归还日期不能晚于今天')
  if (draft.account !== undefined && typeof draft.account !== 'string') throw new LoanValidationError('到账账户无效')
  if (typeof draft.note !== 'string') throw new LoanValidationError('备注无效')
  const repaid = existingOthers.reduce((sum, item) => {
    if (!Number.isSafeInteger(sum + item.amount)) throw new LoanValidationError('累计归还金额超出安全范围')
    return sum + item.amount
  }, 0)
  if (draft.amount > loan.amount - repaid) throw new LoanValidationError('归还金额不能超过待收回金额')
  return {
    loanId: loan.id,
    amount: draft.amount,
    date: draft.date,
    account: draft.account?.trim() || undefined,
    note: draft.note.trim(),
  }
}

export function summarizeLoan(loan: Loan, repayments: readonly LoanRepayment[], today = localDate()): LoanSummary {
  const repaid = repayments.reduce((sum, item) => sum + item.amount, 0)
  const remaining = loan.amount - repaid
  const status: LoanStatus = remaining <= 0 ? 'settled' : repaid > 0 ? 'partial' : 'pending'
  return {
    ...loan,
    repaid,
    remaining,
    status,
    overdue: status !== 'settled' && Boolean(loan.dueDate && today > loan.dueDate),
    repaymentCount: repayments.length,
    repayments: [...repayments].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt),
  }
}

export function summarizeLoans(loans: readonly Loan[], repayments: readonly LoanRepayment[], today = localDate()) {
  const grouped = new Map<string, LoanRepayment[]>()
  for (const repayment of repayments) {
    const list = grouped.get(repayment.loanId) ?? []
    list.push(repayment)
    grouped.set(repayment.loanId, list)
  }
  return loans.map((loan) => summarizeLoan(loan, grouped.get(loan.id) ?? [], today))
}

export function validateLoanSnapshot(loans: readonly Loan[], repayments: readonly LoanRepayment[]) {
  const issues: string[] = []
  const ids = new Set<string>()
  const loanById = new Map<string, Loan>()
  for (const loan of loans) {
    if (typeof loan.id !== 'string' || !loan.id || ids.has(loan.id))
      issues.push(`借出款 ID 重复或为空：${String(loan.id)}`)
    else {
      ids.add(loan.id)
      loanById.set(loan.id, loan)
    }
    if (!Number.isSafeInteger(loan.createdAt) || !Number.isSafeInteger(loan.updatedAt))
      issues.push(`借出款 ${String(loan.id)} 时间戳无效`)
    try {
      validateLoanDraft(loan)
    } catch (error) {
      issues.push(`借出款 ${String(loan.id)}：${error instanceof Error ? error.message : '借出款无效'}`)
    }
  }
  const repaymentIds = new Set<string>()
  const grouped = new Map<string, LoanRepayment[]>()
  for (const repayment of repayments) {
    if (typeof repayment.id !== 'string' || !repayment.id || repaymentIds.has(repayment.id))
      issues.push(`归还记录 ID 重复或为空：${String(repayment.id)}`)
    else repaymentIds.add(repayment.id)
    if (!Number.isSafeInteger(repayment.createdAt) || !Number.isSafeInteger(repayment.updatedAt))
      issues.push(`归还记录 ${String(repayment.id)} 时间戳无效`)
    const loan = loanById.get(repayment.loanId)
    if (!loan) {
      issues.push(`归还记录 ${repayment.id} 关联的借出款不存在`)
      continue
    }
    const list = grouped.get(loan.id) ?? []
    list.push(repayment)
    grouped.set(loan.id, list)
  }
  for (const [loanId, list] of grouped) {
    const loan = loanById.get(loanId)
    if (!loan) continue
    for (const repayment of list) {
      try {
        // 字段和单笔边界逐条检查，累计金额在下方统一检查，避免大账本对每笔归还反复扫描同一数组。
        validateRepaymentDraft(repayment, loan, [])
      } catch (error) {
        issues.push(`归还记录 ${String(repayment.id)}：${error instanceof Error ? error.message : '归还记录无效'}`)
      }
    }
    const total = list.reduce((sum, item) => sum + (Number.isSafeInteger(item.amount) ? item.amount : 0), 0)
    if (total > loan.amount) issues.push(`借出款 ${loan.id} 的累计归还超过本金`)
  }
  return issues
}
