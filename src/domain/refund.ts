import { isValidLocalDate, isValidLocalTime, localDate } from './date'
import { isValidAmountFen } from './money'
import type { Refund, RefundSummary, Transaction } from './types'

export function refundSummary(original: Transaction, refunds: readonly Refund[]): RefundSummary {
  const refunded = refunds.reduce((sum, refund) => sum + refund.amount, 0)
  return { refunded, remaining: original.amount - refunded, count: refunds.length }
}

export function groupRefunds(refunds: readonly Refund[]) {
  const groups = new Map<string, Refund[]>()
  for (const refund of refunds) {
    const group = groups.get(refund.transactionId)
    if (group) group.push(refund)
    else groups.set(refund.transactionId, [refund])
  }
  return groups
}

export interface RefundIssue {
  code: 'orphan-refund' | 'refund-income-parent' | 'refund-invalid-parent' | 'invalid-refund' | 'refund-overflow'
  message: string
  transactionId: string
  categoryId?: string
  refundId?: string
  refundIds?: string[]
  field?: string
}

/** 单笔问题精确到字段。总额是整组约束，不把第一笔正常退款标记为错误。 */
export function inspectRefunds(original: Transaction | undefined, refunds: readonly Refund[], today = localDate()) {
  const issues: RefundIssue[] = []
  let remaining = original?.amount
  let overflow = false
  const expense = original?.type === 'expense'
  const validOriginalDate = expense && typeof original.date === 'string' && isValidLocalDate(original.date)
  for (const item of refunds) {
    function report(code: RefundIssue['code'], field: string, message: string) {
      issues.push({
        code,
        field,
        message,
        refundId: item.id,
        transactionId: item.transactionId,
        ...(original && { categoryId: original.categoryId }),
      })
    }
    if (typeof item.transactionId !== 'string' || !item.transactionId)
      report('invalid-refund', 'transactionId', '退款缺少原账单 ID')
    else if (!original) report('orphan-refund', 'transactionId', '退款关联的原账单不存在')
    else if (original.type === 'income') report('refund-income-parent', 'transactionId', '只有支出账单可以退款')
    else if (!expense) report('refund-invalid-parent', 'transactionId', '退款原账单的收支类型无效')
    else if (item.transactionId !== original.id) report('invalid-refund', 'transactionId', '退款与原账单不匹配')

    if (!isValidAmountFen(item.amount)) {
      report('invalid-refund', 'amount', '退款金额必须是大于 0 的整数分')
    } else if (
      expense &&
      item.transactionId === original.id &&
      isValidAmountFen(original.amount) &&
      remaining !== undefined
    ) {
      if (item.amount > remaining) overflow = true
      else remaining -= item.amount
    }
    if (typeof item.date !== 'string' || !isValidLocalDate(item.date)) {
      report('invalid-refund', 'date', '退款日期无效')
    } else {
      if (validOriginalDate && item.date < original.date) report('invalid-refund', 'date', '退款日期不能早于原账单日期')
      if (item.date > today) report('invalid-refund', 'date', '退款日期不能晚于今天')
    }
    if (item.time !== undefined && (typeof item.time !== 'string' || !isValidLocalTime(item.time))) {
      report('invalid-refund', 'time', '退款时间无效')
    }
  }
  if (overflow && original) {
    issues.push({
      code: 'refund-overflow',
      field: 'amount',
      transactionId: original.id,
      categoryId: original.categoryId,
      refundIds: refunds
        .filter((item) => item.transactionId === original.id && isValidAmountFen(item.amount))
        .map((item) => item.id),
      message: '累计退款不能超过原账单金额',
    })
  }
  return issues
}

export function validateRefunds(original: Transaction | undefined, refunds: readonly Refund[], today = localDate()) {
  // 运行期若原单已损坏，不允许新增退款或在无效余额上继续计算。完整性报告中原单问题由账单校验逐项列出。
  if (refunds.length && original?.type === 'expense') {
    if (!isValidAmountFen(original.amount)) throw new Error('退款原账单金额无效')
    if (typeof original.date !== 'string' || !isValidLocalDate(original.date)) throw new Error('退款原账单日期无效')
  }
  const [issue] = inspectRefunds(original, refunds, today)
  if (issue) throw new Error(issue.message)
}
