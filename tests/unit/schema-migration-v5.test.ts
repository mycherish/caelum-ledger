import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES, V3_DEFAULT_CATEGORIES } from '../../src/domain/categories'
import { isDefaultCategory, planV5Categories } from '../../src/domain/category'
import { rankCategoriesByExpense, summarize } from '../../src/domain/statistics'
import type { Category, Transaction } from '../../src/domain/types'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { createBackup, createLedgerCsv, restoreBackup } from '../../src/services/backup'

const expense: Category = {
  id: 'expense-12',
  name: '人情往来',
  type: 'expense',
  icon: 'hand-heart',
  sortOrder: 12,
  isActive: true,
}
const income: Category = { id: 'income-5', name: '礼金', type: 'income', icon: 'gift', sortOrder: 5, isActive: true }
const old = V3_DEFAULT_CATEGORIES.map((row) =>
  row.id === 'expense-6' ? { ...row, name: '居家杂货', icon: '旧图', isActive: false, sortOrder: 77 } : row,
)
const tx: Transaction = {
  id: 't',
  categoryId: 'expense-6',
  type: 'expense',
  amount: 100000,
  date: '2024-01-31',
  time: '17:04',
  note: '旧账',
  project: '家庭',
  createdAt: 1,
  updatedAt: 2,
  importKey: 'csv:one',
}
const refund = {
  id: 'r',
  transactionId: tx.id,
  amount: 20000,
  date: '2024-02-01',
  note: '差价',
  createdAt: 3,
  updatedAt: 4,
}
const setting = { key: 'theme', value: { nested: [true, null] }, updatedAt: 1 }
const video = { id: 'v', size: 3, bytes: new Uint8Array([3, 1, 2]) }
const legacy = new Dexie(db.name)
legacy.version(4).stores({
  transactions: 'id, type, categoryId, date, [date+type], project, importKey',
  categories: 'id, type, sortOrder, isActive',
  settings: 'key',
  birthdayVideos: 'id',
  refunds: 'id, transactionId, date',
})

async function seed(rows: Category[]) {
  await legacy.open()
  await legacy.table('categories').bulkAdd(rows)
  await legacy.table('transactions').add(tx)
  await legacy.table('refunds').add(refund)
  await legacy.table('settings').add(setting)
  await legacy.table('birthdayVideos').add(video)
  legacy.close()
}

afterEach(async () => {
  legacy.close()
  await db.delete()
})

it('新装和并发初始化保留原 17 项的名称、ID、图标与顺序，仅追加两项', async () => {
  const baseline = [
    ['expense', '餐饮 交通 购物 居住 娱乐 医疗 日用百货 其他 数码产品 通讯 工作 孩子', '餐行购住娱医用其数讯工孩'],
    ['income', '工资 奖金 兼职 理财 其他', '薪奖兼理其'],
  ].flatMap(([type, names, icons]) =>
    names.split(' ').map((name, sortOrder) => ({
      id: type + '-' + sortOrder,
      name,
      type,
      icon: icons[sortOrder],
      sortOrder,
      isActive: true,
    })),
  )
  expect(DEFAULT_CATEGORIES).toEqual([...baseline, expense, income])
  await Promise.all([initializeDatabase(), initializeDatabase()])
  expect(await db.categories.count()).toBe(19)
  expect(await db.categories.bulkGet(DEFAULT_CATEGORIES.map((c) => c.id))).toEqual(DEFAULT_CATEGORIES)
})

it('v4 升 v5 保留五表原值，重开和再次规划均无重复写入', async () => {
  await seed(old)
  await initializeDatabase()
  db.close()
  await initializeDatabase()
  expect(db.verno).toBe(5)
  const rows = await db.categories.toArray()
  expect(rows).toHaveLength(19)
  expect(rows).toEqual(expect.arrayContaining([...old, expense, income]))
  expect(planV5Categories(rows)).toEqual({ missing: [], conflicts: [] })
  expect(await db.transactions.toArray()).toEqual([tx])
  expect(await db.refunds.toArray()).toEqual([refund])
  expect(await db.settings.toArray()).toEqual([setting])
  expect(await db.birthdayVideos.toArray()).toEqual([video])
})

it('升级时保留同类型同名停用项，异类型同名不阻止补齐', async () => {
  const custom = { ...expense, id: 'custom', name: ' 人情\u200b往来　', isActive: false, icon: '旧' }
  const other = { ...expense, id: 'other', name: '礼金' }
  await seed([...old, custom, other])
  await initializeDatabase()
  expect(await db.categories.bulkGet(['custom', 'other', expense.id, income.id])).toEqual([
    custom,
    other,
    undefined,
    income,
  ])
  expect(await db.categories.count()).toBe(20)
})

it('v5 第二项写入异常时回滚升级并能以 v4 重新打开、重试', async () => {
  await seed(old)
  const fail = (id: string) => {
    if (id === income.id) throw new Error('模拟分类插入中断')
  }
  db.categories.hook('creating', fail)
  try {
    await expect(db.open()).rejects.toThrow('模拟分类插入中断')
  } finally {
    db.categories.hook('creating').unsubscribe(fail)
    db.close()
  }
  await legacy.open()
  expect(legacy.backendDB().version).toBe(40)
  expect(await legacy.table('categories').count()).toBe(17)
  expect(await legacy.table('categories').bulkGet(old.map((c) => c.id))).toEqual(old)
  expect(await legacy.table('transactions').get(tx.id)).toEqual(tx)
  expect(await legacy.table('refunds').get(refund.id)).toEqual(refund)
  legacy.close()
  await initializeDatabase()
  expect(await db.categories.count()).toBe(19)
})

it.each([1, 2, 3])('JSON v%i 补齐、重开、再导出为 v3 并恢复保持一致', async (schemaVersion) => {
  await initializeDatabase()
  const file = {
    ...(await createBackup()),
    schemaVersion,
    categories: old,
    transactions: [tx],
    settings: [setting],
    refunds: schemaVersion === 3 ? [refund] : undefined,
  }
  await restoreBackup(JSON.parse(JSON.stringify(file)))
  db.close()
  await initializeDatabase()
  const exported = await createBackup()
  expect(exported).toMatchObject({
    schemaVersion: 3,
    transactions: [tx],
    settings: [setting],
    refunds: file.refunds ?? [],
  })
  expect(exported.categories).toHaveLength(19)
  expect(exported.categories).toEqual(expect.arrayContaining([...old, expense, income]))
  await restoreBackup(JSON.parse(JSON.stringify(exported)))
  expect(await createBackup()).toEqual({ ...exported, exportedAt: expect.any(String) })
})

it('恢复时 ID 被占用及自定义同名都不覆盖，坏引用在补齐前拒绝', async () => {
  await initializeDatabase()
  const occupied = { ...expense, name: '旧用途', isActive: false }
  const custom = { ...income, id: 'custom', icon: '旧' }
  const file = { ...(await createBackup()), categories: [occupied, custom] }
  expect(planV5Categories(file.categories)).toEqual({ missing: [], conflicts: [expense] })
  expect(isDefaultCategory(occupied)).toBe(false)
  await restoreBackup(file)
  await expect(
    restoreBackup({ ...file, categories: old, transactions: [{ ...tx, categoryId: expense.id }] }),
  ).rejects.toThrow('不存在的分类')
  expect(await db.categories.toArray()).toEqual([custom, occupied])
})

it('人情支出与礼金收入分别统计，跨月退款只冲支出，CSV 保留方向、时间和项目', async () => {
  await initializeDatabase()
  await ledgerRepository.save({ ...tx, categoryId: expense.id, note: '婚礼' })
  await ledgerRepository.save({
    ...tx,
    id: 'in',
    type: 'income',
    categoryId: income.id,
    amount: 60000,
    time: undefined,
    importKey: undefined,
  })
  await refundRepository.save({ transactionId: tx.id, date: refund.date, amount: refund.amount, note: refund.note })
  expect(await ledgerRepository.totals('2024-01')).toEqual({ income: 60000, expense: 100000 })
  expect(await ledgerRepository.totals('2024-02')).toEqual({ income: 0, expense: -20000 })
  const entries = await ledgerRepository.entries()
  expect(summarize(entries)).toMatchObject({ income: 60000, expense: 80000, balance: -20000 })
  expect(rankCategoriesByExpense(entries)).toEqual([{ id: expense.id, value: 80000, percent: 100 }])
  const csv = await createLedgerCsv()
  expect(csv).toContain('"2024-01-31","17:04","支出","1000.00","人情往来","家庭","婚礼"')
  expect(csv).toContain('"2024-01-31","","收入","600.00","礼金","家庭"')
  expect(csv).toContain('"2024-02-01","","退款","200.00","人情往来","家庭"')
})

it.each([1, 2, 3])('v%i 跨级升级时旧迁移不会提前插入同名分类', async (version) => {
  const source = new Dexie(db.name)
  source.version(version).stores({
    transactions: 'id, type, categoryId, date, [date+type]' + (version >= 3 ? ', project, importKey' : ''),
    categories: 'id, type, sortOrder, isActive',
    settings: 'key',
    ...(version >= 2 ? { birthdayVideos: 'id' } : {}),
  })
  const custom = { ...income, id: 'old-income', icon: '旧礼', sortOrder: 80 }
  await source.open()
  try {
    await source.table('categories').bulkAdd([...old, custom])
    await source.table('transactions').add(tx)
  } finally {
    source.close()
  }
  await initializeDatabase()
  expect(await db.categories.count()).toBe(19)
  expect(await db.categories.bulkGet([expense.id, income.id, custom.id])).toEqual([expense, undefined, custom])
  expect(await db.categories.get('expense-6')).toEqual(old[6])
  expect(await db.transactions.get(tx.id)).toEqual(tx)
})
