// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import {
  closeLedgerSync,
  registerDraftGuard,
  requestApplicationUpdate,
  subscribeLedgerSync,
} from '../../src/services/ledger-sync'
import type { Transaction } from '../../src/domain/types'

const transaction: Transaction = {
  id: 'phase-22b-tx',
  type: 'expense',
  amount: 1000,
  categoryId: 'expense-0',
  date: '2026-12-10',
  note: '原始记录',
  createdAt: 1,
  updatedAt: 1,
}

beforeEach(async () => {
  await db.open()
  await db.transactions.clear()
  await db.refunds.clear()
  await db.categories.clear()
  await db.settings.clear()
  await initializeDatabase()
})

afterEach(() => {
  closeLedgerSync()
  db.close()
})

describe('Phase 2.2-B 过期编辑保护', () => {
  it('交易编辑使用原始快照，拒绝覆盖其他标签页的修改', async () => {
    await ledgerRepository.save(transaction)
    const original = await ledgerRepository.get(transaction.id)
    await ledgerRepository.save({
      ...transaction,
      note: '另一页的新内容',
      updatedAt: 2,
    })

    await expect(ledgerRepository.save({ ...transaction, note: '旧页面草稿', updatedAt: 3 }, original)).rejects.toThrow(
      '变更',
    )
    expect((await ledgerRepository.get(transaction.id))?.note).toBe('另一页的新内容')
  })

  it('退款编辑和删除都拒绝使用过期快照', async () => {
    await ledgerRepository.save(transaction)
    const id = await refundRepository.save({
      transactionId: transaction.id,
      amount: 200,
      date: transaction.date,
      note: '原退款',
    })
    const original = await refundRepository.forTransaction(transaction.id)
    await refundRepository.save({
      id,
      transactionId: transaction.id,
      amount: 300,
      date: transaction.date,
      note: '另一页修改',
    })

    await expect(
      refundRepository.save(
        {
          id,
          transactionId: transaction.id,
          amount: 400,
          date: transaction.date,
          note: '旧草稿',
        },
        original[0],
      ),
    ).rejects.toThrow('变更')
    await expect(refundRepository.remove(id, original[0])).rejects.toThrow('变更')
    expect((await refundRepository.forTransaction(transaction.id))[0]?.amount).toBe(300)
  })

  it('脏草稿阻止应用更新请求，并可在恢复事件中收到跨标签通知', async () => {
    let external: string | undefined
    const stop = subscribeLedgerSync((event) => {
      external = event.kind
    })
    const unregister = registerDraftGuard({
      isDirty: () => true,
      onExternalChange: (event) => {
        external = event.kind
      },
    })

    expect(await requestApplicationUpdate(1)).toBe(false)
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'caelum-ledger-sync-event-v1',
        newValue: JSON.stringify({
          kind: 'restore',
          id: 'remote-restore',
          source: 'remote-tab',
        }),
      }),
    )
    expect(external).toBe('restore')
    unregister()
    stop()
  })

  it('无法可靠比较的历史扩展值按冲突处理，不覆盖当前记录', async () => {
    await db.transactions.put({ ...transaction, legacy: /old/ } as Transaction & { legacy: RegExp })
    const original = await db.transactions.get(transaction.id)
    await expect(ledgerRepository.save({ ...transaction, note: '旧草稿' }, original)).rejects.toThrow('核对')
    expect(((await db.transactions.get(transaction.id)) as Transaction & { legacy: RegExp }).legacy.source).toBe('old')
  })

  it('同一恢复事件通过多个通知通道到达时只处理一次', () => {
    const received: string[] = []
    const stop = subscribeLedgerSync((event) => received.push(event.id))
    const event = { kind: 'restore', id: 'same-event', source: 'remote-tab' }
    for (let i = 0; i < 2; i += 1) {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'caelum-ledger-sync-event-v1',
          newValue: JSON.stringify(event),
        }),
      )
    }
    expect(received).toEqual(['same-event'])
    stop()
  })
})
