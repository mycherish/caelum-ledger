import { createId } from '../domain/id'
import { inspectLedgerIntegrity } from '../domain/ledger-integrity'
import { validateRefunds } from '../domain/refund'
import type { Refund } from '../domain/types'
import { db } from './db'

export type RefundDraft = Omit<Refund, 'createdAt' | 'updatedAt' | 'id'> & { id?: string }

function forTransaction(transactionId: string) {
  return db.refunds.where('transactionId').equals(transactionId).toArray()
}

export const refundRepository = {
  forTransaction,
  count: () => db.refunds.count(),
  save(draft: RefundDraft) {
    return db.transaction('rw', db.transactions, db.refunds, db.categories, async () => {
      const existing = draft.id ? await db.refunds.get(draft.id) : undefined
      if (draft.id && !existing) throw new Error('退款记录已被删除')
      if (existing && existing.transactionId !== draft.transactionId) throw new Error('不能更换退款的原账单')
      const original = await db.transactions.get(draft.transactionId)
      // 只核对本笔原支出和当前分类。停用分类仍可关联历史账单，其他异常不影响无关账单。
      if (!existing && original?.type === 'expense') {
        const category =
          typeof original.categoryId === 'string' ? await db.categories.get(original.categoryId) : undefined
        const { issues } = inspectLedgerIntegrity({
          transactions: [original],
          categories: category ? [category] : [],
          refunds: [],
        })
        if (issues.length) throw new Error(`退款原账单异常：${issues[0].message}`)
      }
      const others = (await forTransaction(draft.transactionId)).filter((item) => item.id !== draft.id)
      const now = Date.now()
      const item: Refund = {
        id: existing?.id ?? createId(),
        transactionId: draft.transactionId,
        amount: draft.amount,
        date: draft.date,
        time: draft.time || undefined,
        note: draft.note.trim(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      validateRefunds(original, [...others, item])
      // 表单只提交退款业务字段，扩展数据沿用本次事务读取的原记录。
      return existing ? db.refunds.put(Object.assign(existing, item)) : db.refunds.add(item)
    })
  },
  remove: (id: string) => db.refunds.delete(id),
}
