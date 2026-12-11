import { describe, expect, it, vi } from 'vitest'
import { saveRecord } from '../../src/views/record-save'
import type { RecordSaveDraft, RecordSaveEffects } from '../../src/views/record-save'
import type { Transaction } from '../../src/domain/types'

function draft(overrides: Partial<RecordSaveDraft> = {}): RecordSaveDraft {
  return {
    editingId: '',
    type: 'expense',
    amount: 100,
    categoryId: 'expense-0',
    date: '2026-12-10',
    note: '午饭',
    createdAt: 0,
    ...overrides
  }
}

function setup(overrides: Partial<RecordSaveEffects> = {}) {
  const saving: boolean[] = []
  const errors: string[] = []
  const saved: Transaction[] = []
  let navigations = 0

  const effects: RecordSaveEffects = {
    createId: () => 'id-new',
    save: async item => { saved.push(item) },
    navigate: async () => { navigations += 1 },
    setSaving: value => { saving.push(value) },
    setError: message => { errors.push(message) },
    now: () => 1700000000000,
    ...overrides
  }

  return { effects, saving, errors, saved, navigations: () => navigations }
}

describe('saveRecord', () => {
  it('saves a new transaction, navigates back and resets loading', async () => {
    const { effects, saving, errors, saved, navigations } = setup()

    await saveRecord(draft(), effects)

    expect(saving).toEqual([true, false])
    expect(errors).toEqual([''])
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      id: 'id-new',
      type: 'expense',
      amount: 100,
      categoryId: 'expense-0',
      date: '2026-12-10',
      note: '午饭',
      createdAt: 1700000000000,
      updatedAt: 1700000000000
    })
    expect(navigations()).toBe(1)
  })

  it('resets loading and shows the error when ID generation fails', async () => {
    const createId = vi.fn(() => { throw new Error('无法生成账单 ID：当前环境缺少可靠的随机数源') })
    const { effects, saving, errors, saved, navigations } = setup({ createId })

    await saveRecord(draft(), effects)

    expect(saving).toEqual([true, false])
    expect(errors).toEqual(['', '无法生成账单 ID：当前环境缺少可靠的随机数源'])
    expect(saved).toHaveLength(0)
    expect(navigations()).toBe(0)
  })

  it('resets loading and shows the error when repository save fails', async () => {
    const save = vi.fn(async () => { throw new Error('写入失败，请稍后重试') })
    const { effects, saving, errors, saved, navigations } = setup({ save })

    await saveRecord(draft(), effects)

    expect(saving).toEqual([true, false])
    expect(errors).toEqual(['', '写入失败，请稍后重试'])
    expect(saved).toHaveLength(0)
    expect(navigations()).toBe(0)
  })

  it('resets loading when navigation fails', async () => {
    const navigate = vi.fn(async () => { throw new Error('跳转失败') })
    const { effects, saving, errors } = setup({ navigate })

    await saveRecord(draft(), effects)

    expect(saving).toEqual([true, false])
    expect(errors).toEqual(['', '跳转失败'])
  })

  it('keeps the existing id and createdAt when editing and never calls createId', async () => {
    const createId = vi.fn(() => 'should-not-be-used')
    const { effects, saved, navigations } = setup({ createId })

    await saveRecord(draft({ editingId: 'tx-existing', amount: 999, createdAt: 1000 }), effects)

    expect(createId).not.toHaveBeenCalled()
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({
      id: 'tx-existing',
      amount: 999,
      createdAt: 1000,
      updatedAt: 1700000000000
    })
    expect(navigations()).toBe(1)
  })

  it('shows a generic Chinese message when a non-Error value is thrown', async () => {
    const createId = vi.fn(() => { throw 'boom' })
    const { effects, saving, errors } = setup({ createId })

    await saveRecord(draft(), effects)

    expect(saving).toEqual([true, false])
    expect(errors).toEqual(['', '保存失败，请稍后重试'])
  })
})
