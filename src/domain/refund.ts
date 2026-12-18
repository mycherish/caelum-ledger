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

/** 同一组规则用于提交退款、修改原单及恢复备份。递减余额避免超大金额相加溢出。 */
export function validateRefunds(original: Transaction | undefined, refunds: readonly Refund[], today = localDate()) {
  if (!refunds.length) return
  if (!original) throw new Error('退款关联的原账单不存在')
  if (original.type !== 'expense') throw new Error('只有支出账单可以退款')
  let remaining = original.amount
  for (const item of refunds) {
    if (item.transactionId !== original.id) throw new Error('退款与原账单不匹配')
    if (!isValidAmountFen(item.amount)) throw new Error('退款金额必须是大于 0 的整数分')
    if (item.amount > remaining) throw new Error('累计退款不能超过原账单金额')
    if (!isValidLocalDate(item.date)) throw new Error('退款日期无效')
    if (item.date < original.date) throw new Error('退款日期不能早于原账单日期')
    if (item.date > today) throw new Error('退款日期不能晚于今天')
    if (item.time !== undefined && !isValidLocalTime(item.time)) throw new Error('退款时间无效')
    remaining -= item.amount
  }
}
