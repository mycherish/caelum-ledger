import type { Transaction } from '../domain/types'

/**
 * 账本「搜索 + 分类筛选」的纯过滤函数。
 *
 * 搜索只匹配项目（project）与备注（note）：查询首尾空白忽略、大小写不敏感、允许部分关键词。
 * 分类筛选按 categoryId 精确匹配；两者同时存在时取交集（AND），并保持原始列表顺序。
 */
export function filterLedgerTransactions(
  rows: readonly Transaction[],
  query: string,
  categoryId: string,
): Transaction[] {
  const keyword = query.trim().toLocaleLowerCase()
  return rows.filter((row) => {
    if (categoryId && row.categoryId !== categoryId) return false
    if (!keyword) return true
    return (row.project ?? '').toLocaleLowerCase().includes(keyword) ||
      row.note.toLocaleLowerCase().includes(keyword)
  })
}
