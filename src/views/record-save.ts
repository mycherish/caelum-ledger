import type { Transaction, TransactionType } from '../domain/types'

export interface RecordSaveDraft {
  editingId: string
  type: TransactionType
  amount: number
  categoryId: string
  date: string
  note: string
  createdAt: number
}

export interface RecordSaveEffects {
  createId: () => string
  save: (item: Transaction) => Promise<unknown>
  navigate: () => Promise<unknown>
  setSaving: (saving: boolean) => void
  setError: (message: string) => void
  now?: () => number
}

function buildTransaction(draft: RecordSaveDraft, id: string, now: number): Transaction {
  return {
    id,
    type: draft.type,
    amount: draft.amount,
    categoryId: draft.categoryId,
    date: draft.date,
    note: draft.note,
    createdAt: draft.createdAt || now,
    updatedAt: now
  }
}

export async function saveRecord(draft: RecordSaveDraft, effects: RecordSaveEffects): Promise<void> {
  effects.setSaving(true)
  effects.setError('')
  try {
    const now = (effects.now ?? Date.now)()
    const id = draft.editingId || effects.createId()
    const item = buildTransaction(draft, id, now)
    await effects.save(item)
    await effects.navigate()
  } catch (error) {
    effects.setError(error instanceof Error ? error.message : '保存失败，请稍后重试')
  } finally {
    effects.setSaving(false)
  }
}
