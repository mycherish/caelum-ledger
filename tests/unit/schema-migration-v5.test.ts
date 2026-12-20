import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES, V3_DEFAULT_CATEGORIES } from '../../src/domain/categories'
import { isDefaultCategory, planV5Categories } from '../../src/domain/category'
import { rankCategoriesByExpense, summarize } from '../../src/domain/statistics'
import type { Category, Transaction } from '../../src/domain/types'
import { categoryIntegrity, db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { refundRepository } from '../../src/repositories/refund'
import { createBackup, createLedgerCsv } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'

const expense: Category = {
  id: 'expense-12',
  name: '人情往来',
  type: 'expense',
  icon: 'hand-heart',
  sortOrder: 12,
  isActive: true,
}
const income: Category = { id: 'income-5', name: '礼金', type: 'income', icon: 'gift', sortOrder: 5, isActive: true }
const addedExpense = { ...expense, defaultOrigin: 'v5' }
const addedIncome = { ...income, defaultOrigin: 'v5' }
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

async function seed(rows: Category[], original = tx) {
  await legacy.open()
  await legacy.table('categories').bulkAdd(rows)
  await legacy.table('transactions').add(original)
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
  expect(await db.categories.bulkGet(DEFAULT_CATEGORIES.map((c) => c.id))).toEqual([
    ...baseline,
    addedExpense,
    addedIncome,
  ])
})

it('v4 升 v5 保留五表原值，重开和再次规划均无重复写入', async () => {
  await seed(old)
  await initializeDatabase()
  db.close()
  await initializeDatabase()
  expect(db.verno).toBe(6)
  const rows = await db.categories.toArray()
  expect(rows).toHaveLength(19)
  expect(rows).toEqual(expect.arrayContaining([...old, addedExpense, addedIncome]))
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
    addedIncome,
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
  await restoreWithPreview(JSON.parse(JSON.stringify(file)))
  db.close()
  await initializeDatabase()
  const exported = await createBackup()
  expect(exported).toMatchObject({
    schemaVersion: 4,
    transactions: [tx],
    settings: [setting],
    refunds: file.refunds ?? [],
  })
  expect(exported.categories).toHaveLength(19)
  expect(exported.categories).toEqual(expect.arrayContaining([...old, addedExpense, addedIncome]))
  await restoreWithPreview(JSON.parse(JSON.stringify(exported)))
  expect(await createBackup()).toEqual({ ...exported, exportedAt: expect.any(String) })
})

it('恢复时 ID 被占用及自定义同名都不覆盖，坏引用在补齐前拒绝', async () => {
  await initializeDatabase()
  const occupied = { ...expense, name: '旧用途', isActive: false }
  const custom = { ...income, id: 'custom', icon: '旧' }
  const file = { ...(await createBackup()), categories: [occupied, custom] }
  expect(planV5Categories(file.categories)).toEqual({ missing: [], conflicts: [expense] })
  expect(isDefaultCategory(occupied)).toBe(false)
  await restoreWithPreview(file)
  await expect(
    restoreWithPreview({ ...file, categories: old, transactions: [{ ...tx, categoryId: expense.id }] }),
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
  expect(await db.categories.bulkGet([expense.id, income.id, custom.id])).toEqual([addedExpense, undefined, custom])
  expect(await db.categories.get('expense-6')).toEqual(old[6])
  expect(await db.transactions.get(tx.id)).toEqual(tx)
})

it('升级与旧备份保留相同 ID、名称、图标的自定义分类，改名往返也不改变身份', async () => {
  await seed([...old, income, { ...expense, name: '老分类' }])
  await initializeDatabase()
  const original = (await db.categories.get(income.id))!
  expect(original).toEqual(income)
  expect(isDefaultCategory(original)).toBe(false)
  const occupied = (await db.categories.get(expense.id))!
  await ledgerRepository.saveCategory({ ...occupied, name: expense.name }, occupied)
  const file = JSON.parse(JSON.stringify(await createBackup()))
  await restoreWithPreview(file)
  for (const row of [expense, income]) {
    const current = (await db.categories.get(row.id))!
    expect(current).toEqual(row)
    expect(isDefaultCategory(current)).toBe(false)
    await ledgerRepository.saveCategory({ ...row, name: row.name + '旧' }, current)
  }
})

it('新增默认分类仅允许恢复且事务内拒绝同方向重名，恢复后不能再次停用', async () => {
  await initializeDatabase()
  await db.categories.update(income.id, { isActive: false })
  await restoreWithPreview(JSON.parse(JSON.stringify(await createBackup())))
  const inactive = (await db.categories.get(income.id))!
  expect(isDefaultCategory(inactive)).toBe(true)
  await db.categories.add({ ...income, id: 'duplicate', name: ' 礼金 ' })
  await expect(ledgerRepository.saveCategory(income, inactive)).rejects.toThrow('同名')
  expect(await db.categories.get(income.id)).toEqual(inactive)
  await db.categories.delete('duplicate')
  const restored = await ledgerRepository.saveCategory(income, inactive)
  expect(restored).toEqual(addedIncome)
  await expect(ledgerRepository.saveCategory(inactive, restored)).rejects.toThrow('默认分类')
})

it.each([true, false])('孤立原单和跨月退款不被补入的分类接管，空分类表 %s', async (empty) => {
  const orphan = { ...tx, categoryId: expense.id }
  await seed(empty ? [] : old, orphan)
  await db.open()
  expect(await db.categories.get(expense.id)).toBeUndefined()
  expect(await db.categories.get(income.id)).toEqual(addedIncome)
  await initializeDatabase()
  const { warnings, safe } = await categoryIntegrity()
  expect(warnings).toHaveLength(1)
  expect(warnings[0]).toContain('expense-12 缺失，涉及 1 笔账单和 1 笔退款')
  expect(safe).toEqual([])
  expect(await db.categories.get(expense.id)).toBeUndefined()
  expect(await db.transactions.get(tx.id)).toEqual(orphan)
  expect(await db.refunds.get(refund.id)).toEqual(refund)
  expect(await db.categories.count()).toBe(18)
})

it('异常退款关系明确提示，保留孤立收入及其异常退款', async () => {
  const original = { ...tx, type: 'income' as const, categoryId: income.id }
  await seed(old, original)
  await initializeDatabase()
  expect((await categoryIntegrity()).warnings[0]).toContain('只有支出账单可以退款')
  expect(await db.categories.get(income.id)).toBeUndefined()
  expect(await db.transactions.get(tx.id)).toEqual(original)
  expect(await db.refunds.get(refund.id)).toEqual(refund)
})

it('IndexedDB 第一条新增请求已成功后中止，回滚至 v4 并可完整重试', async () => {
  await seed(old)
  const add = IDBObjectStore.prototype.add
  let aborted = false
  IDBObjectStore.prototype.add = function (value, ...args) {
    const request = add.call(this, value, ...args)
    if (this.name === 'categories' && value.id === expense.id) {
      request.addEventListener('success', () => {
        aborted = true
        this.transaction.abort()
      })
    }
    return request
  }
  try {
    await expect(initializeDatabase()).rejects.toThrow()
    expect(aborted).toBe(true)
  } finally {
    IDBObjectStore.prototype.add = add
    db.close()
  }
  await legacy.open()
  expect(legacy.backendDB().version).toBe(40)
  expect(await legacy.table('categories').count()).toBe(17)
  expect(await legacy.table('transactions').get(tx.id)).toEqual(tx)
  expect(await legacy.table('refunds').get(refund.id)).toEqual(refund)
  legacy.close()
  await initializeDatabase()
  expect(await db.categories.count()).toBe(19)
  expect(await db.categories.bulkGet([expense.id, income.id])).toEqual([addedExpense, addedIncome])
})

it('旧客户端重连 v5 并恢复旧分类后重开补齐，后续并发检查不再写入', async () => {
  await seed(old)
  await legacy.open()
  await initializeDatabase()
  await legacy.transaction('rw', legacy.table('categories'), async () => {
    await legacy.table('categories').clear()
    await legacy.table('categories').bulkAdd(old)
  })
  expect(await db.categories.count()).toBe(17)
  db.close()
  await initializeDatabase()
  const snapshot = await createBackup()
  expect(snapshot.categories).toHaveLength(19)
  expect(snapshot.categories).toEqual(expect.arrayContaining([...old, addedExpense, addedIncome]))
  const noWrite = () => {
    throw new Error('不应重复写入')
  }
  db.categories.hook('creating', noWrite)
  try {
    await Promise.all([initializeDatabase(), initializeDatabase()])
    expect(await createBackup()).toEqual({ ...snapshot, exportedAt: expect.any(String) })
  } finally {
    db.categories.hook('creating').unsubscribe(noWrite)
  }
})

it('版本变更后禁止旧实例自动重连写入，手动打开过新库也被拒绝', async () => {
  await initializeDatabase()
  const future = new Dexie(db.name)
  future.version(6.1).stores({ categories: 'id, type, sortOrder, isActive' })
  try {
    await future.open()
    expect(db.isOpen()).toBe(false)
    await expect(db.categories.update(expense.id, { isActive: false })).rejects.toThrow()
    await expect(db.open()).rejects.toThrow('版本已变化')
    expect(await future.table('categories').get(expense.id)).toEqual(addedExpense)
  } finally {
    future.close()
  }
})

it('停用同名自定义分类改名后原子补齐，历史交易、退款与完整 JSON 集合往返一致', async () => {
  const custom = { ...expense, id: 'custom', icon: '原始图标', sortOrder: 91, isActive: false }
  const original = { ...tx, categoryId: custom.id }
  await seed([...old, custom], original)
  await initializeDatabase()
  expect(await db.categories.get(expense.id)).toBeUndefined()
  const renamed = { ...custom, name: '往年礼物' }
  await ledgerRepository.saveCategory(renamed, custom)
  expect(await db.categories.bulkGet([expense.id, custom.id])).toEqual([addedExpense, renamed])
  const snapshot = await createBackup()
  expect(snapshot.categories).toHaveLength(20)
  expect(snapshot.transactions).toEqual([original])
  expect(snapshot.refunds).toEqual([refund])
  await restoreWithPreview(JSON.parse(JSON.stringify(snapshot)))
  await initializeDatabase()
  expect(await createBackup()).toEqual({ ...snapshot, exportedAt: expect.any(String) })
})

it('同名收入释放名称后若补齐失败，用户改名也回滚，重试只补一项', async () => {
  const custom = { ...income, id: 'old-gift', sortOrder: 101 }
  await seed([...old, custom])
  await initializeDatabase()
  const renamed = { ...custom, name: '礼金旧' }
  const fail = () => {
    throw new Error('模拟写入失败')
  }
  db.categories.hook('creating', fail)
  try {
    await expect(ledgerRepository.saveCategory(renamed, custom)).rejects.toThrow('模拟写入失败')
  } finally {
    db.categories.hook('creating').unsubscribe(fail)
  }
  expect(await db.categories.bulkGet([custom.id, income.id])).toEqual([custom, undefined])
  await ledgerRepository.saveCategory(renamed, custom)
  expect(await db.categories.bulkGet([custom.id, income.id])).toEqual([renamed, addedIncome])
  expect(await db.categories.count()).toBe(20)
})

it('同名分类改名后仍不接管孤立引用', async () => {
  const custom = { ...expense, id: 'custom' }
  await seed([...old, custom], { ...tx, categoryId: expense.id })
  await initializeDatabase()
  await ledgerRepository.saveCategory({ ...custom, name: '旧' }, custom)
  expect(await db.categories.get(expense.id)).toBeUndefined()
  expect((await categoryIntegrity()).warnings).toHaveLength(1)
})
