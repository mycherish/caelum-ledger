import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { refundRepository } from '../../src/repositories/refund'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { categoryIntegrity, db, initializeDatabase } from '../../src/repositories/db'
import { createBackup, createDiagnosticBackup, validateBackup } from '../../src/services/backup'
import type { Refund, Transaction } from '../../src/domain/types'
const t: Transaction = {
  id: 't1',
  amount: 10000,
  type: 'expense',
  categoryId: 'expense-0',
  date: '2024-01-31',
  note: '历史支出',
  createdAt: 1,
  updatedAt: 2,
}
const r: Refund = {
  id: 'r1',
  transactionId: 't1',
  amount: 3000,
  date: '2024-02-01',
  note: '部分退款',
  createdAt: 3,
  updatedAt: 4,
}
beforeEach(async () => {
  await initializeDatabase()
})
afterEach(async () => {
  await db.delete()
})

it('两笔原单分别报告累计超额，第二笔退款日期和时间错误同时定位，正常退款不背负单笔错误', async () => {
  await db.transactions.bulkPut([t, { ...t, id: 't2', categoryId: 'expense-1' }])
  await db.refunds.bulkPut([
    r,
    { ...r, id: 'r2', amount: 7001, date: '2024-01-15', time: '25:00' },
    { ...r, id: 'r3', transactionId: 't2', amount: 10001 },
  ])
  const report = await categoryIntegrity()
  const file = await createDiagnosticBackup()
  expect(file.integrityIssues).toEqual(report.issues)
  expect(report.issues).toHaveLength(4)
  const warnings = report.warnings.filter((message) => message.includes('累计退款不能超过'))
  expect(warnings).toHaveLength(2)
  expect(warnings[0]).toContain('t1')
  expect(warnings[1]).toContain('t2')
  const over = report.issues.filter((issue) => issue.code === 'refund-overflow')
  expect(over).toMatchObject([
    { transactionId: 't1', categoryId: 'expense-0', refundIds: ['r1', 'r2'] },
    { transactionId: 't2', categoryId: 'expense-1', refundIds: ['r3'] },
  ])
  expect(over.every((issue) => !issue.refundId)).toBe(true)
  expect(report.issues.filter((issue) => issue.code === 'invalid-refund')).toMatchObject([
    { refundId: 'r2', transactionId: 't1', categoryId: 'expense-0', field: 'date' },
    { refundId: 'r2', transactionId: 't1', categoryId: 'expense-0', field: 'time' },
  ])
  await expect(createBackup()).rejects.toMatchObject({ issues: report.issues })
})

it('相同文案的孤立退款各保留一项，单个缺失分类不重复计数', async () => {
  await db.transactions.add({ ...t, categoryId: 'lost' })
  await db.refunds.bulkAdd([r, { ...r, id: 'a', transactionId: 'absent' }, { ...r, id: 'b', transactionId: 'absent' }])
  const file = await createDiagnosticBackup()
  expect(file.integrityIssues).toHaveLength(3)
  expect(file.integrityIssues.filter((i) => i.code === 'orphan-refund').map((i) => i.refundId)).toEqual(['a', 'b'])
  expect(file.integrityIssues.filter((i) => i.code === 'missing-category')).toMatchObject([
    { categoryId: 'lost', transactionId: 't1' },
  ])
})

it('退款无原单、关联收入及金额非法互不掩盖，精确结清不误报', async () => {
  await db.transactions.bulkAdd([t, { ...t, id: 't2', type: 'income', categoryId: 'income-0' }])
  await db.refunds.bulkAdd([
    r,
    { ...r, id: 'r2', amount: 7000 },
    { ...r, id: 'bad', amount: -1, transactionId: 'gone' },
    { ...r, id: 'income', transactionId: 't2' },
  ])
  const { issues } = await categoryIntegrity()
  expect(issues).toHaveLength(3)
  expect(issues).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ code: 'orphan-refund', refundId: 'bad', transactionId: 'gone' }),
      expect.objectContaining({ code: 'invalid-refund', refundId: 'bad', field: 'amount' }),
      expect.objectContaining({
        code: 'refund-income-parent',
        refundId: 'income',
        categoryId: 'income-0',
        transactionId: 't2',
      }),
    ]),
  )
})

it('累计校验使用剩余金额，最大安全整数恰好结清，超出一分拒绝', async () => {
  await db.transactions.add({ ...t, amount: Number.MAX_SAFE_INTEGER })
  await db.refunds.bulkAdd([
    { ...r, amount: Number.MAX_SAFE_INTEGER - 1 },
    { ...r, id: 'r2', amount: 1 },
  ])
  const file = await createBackup()
  expect(validateBackup(file).refunds).toHaveLength(2)
  await db.refunds.add({ ...r, id: 'r3', amount: 1 })
  expect((await categoryIntegrity()).issues).toMatchObject([{ code: 'refund-overflow', refundIds: ['r1', 'r2', 'r3'] }])
})

it.each([
  ['amount', -1],
  ['amount', 0],
  ['amount', 6000.2],
  ['amount', Number.MAX_SAFE_INTEGER + 1],
  ['time', '26:00'],
  ['time', 900],
  ['date', '2024-01-00'],
  ['date', '2024-02-30'],
  ['date', null],
  ['project', '   '],
  ['importKey', ''],
  ['createdAt', -1],
  ['updatedAt', '0'],
  ['note', false],
] as const)('运行期、导出、诊断和恢复预检共享原交易 %s=%s 规则', async (field, bad) => {
  const file = await createBackup()
  const row = { ...t, [field]: bad }
  await db.transactions.put(row)
  await db.refunds.put(r)
  const { issues } = await categoryIntegrity()
  expect(issues).toHaveLength(1)
  expect(issues[0]).toMatchObject({ code: 'invalid-record', field, transactionId: 't1', categoryId: 'expense-0' })
  expect((await createDiagnosticBackup()).integrityIssues).toEqual(issues)
  await expect(createBackup()).rejects.toMatchObject({ issues })
  expect(() => validateBackup({ ...file, transactions: [row], refunds: [r] })).toThrow(issues[0].message)
  expect(await db.transactions.get('t1')).toEqual(row)
})

it('不带退款的非法原单逐字段报告，损坏的方向不被误判为收入', async () => {
  await db.transactions.bulkAdd([
    { ...t, amount: -1, date: '2024-02-30', time: '26:00' },
    { ...t, id: 'broken', type: 'transfer' as Transaction['type'] },
  ])
  await db.refunds.put({ ...r, transactionId: 'broken' })
  const { issues } = await categoryIntegrity()
  expect(
    issues
      .filter((i) => i.transactionId === 't1')
      .map((i) => i.field)
      .sort(),
  ).toEqual(['amount', 'date', 'time'])
  expect(issues.some((i) => i.code === 'refund-invalid-parent')).toBe(true)
  expect(issues.some((i) => i.code === 'refund-income-parent')).toBe(false)
  expect((await createDiagnosticBackup()).integrityIssues).toEqual(issues)
})

it('同一账本同时报告分类、原单、退款及设置字段，非法分类名不触发自动分类', async () => {
  await db.categories.update('expense-0', { name: 5 as unknown as string })
  await db.transactions.put({ ...t, amount: 0 })
  await db.refunds.put({ ...r, note: null as unknown as string })
  await db.settings.put({ key: 'k', value: true, updatedAt: -1 })
  const { issues, safe } = await categoryIntegrity()
  expect(safe).toEqual([])
  expect(issues.map((i) => i.field).sort()).toEqual(['amount', 'name', 'note', 'updatedAt'])
  expect((await createDiagnosticBackup()).integrityIssues).toEqual(issues)
  await expect(createBackup()).rejects.toMatchObject({ issues })
})

it('运行期空分类表中的历史悬空引用不可被默认分类接管', async () => {
  await db.categories.clear()
  await db.transactions.put(t)
  await db.refunds.put(r)
  await initializeDatabase()
  expect(await db.categories.get(t.categoryId)).toBeUndefined()
  expect((await categoryIntegrity()).issues).toMatchObject([
    { code: 'missing-category', transactionId: t.id, categoryId: t.categoryId },
  ])
  expect(await db.refunds.get(r.id)).toEqual(r)
})

it.each([1, 2, 3, 4])('历史 v%i 空分类库升级不重新归类原有孤立交易', async (version) => {
  await db.delete()
  const legacy = new Dexie(db.name)
  legacy.version(version).stores({
    transactions: 'id, type, categoryId, date, [date+type]' + (version >= 3 ? ', project, importKey' : ''),
    categories: 'id, type, sortOrder, isActive',
    settings: 'key',
    ...(version >= 2 ? { birthdayVideos: 'id' } : {}),
    ...(version >= 4 ? { refunds: 'id, transactionId, date' } : {}),
  })
  await legacy.open()
  try {
    await legacy.table('transactions').add(t)
    if (version >= 4) await legacy.table('refunds').add(r)
  } finally {
    legacy.close()
  }
  await initializeDatabase()
  expect(db.verno).toBe(5)
  expect(await db.categories.get(t.categoryId)).toBeUndefined()
  expect(await db.transactions.get(t.id)).toEqual(t)
  if (version >= 4) expect(await db.refunds.get(r.id)).toEqual(r)
  expect((await categoryIntegrity()).issues).toMatchObject([
    { code: 'missing-category', transactionId: t.id, categoryId: t.categoryId },
  ])
})

it.each([{ amount: -1 }, { amount: 1.1 }, { date: '2024-02-30' }])(
  '损坏原单 %j 禁止继续写入退款，保留现有原单',
  async (bad) => {
    const original = { ...t, ...bad }
    await db.transactions.add(original)
    await expect(
      refundRepository.save({ transactionId: t.id, amount: 1, date: '2024-03-01', note: '' }),
    ).rejects.toThrow(/退款原账单/)
    expect(await db.refunds.count()).toBe(0)
    expect(await db.transactions.get(t.id)).toEqual(original)
  },
)
