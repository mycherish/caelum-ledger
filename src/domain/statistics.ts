import { normalizeProjectName } from './project'
import { isLoanPrincipalEntry } from './loan-movement'
import type { LedgerEntry } from './types'
import type { LoanPrincipalLink } from './loan-movement'

type Movement = Pick<LedgerEntry, 'amount' | 'type'> & { loanPrincipal?: LoanPrincipalLink }

export function netExpense(row: Movement) {
  if (isLoanPrincipalEntry(row)) return 0
  if (row.type === 'income') return 0
  return row.type === 'refund' ? -row.amount : row.amount
}

/** 按流水发生日期汇总，原单的历史退款状态不参与计算。 */
export function summarize(rows: readonly Movement[]) {
  let income = 0
  let gross = 0
  let refunded = 0
  for (const row of rows) {
    if (isLoanPrincipalEntry(row)) continue
    if (row.type === 'income') income += row.amount
    else if (row.type === 'refund') refunded += row.amount
    else gross += row.amount
  }
  const expense = gross - refunded
  return { income, gross, refunded, expense, balance: income - expense }
}

/** 负值是净退回，不能拿来当进度条的分母。 */
export function rankCategoriesByExpense(rows: readonly LedgerEntry[]) {
  const values = new Map<string, number>()
  for (const row of rows) {
    if (isLoanPrincipalEntry(row)) continue
    if (row.type === 'income') continue
    values.set(row.categoryId, (values.get(row.categoryId) ?? 0) + netExpense(row))
  }
  let positive = 0
  for (const value of values.values()) positive += Math.max(value, 0)
  return [...values]
    .map(([id, value]) => ({
      id,
      value,
      percent: value > 0 ? (value / positive) * 100 : 0,
    }))
    .sort((a, b) => b.value - a.value)
}

/** 按传入范围合计，笔数只统计原支出，退款仅冲减金额。 */
export function projectExpenses(rows: readonly LedgerEntry[]) {
  const map = new Map<string, { name: string; value: number; count: number }>()
  let total = 0
  let withoutProjectCount = 0
  for (const row of rows) {
    if (isLoanPrincipalEntry(row)) continue
    if (row.type === 'income') continue
    const name = normalizeProjectName(row.project ?? '')
    if (!name) {
      if (row.type === 'expense') withoutProjectCount++
      continue
    }
    const item = map.get(name) ?? { name, value: 0, count: 0 }
    item.value += netExpense(row)
    if (row.type === 'expense') item.count++
    map.set(name, item)
    total += netExpense(row)
  }
  const ranking = [...map.values()].sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, 'zh-CN'))
  return { total, withoutProjectCount, ranking }
}

export function dailyTotals(rows: readonly LedgerEntry[], days: number, income: boolean): number[] {
  const values = Array<number>(days).fill(0)
  for (const row of rows) {
    if (isLoanPrincipalEntry(row)) continue
    const index = Number(row.date.slice(8)) - 1
    if (!Number.isInteger(index) || index < 0 || index >= days) continue
    values[index] += income ? (row.type === 'income' ? row.amount : 0) : netExpense(row)
  }
  return values
}
