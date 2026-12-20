import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { loanRepository } from '../../src/repositories/loan'
import { settingsRepository } from '../../src/repositories/settings'
import { createBackup, restoreBackup } from '../../src/services/backup'
import { readLedgerSnapshot } from '../../src/services/ledger-snapshot'
import { ledgerRepository } from '../../src/repositories/ledger'

beforeEach(async () => {
  await initializeDatabase()
  await db.loans.clear()
  await db.loanRepayments.clear()
  await db.settings.clear()
})
afterEach(async () => {
  await db.delete()
})

const loanDraft = {
  borrower: '小王',
  amount: 50000,
  date: '2024-01-01',
  dueDate: '2024-02-01',
  account: '银行卡',
  note: '装修周转',
}

describe('可选借贷管理', () => {
  it('默认关闭，开启后可新增并关闭而不删除数据', async () => {
    expect(await loanRepository.enabled()).toBe(false)
    await settingsRepository.setLoanManagementEnabled(true)
    const saved = await loanRepository.save(loanDraft)
    expect(saved.id).toBeTruthy()
    await settingsRepository.setLoanManagementEnabled(false)
    expect(await loanRepository.enabled()).toBe(false)
    expect(await db.loans.get(saved.id)).toBeDefined()
    await settingsRepository.setLoanManagementEnabled(true)
    expect((await loanRepository.list())[0]).toMatchObject({
      borrower: '小王',
      amount: 50000,
      remaining: 50000,
      status: 'pending',
      overdue: true,
    })
  })

  it('支持部分归还、结清及删除归还后重新计算余额', async () => {
    await settingsRepository.setLoanManagementEnabled(true)
    const loan = await loanRepository.save(loanDraft)
    const first = await loanRepository.saveRepayment({
      loanId: loan.id,
      amount: 20000,
      date: '2024-01-10',
      note: '第一笔',
    })
    expect((await loanRepository.get(loan.id))?.status).toBe('partial')
    expect((await loanRepository.get(loan.id))?.remaining).toBe(30000)
    await loanRepository.saveRepayment({ loanId: loan.id, amount: 30000, date: '2024-01-20', note: '结清' })
    expect((await loanRepository.get(loan.id))?.status).toBe('settled')
    await loanRepository.removeRepayment(first.id)
    expect((await loanRepository.get(loan.id))?.remaining).toBe(20000)
  })

  it('在事务内阻止超额归还、降低本金和删除有流水的借出款', async () => {
    await settingsRepository.setLoanManagementEnabled(true)
    const loan = await loanRepository.save(loanDraft)
    const repayment = await loanRepository.saveRepayment({
      loanId: loan.id,
      amount: 20000,
      date: '2024-01-10',
      note: '',
    })
    await expect(
      loanRepository.saveRepayment({ loanId: loan.id, amount: 30001, date: '2024-01-11', note: '' }),
    ).rejects.toThrow('不能超过')
    await expect(loanRepository.save({ ...loanDraft, id: loan.id, amount: 10000 }, loan)).rejects.toThrow('不能低于')
    await expect(loanRepository.remove(loan.id, loan)).rejects.toThrow('已有归还记录')
    expect(await db.loanRepayments.get(repayment.id)).toBeDefined()
  })

  it('拒绝过期草稿覆盖其他页面修改', async () => {
    await settingsRepository.setLoanManagementEnabled(true)
    const loan = await loanRepository.save(loanDraft)
    const stale = { ...loan }
    await loanRepository.save({ ...loanDraft, id: loan.id, note: '新备注' }, loan)
    await expect(loanRepository.save({ ...loanDraft, id: loan.id, note: '旧备注' }, stale)).rejects.toThrow(
      /已变更|无法可靠核对/,
    )
    expect((await db.loans.get(loan.id))?.note).toBe('新备注')
  })

  it('借贷不进入普通收入支出统计，备份 v4 往返保留六类数据', async () => {
    await settingsRepository.setLoanManagementEnabled(true)
    const loan = await loanRepository.save(loanDraft)
    await loanRepository.saveRepayment({ loanId: loan.id, amount: 20000, date: '2024-01-10', note: '' })
    await ledgerRepository.save({
      id: 'expense',
      type: 'expense',
      amount: 1000,
      categoryId: 'expense-0',
      date: '2024-01-01',
      note: '',
      createdAt: 1,
      updatedAt: 1,
    })
    const before = await ledgerRepository.totals('2024-01')
    const backup = await createBackup()
    expect(backup.schemaVersion).toBe(4)
    expect(backup.loans).toHaveLength(1)
    expect(backup.loanRepayments).toHaveLength(1)
    await db.loans.clear()
    await db.loanRepayments.clear()
    await db.settings.clear()
    const token = (await readLedgerSnapshot()).token
    await restoreBackup(backup, token)
    expect(await ledgerRepository.totals('2024-01')).toEqual(before)
    expect((await loanRepository.get(loan.id))?.remaining).toBe(30000)
  })
})
