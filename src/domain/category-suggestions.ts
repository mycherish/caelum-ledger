/**
 * 记账分类的使用频率排序（纯领域计算）。
 *
 * 只看调用方传入的交易；不访问 IndexedDB / CSV 预览，也不修改分类本身。
 * 比较顺序：最近 90 天使用次数 → 最近使用时间 → 历史累计次数 → 默认顺序。
 * 90 天窗口以本地日历日为准：today 与之前的 89 天（含端点）。
 */
import type { Category, Transaction, TransactionType } from './types'

export const CATEGORY_RECENT_DAYS = 90

function dateKeyAfterDays(today: string, days: number): string {
  const [year, month, day] = today.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setDate(date.getDate() + days)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** 返回最近 90 天窗口的第一天（含）。 */
export function categoryUsageWindowStart(today: string): string {
  return dateKeyAfterDays(today, -(CATEGORY_RECENT_DAYS - 1))
}

interface CategoryUsage {
  recentCount: number
  latestUsed: string
  historyCount: number
}

function emptyUsage(): CategoryUsage {
  return { recentCount: 0, latestUsed: '', historyCount: 0 }
}

export function rankCategories(
  transactions: Transaction[],
  categories: Category[],
  type: TransactionType,
  today: string,
): Category[] {
  const candidates = categories
    .map((category, index) => ({ category, index }))
    .filter(({ category }) => category.type === type && category.isActive)
    .sort((a, b) => a.category.sortOrder - b.category.sortOrder || a.index - b.index)

  const usage = new Map<string, CategoryUsage>()
  const windowStart = categoryUsageWindowStart(today)
  for (const row of transactions) {
    if (row.type !== type || row.date > today) continue
    const current = usage.get(row.categoryId) ?? emptyUsage()
    current.historyCount += 1
    if (row.date >= windowStart) {
      current.recentCount += 1
      const latest = `${row.date}T${row.time ?? '00:00'}`
      if (latest > current.latestUsed) current.latestUsed = latest
    }
    usage.set(row.categoryId, current)
  }

  const order = new Map(candidates.map(({ category }, index) => [category.id, index]))
  return candidates
    .map(({ category }) => category)
    .sort((a, b) => {
      const ua = usage.get(a.id) ?? emptyUsage()
      const ub = usage.get(b.id) ?? emptyUsage()
      return (
        ub.recentCount - ua.recentCount ||
        ub.latestUsed.localeCompare(ua.latestUsed) ||
        ub.historyCount - ua.historyCount ||
        (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
      )
    })
}

export function buildCategoryRankings(
  transactions: Transaction[],
  categories: Category[],
  today: string,
): Record<TransactionType, Category[]> {
  return {
    expense: rankCategories(transactions, categories, 'expense', today),
    income: rankCategories(transactions, categories, 'income', today),
  }
}
