import { projectMatchKey } from '../domain/project'
import type { LedgerEntry } from '../domain/types'

/**
 * 账本「搜索 + 分类筛选」的纯过滤函数。
 *
 * 搜索只匹配项目（project）与备注（note）：查询首尾空白忽略、大小写不敏感、允许部分关键词。
 * 分类筛选按 categoryId 精确匹配；两者同时存在时取交集（AND），并保持原始列表顺序。
 */
export function filterLedgerTransactions<T extends LedgerEntry>(
  rows: readonly T[],
  query: string,
  categoryId: string,
): T[] {
  const keyword = query.trim().toLocaleLowerCase()
  const projectKeyword = projectMatchKey(query)
  return rows.filter((row) => {
    if (categoryId && row.categoryId !== categoryId) return false
    if (!keyword) return true
    return (
      projectMatchKey(row.project ?? '').includes(projectKeyword) ||
      row.note.toLocaleLowerCase().includes(keyword) ||
      (row.type === 'refund' && row.originalNote.toLocaleLowerCase().includes(keyword))
    )
  })
}
