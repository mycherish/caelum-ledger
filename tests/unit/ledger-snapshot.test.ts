import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { createBackup, restoreBackup, RestoreConflictError } from '../../src/services/backup'
import { readLedgerSnapshot, snapshotToken } from '../../src/services/ledger-snapshot'

const setting = (value: unknown) => ({ key: 'data', value, updatedAt: 1 })
function token(value: unknown) {
  return snapshotToken({ transactions: [], refunds: [], categories: [], settings: [setting(value)] })
}
const shared = { id: 1 }
const sharedBytes = new Uint8Array([0, 1, 2, 3])
const cyclic: Record<string, unknown> = {}
cyclic.self = cyclic

beforeEach(async () => {
  await initializeDatabase()
})
afterEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
})

it.each([
  ['null 与 NaN', null, NaN],
  ['null 与 Infinity', null, Infinity],
  ['正负无穷', Infinity, -Infinity],
  ['正负零', 0, -0],
  ['键缺失与 undefined', {}, { x: undefined }],
  ['数组项', [null], [undefined]],
  ['稀疏数组', Array(1), [undefined]],
  ['日期与字符串', new Date(0), new Date(0).toISOString()],
  ['Map 与对象', new Map([['active', true]]), {}],
  ['Set 与数组', new Set([1]), [1]],
  ['大整数与文本', 9007199254740993n, '9007199254740993'],
  ['不同视图类型', new Uint8Array([1, 2]), new Int8Array([1, 2])],
  ['视图偏移', new Uint8Array([1, 2]), sharedBytes.subarray(1, 3)],
  ['共享子对象与副本', [shared, shared], [{ ...shared }, { ...shared }]],
  ['循环引用与普通文本', cyclic, { self: ['ref', 0] }],
] as const)('%s 在最终恢复时触发冲突且不清表', async (_label, before, after) => {
  const backup = await createBackup()
  await db.settings.put(setting(before))
  const { token: expected } = await readLedgerSnapshot()
  await db.settings.put(setting(after))
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
  await expect(restoreBackup(backup, expected)).rejects.toBeInstanceOf(RestoreConflictError)
  expect(clear).not.toHaveBeenCalled()
  expect(token((await db.settings.get('data'))?.value)).toEqual(token(after))
})

it('对象键序和四表内主键顺序不影响快照，映射迭代顺序与共享引用可辨认', () => {
  const a = { a: shared, b: [shared, cyclic] }
  const b = { b: [shared, cyclic], a: shared }
  expect(token(a)).toEqual(token(b))
  expect(token(a)).toEqual(token(structuredClone(a)))
  expect(
    token(
      new Map([
        ['a', 1],
        ['b', 2],
      ]),
    ),
  ).not.toEqual(
    token(
      new Map([
        ['b', 2],
        ['a', 1],
      ]),
    ),
  )
  const rows = [setting(a), { ...setting(1), key: 'z' }]
  const input = { transactions: [], refunds: [], categories: [], settings: rows }
  expect(snapshotToken(input)).toEqual(snapshotToken({ ...input, settings: [...rows].reverse() }))
})

it('遇到无法可靠比较的 Blob 在预览及最终事务中均拒绝恢复', async () => {
  const backup = await createBackup()
  const { token: expected } = await readLedgerSnapshot()
  await db.settings.put(setting(new Blob(['raw'])))
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
  await expect(readLedgerSnapshot()).rejects.toThrow(/无法.*Blob/)
  await expect(restoreBackup(backup, expected)).rejects.toThrow(/无法.*Blob/)
  expect(clear).not.toHaveBeenCalled()
  expect(await db.settings.count()).toBe(1)
})

it.each([undefined, null, '', 'invented'])('缺失或无效预览 %s 不能覆盖另一连接的新增账单', async (token) => {
  const file = await createBackup()
  const { LedgerDatabase } = await import('../../src/repositories/db')
  const other = new LedgerDatabase()
  try {
    await other.transactions.add({
      id: 'concurrent',
      amount: 1,
      categoryId: 'expense-0',
      type: 'expense',
      date: '2024-01-01',
      note: '新增',
      createdAt: 1,
      updatedAt: 1,
    })
    const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
    await expect(restoreBackup(file, token as string)).rejects.toBeInstanceOf(RestoreConflictError)
    expect(clear).not.toHaveBeenCalled()
    expect(await db.transactions.get('concurrent')).toBeDefined()
  } finally {
    other.close()
  }
})

it('相邻记录可复用字段名，值或扩展列变化必须在清表前识别', async () => {
  const backup = await createBackup()
  await db.settings.bulkPut(
    Array.from({ length: 3000 }, (_, i) => ({ key: 'k' + i, updatedAt: 1, value: '日常设置' + i })),
  )
  const { token, snapshot } = await readLedgerSnapshot()
  expect(token.length).toBeLessThan(JSON.stringify(snapshot).length)
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear')
  const row = { key: 'k999', value: '日常设置999', updatedAt: 1, extra: '\nk["x"]\nv[1]' }
  await db.settings.put(row)
  await expect(restoreBackup(backup, token)).rejects.toBeInstanceOf(RestoreConflictError)
  expect(clear).not.toHaveBeenCalled()
  expect(await db.settings.get(row.key)).toEqual(row)
})
