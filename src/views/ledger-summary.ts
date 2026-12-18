import { localDate } from '../domain/date'
import { formatFen } from '../domain/money'
import { summarize } from '../domain/statistics'
import type { LedgerEntry } from '../domain/types'

/**
 * 账本首页的纯展示逻辑（不碰数据库，方便单测）。
 * 口径以 design/phase-1.3/06-pages.md §2.3 为准：
 *   ① 日期标题：今天 / 昨天 / 12月13日 · 周六 / 2025年12月13日 · 周六
 *   ② 当天合计 = 支出减当天到账退款，不含收入
 */
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

/** 从本地日历字符串取星期，例如 2026-12-13 → 周日 */
export function weekdayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return WEEKDAYS[new Date(year, month - 1, day).getDay()] ?? ''
}

/** 日期分组标题；today 可注入，测试不依赖系统时钟 */
export function dayGroupLabel(date: string, today = localDate()): string {
  const weekday = weekdayLabel(date)
  if (date === today) return `今天 · ${weekday}`

  const [year, month, day] = today.split('-').map(Number)
  const yesterday = localDate(new Date(year, month - 1, day - 1))
  if (date === yesterday) return `昨天 · ${weekday}`

  const [dateYear, dateMonth, dateDay] = date.split('-').map(Number)
  const sameYear = dateYear === year
  const head = sameYear ? `${dateMonth}月${dateDay}日` : `${dateYear}年${dateMonth}月${dateDay}日`
  return `${head} · ${weekday}`
}

export function dayExpenseTotal(items: ReadonlyArray<Pick<LedgerEntry, 'type' | 'amount'>>): number {
  return summarize(items).expense
}

/** 带符号金额：支出 −¥1.00、收入 +¥1.00（分 → 格式化字符串） */
export function signedFen(fen: number, type: LedgerEntry['type']): string {
  return `${type === 'expense' ? '−' : '+'}¥${formatFen(fen)}`
}

/** 结余金额：负数前置「−」，不用红色（深绿材质上红字对比不足） */
export function signedBalanceFen(fen: number): string {
  return `${fen < 0 ? '−' : ''}¥${formatFen(Math.abs(fen))}`
}

export interface DayGroupData<T> {
  date: string
  label: string
  expense: number
  hasRefund: boolean
  items: T[]
}

/** 按日期倒序分组，并算好标题与当天支出合计 */
export function groupTransactionsByDay<T extends Pick<LedgerEntry, 'date' | 'type' | 'amount'>>(
  rows: readonly T[],
  today = localDate(),
): Array<DayGroupData<T>> {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const bucket = map.get(row.date)
    if (bucket) bucket.push(row)
    else map.set(row.date, [row])
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => ({
      date,
      label: dayGroupLabel(date, today),
      expense: dayExpenseTotal(items),
      hasRefund: items.some(item => item.type === 'refund'),
      items,
    }))
}
