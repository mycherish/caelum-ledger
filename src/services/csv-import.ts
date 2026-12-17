import { db } from '../repositories/db'
import { createId } from '../domain/id'
import { buildCsvImportPreview, type CsvImportPreview, type CsvImportRequest } from '../domain/csv-import'
import type { Transaction } from '../domain/types'

/**
 * CSV 追加导入：只 bulkAdd 新账单，绝不 update/delete 已有交易。
 * 整个预览复算与写入同处一个 Dexie rw 事务；任何一步失败都会回滚整笔导入。
 */
export async function commitCsvImport(request: CsvImportRequest): Promise<CsvImportPreview> {
  return db.transaction('rw', db.transactions, db.categories, async () => {
    const [existingTransactions, categories] = await Promise.all([db.transactions.toArray(), db.categories.toArray()])
    const plan = buildCsvImportPreview({ ...request, existingTransactions, categories })
    if (plan.errorCount > 0) throw new Error(`还有 ${plan.errorCount} 行未通过校验，请先修正映射；本次没有写入任何账单`)
    if (plan.importCount === 0) return plan
    const now = Date.now()
    const additions: Transaction[] = plan.rows
      .filter(row => row.willImport && row.transaction)
      .map(row => ({
        ...row.transaction!,
        id: createId(),
        createdAt: now,
        updatedAt: now,
      }))
    await db.transactions.bulkAdd(additions)
    return plan
  })
}
