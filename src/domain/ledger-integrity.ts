import { groupRefunds, validateRefunds } from './refund'
import type { Category, Refund, Transaction } from './types'

export type LedgerIntegrityIssueCode =
  | 'missing-category'
  | 'category-type-mismatch'
  | 'orphan-refund'
  | 'refund-income-parent'
  | 'refund-overflow'
  | 'invalid-refund'
  | 'invalid-record'

export interface LedgerIntegrityIssue {
  code: LedgerIntegrityIssueCode
  message: string
  categoryId?: string
  transactionId?: string
  refundId?: string
}

export interface LedgerIntegrityReport {
  issues: LedgerIntegrityIssue[]
  blocking: LedgerIntegrityIssue[]
}

export interface LedgerIntegrityInput {
  transactions: readonly Transaction[]
  refunds: readonly Refund[]
  categories: readonly Category[]
}

export function inspectLedgerIntegrity(input: LedgerIntegrityInput): LedgerIntegrityReport {
  const issues: LedgerIntegrityIssue[] = []
  const categoryById = new Map(input.categories.map((item) => [item.id, item]))
  const transactionById = new Map(input.transactions.map((item) => [item.id, item]))
  const refundsByTransaction = groupRefunds(input.refunds)

  for (const transaction of input.transactions) {
    const category = categoryById.get(transaction.categoryId)
    if (!category) {
      issues.push({
        code: 'missing-category',
        message: `账单 ${transaction.id} 引用了不存在的分类 ${transaction.categoryId}`,
        categoryId: transaction.categoryId,
        transactionId: transaction.id,
      })
    } else if (category.type !== transaction.type) {
      issues.push({
        code: 'category-type-mismatch',
        message: `账单 ${transaction.id} 的分类与收支类型不一致`,
        categoryId: transaction.categoryId,
        transactionId: transaction.id,
      })
    }
  }

  for (const refund of input.refunds) {
    const original = transactionById.get(refund.transactionId)
    if (!original) {
      issues.push({
        code: 'orphan-refund',
        message: `退款 ${refund.id} 找不到原账单 ${refund.transactionId}`,
        transactionId: refund.transactionId,
        refundId: refund.id,
      })
      continue
    }
    if (original.type !== 'expense') {
      issues.push({
        code: 'refund-income-parent',
        message: `只有支出账单可以退款：退款 ${refund.id} 关联了收入账单 ${original.id}`,
        transactionId: original.id,
        refundId: refund.id,
      })
    }
  }

  for (const [transactionId, refunds] of refundsByTransaction) {
    const original = transactionById.get(transactionId)
    if (!original || original.type !== 'expense') continue
    try {
      validateRefunds(original, refunds)
    } catch (error) {
      const message = error instanceof Error ? error.message : `退款 ${transactionId} 关联数据无效`
      const code = message.includes('累计退款不能超过') ? 'refund-overflow' : 'invalid-refund'
      issues.push({
        code,
        message,
        transactionId,
        refundId: refunds[0]?.id,
      })
    }
  }

  return { issues, blocking: issues }
}
