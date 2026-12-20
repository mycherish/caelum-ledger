import { createId } from '../domain/id'
import { assertRecordUnchanged } from '../domain/record-equality'
import {
  LOAN_FEATURE_KEY,
  summarizeLoans,
  validateLoanDraft,
  validateLoanSnapshot,
  validateRepaymentDraft,
  type LoanDraft,
  type RepaymentDraft,
} from '../domain/loan'
import type { Loan, LoanRepayment } from '../domain/types'
import { db } from './db'
import { publishLedgerSync } from '../services/ledger-sync'

async function assertEnabled() {
  const enabled = Boolean((await db.settings.get(LOAN_FEATURE_KEY))?.value)
  if (!enabled) throw new Error('借贷管理未开启')
}

export const loanRepository = {
  async enabled() {
    try {
      return Boolean((await db.settings.get(LOAN_FEATURE_KEY))?.value)
    } catch {
      return false
    }
  },
  async list() {
    return db.transaction('r', [db.loans, db.loanRepayments], async () => {
      const [loans, repayments] = await Promise.all([db.loans.toArray(), db.loanRepayments.toArray()])
      return summarizeLoans(loans, repayments)
    })
  },
  async get(id: string) {
    return db.transaction('r', [db.loans, db.loanRepayments], async () => {
      const loan = await db.loans.get(id)
      if (!loan) return undefined
      return summarizeLoans([loan], await db.loanRepayments.where('loanId').equals(id).toArray())[0]
    })
  },
  async summary() {
    const rows = await this.list()
    return {
      amount: rows.reduce((sum, row) => sum + row.amount, 0),
      repaid: rows.reduce((sum, row) => sum + row.repaid, 0),
      remaining: rows.reduce((sum, row) => sum + row.remaining, 0),
      pendingCount: rows.filter((row) => row.status !== 'settled').length,
      overdueCount: rows.filter((row) => row.overdue).length,
    }
  },
  async save(draft: LoanDraft, expected?: Loan) {
    const result = await db.transaction('rw', db.loans, db.loanRepayments, db.settings, async () => {
      await assertEnabled()
      const existing = draft.id ? await db.loans.get(draft.id) : undefined
      if (draft.id && !existing) throw new Error('借出款已被删除')
      if (expected) assertRecordUnchanged(existing, expected, '借出款')
      const fields = validateLoanDraft(draft)
      const repayments = existing ? await db.loanRepayments.where('loanId').equals(existing.id).toArray() : []
      if (repayments.reduce((sum, item) => sum + item.amount, 0) > fields.amount)
        throw new Error('借出金额不能低于累计已归还金额')
      const earliestRepayment = repayments.map((item) => item.date).sort()[0]
      if (earliestRepayment && fields.date > earliestRepayment) throw new Error('借出日期不能晚于已有归还日期')
      const item = existing
        ? Object.assign(existing, fields, { id: existing.id, createdAt: existing.createdAt, updatedAt: Date.now() })
        : ({ ...fields, id: createId(), createdAt: Date.now(), updatedAt: Date.now() } as Loan)
      await db.loans.put(item)
      return item
    })
    publishLedgerSync('mutation')
    return result
  },
  async remove(id: string, expected?: Loan) {
    await db.transaction('rw', db.loans, db.loanRepayments, db.settings, async () => {
      await assertEnabled()
      const current = await db.loans.get(id)
      if (expected) assertRecordUnchanged(current, expected, '借出款')
      if (await db.loanRepayments.where('loanId').equals(id).count()) throw new Error('已有归还记录，不能删除借出款')
      await db.loans.delete(id)
    })
    publishLedgerSync('mutation')
  },
  async saveRepayment(draft: RepaymentDraft, expected?: LoanRepayment) {
    const result = await db.transaction('rw', db.loans, db.loanRepayments, db.settings, async () => {
      await assertEnabled()
      const loan = await db.loans.get(draft.loanId)
      if (!loan) throw new Error('借出款不存在')
      const existing = draft.id ? await db.loanRepayments.get(draft.id) : undefined
      if (draft.id && !existing) throw new Error('归还记录已被删除')
      if (expected) assertRecordUnchanged(existing, expected, '归还记录')
      if (existing && existing.loanId !== draft.loanId) throw new Error('不能更换关联借出款')
      const others = await db.loanRepayments.where('loanId').equals(loan.id).toArray()
      const fields = validateRepaymentDraft(
        draft,
        loan,
        others.filter((item) => item.id !== draft.id),
      )
      const item = existing
        ? Object.assign(existing, fields, { id: existing.id, createdAt: existing.createdAt, updatedAt: Date.now() })
        : ({ ...fields, id: createId(), createdAt: Date.now(), updatedAt: Date.now() } as LoanRepayment)
      await db.loanRepayments.put(item)
      return item
    })
    publishLedgerSync('mutation')
    return result
  },
  async removeRepayment(id: string, expected?: LoanRepayment) {
    await db.transaction('rw', db.loanRepayments, db.settings, async () => {
      await assertEnabled()
      const current = await db.loanRepayments.get(id)
      if (expected) assertRecordUnchanged(current, expected, '归还记录')
      await db.loanRepayments.delete(id)
    })
    publishLedgerSync('mutation')
  },
  async validateAll() {
    return db.transaction('r', [db.loans, db.loanRepayments], async () => {
      const [loans, repayments] = await Promise.all([db.loans.toArray(), db.loanRepayments.toArray()])
      return validateLoanSnapshot(loans, repayments)
    })
  },
}
