import { createId } from '../domain/id'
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
    return db.transaction('rw', db.transactions, db.refunds, async () => {
      const existing = draft.id ? await db.refunds.get(draft.id) : undefined
      if (draft.id && !existing) throw new Error('退款记录已被删除')
      if (existing && existing.transactionId !== draft.transactionId) throw new Error('不能更换退款的原账单')
      const original = await db.transactions.get(draft.transactionId)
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
      return existing ? db.refunds.put(item) : db.refunds.add(item)
    })
  },
  remove: (id: string) => db.refunds.delete(id),
}
