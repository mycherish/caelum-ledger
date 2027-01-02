import type { Transaction, TransactionType } from '../domain/types'

export interface RecordSaveDraft {
  editingId: string
  type: TransactionType
  amount: number
  categoryId: string
  date: string
  time?: string
  project?: string
  note: string
  createdAt: number
  importKey?: string
  /** 原始数据库快照。编辑时必须提供，新增时留空。 */
  original?: Transaction
}

export interface RecordSaveEffects {
  createId: () => string
  save: (item: Transaction, expected?: Transaction) => Promise<unknown>
  navigate: (item: Transaction) => Promise<unknown> | unknown
  setSaving: (saving: boolean) => void
  setError: (message: string) => void
  now?: () => number
}

export interface RecordDeleteEffects {
  remove: (id: string, expected?: unknown) => Promise<unknown>
  navigate: () => Promise<unknown> | unknown
  setDeleting: (deleting: boolean) => void
  setError: (message: string) => void
}

function buildTransaction(draft: RecordSaveDraft, id: string, now: number): Transaction {
  return {
    id,
    type: draft.type,
    amount: draft.amount,
    categoryId: draft.categoryId,
    date: draft.date,
    time: draft.time || undefined,
    project: draft.project?.trim() || undefined,
    note: draft.note,
    createdAt: draft.createdAt || now,
    updatedAt: now,
    importKey: draft.importKey || undefined
  }
}

export async function saveRecord(draft: RecordSaveDraft, effects: RecordSaveEffects): Promise<void> {
  effects.setSaving(true)
  effects.setError('')
  try {
    const now = (effects.now ?? Date.now)()
    const id = draft.editingId || effects.createId()
    const item = buildTransaction(draft, id, now)
    if (draft.original) await effects.save(item, draft.original)
    else await effects.save(item)
    await effects.navigate(item)
  } catch (error) {
    effects.setError(error instanceof Error ? error.message : '保存失败，请稍后重试')
  } finally {
    effects.setSaving(false)
  }
}

/** 删除流程：确认后调用仓储 remove，成功才 navigate；失败保留 Sheet 并给出错误。返回是否成功。 */
export async function deleteRecord(id: string, effects: RecordDeleteEffects, expected?: unknown): Promise<boolean> {
  if (!id) return false
  effects.setDeleting(true)
  effects.setError('')
  try {
    if (expected === undefined) await effects.remove(id)
    else await effects.remove(id, expected)
    await effects.navigate()
    return true
  } catch (error) {
    effects.setError(error instanceof Error ? error.message : '删除失败，请稍后重试')
    return false
  } finally {
    effects.setDeleting(false)
  }
}
