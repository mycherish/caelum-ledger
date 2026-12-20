import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { createBackup, createDiagnosticBackup, parseBackupJson, BackupIntegrityError } from '../../src/services/backup'
import { restoreWithPreview } from '../restore-with-preview'
import type { ValueGraph } from '../../src/services/ledger-value'

// 只在测试中读回诊断数据。正式应用不提供把诊断文件导入账本的入口。
function unpack({ root, nodes }: ValueGraph): unknown {
  if (!Array.isArray(nodes) || !Array.isArray(root)) throw new Error('诊断图结构无效')
  const refs = new Map<number, unknown>()
  const viewTypes: Record<
    string,
    { new (data: ArrayBuffer, offset: number, length: number): ArrayBufferView; readonly BYTES_PER_ELEMENT: number }
  > = {
    Int8Array,
    Uint8Array,
    Uint8ClampedArray,
    Int16Array,
    Uint16Array,
    Int32Array,
    Uint32Array,
    Float32Array,
    Float64Array,
    BigInt64Array,
    BigUint64Array,
  }
  const fail = (message: string): never => {
    throw new Error('诊断图结构无效：' + message)
  }
  function read(atom: ValueGraph['root']): unknown {
    if (!Array.isArray(atom)) return atom
    if (atom[0] === 'undefined') return undefined
    if (atom[0] === 'number') {
      if (!['NaN', 'Infinity', '-Infinity', '-0'].includes(atom[1] as string)) fail('特殊数字无效')
      return Number(atom[1])
    }
    if (atom[0] === 'bigint') {
      if (typeof atom[1] !== 'string' || !/^-?\d+$/.test(atom[1])) fail('大整数无效')
      return BigInt(atom[1])
    }
    if (
      atom[0] !== 'ref' ||
      !Number.isSafeInteger(atom[1]) ||
      (atom[1] as number) < 0 ||
      (atom[1] as number) >= nodes.length
    )
      fail('引用越界')
    const id = atom[1] as number
    if (refs.has(id)) return refs.get(id)
    const node = nodes[id]
    if (!Array.isArray(node)) fail('节点无效')
    let result: unknown
    switch (node[0]) {
      case 'array':
      case 'object': {
        const obj = node[0] === 'array' ? Array(node[1]) : {}
        refs.set(id, obj)
        for (const [key, item] of node[0] === 'array' ? node[2] : node[1])
          Object.defineProperty(obj, key, { value: read(item), enumerable: true })
        return obj
      }
      case 'map': {
        const map = new Map()
        refs.set(id, map)
        for (const [k, v] of node[1]) map.set(read(k), read(v))
        return map
      }
      case 'set': {
        const set = new Set()
        refs.set(id, set)
        for (const v of node[1]) set.add(read(v))
        return set
      }
      case 'date':
        result = new Date(read(node[1]) as number)
        break
      case 'buffer':
        result = Uint8Array.from(atob(node[1]), (x) => x.charCodeAt(0)).buffer
        break
      case 'view': {
        const [_, kind, buffer, offset, bytes] = node
        const data = read(buffer) as ArrayBuffer
        if (
          !Number.isSafeInteger(offset) ||
          !Number.isSafeInteger(bytes) ||
          offset < 0 ||
          bytes < 0 ||
          offset + bytes > data.byteLength
        )
          fail('视图超出缓冲区')
        if (kind === 'DataView') result = new DataView(data, offset, bytes)
        else {
          const Type = viewTypes[kind as string]
          if (!Type || bytes % Type.BYTES_PER_ELEMENT !== 0) fail('视图类型或长度无效')
          result = new Type(data, offset, bytes / Type.BYTES_PER_ELEMENT)
        }
        break
      }
      default:
        fail('节点类型未知')
    }
    refs.set(id, result)
    return result
  }
  return read(root)
}

beforeEach(async () => {
  await initializeDatabase()
})
afterEach(async () => {
  await db.delete()
})

it('诊断解码器覆盖全部固定长度二进制视图并拒绝畸形引用', () => {
  const buffer = new ArrayBuffer(64)
  const samples: Array<[string, ArrayBufferView]> = [
    ['Int8Array', new Int8Array(buffer, 0, 2)],
    ['Uint8Array', new Uint8Array(buffer, 0, 2)],
    ['Uint8ClampedArray', new Uint8ClampedArray(buffer, 0, 2)],
    ['Int16Array', new Int16Array(buffer, 0, 2)],
    ['Uint16Array', new Uint16Array(buffer, 0, 2)],
    ['Int32Array', new Int32Array(buffer, 0, 2)],
    ['Uint32Array', new Uint32Array(buffer, 0, 2)],
    ['Float32Array', new Float32Array(buffer, 0, 2)],
    ['Float64Array', new Float64Array(buffer, 0, 2)],
    ['BigInt64Array', new BigInt64Array(buffer, 0, 2)],
    ['BigUint64Array', new BigUint64Array(buffer, 0, 2)],
    ['DataView', new DataView(buffer, 1, 7)],
  ]
  for (const [kind, view] of samples) {
    const graph = {
      root: ['ref', 1],
      nodes: [
        ['buffer', 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='],
        ['view', kind, ['ref', 0], view.byteOffset, view.byteLength],
      ],
    } as unknown as ValueGraph
    expect(unpack(graph)).toBeInstanceOf(view.constructor)
  }
  expect(() => unpack({ root: ['ref', 2], nodes: [] } as unknown as ValueGraph)).toThrow('引用越界')
  expect(() =>
    unpack({
      root: ['ref', 0],
      nodes: [
        ['view', 'Uint16Array', ['ref', 1], 1, 4],
        ['buffer', 'AA=='],
      ],
    } as unknown as ValueGraph),
  ).toThrow('视图超出缓冲区')
  expect(() => unpack({ root: ['ref', 0], nodes: [['unknown']] } as unknown as ValueGraph)).toThrow('节点类型未知')
})

it('实际 JSON 文件往返保留特殊值、键名、循环、稀疏数组、共享对象和二进制视图', async () => {
  const data = new Uint8Array(12301)
  data.set([0, 255, 120, 52], 2)
  data[12300] = 175
  const map = new Map<unknown, unknown>()
  const set = new Set([map])
  map.set(map, set)
  const sparse = Array(2)
  sparse[1] = undefined
  const nested = {
    ['__proto__']: true,
    ref: ['ref', 0],
    missing: undefined,
    nums: [-0, NaN, Infinity, -Infinity, 123456789123456789n, null],
    date: new Date(0),
    invalid: new Date(NaN),
    buffer: data.buffer,
    data,
    short: new Int16Array(data.buffer, 2, 1),
    view: new DataView(data.buffer, 2, 6),
    large: new BigInt64Array([-1n, 2n]),
    sparse,
    map,
    set,
  }
  const original = { key: 'special', updatedAt: 1, value: [nested, nested] }
  await db.settings.put(original)
  await expect(createBackup()).rejects.toBeInstanceOf(BackupIntegrityError)
  const text = JSON.stringify(await createDiagnosticBackup())
  const file = JSON.parse(text)
  expect(file).toMatchObject({
    format: 'caelum-ledger-diagnostic-backup',
    restorable: false,
    encoding: 'structured-rows-v1',
  })
  expect(() => parseBackupJson(text)).toThrow('不支持')
  const restored = unpack(file.settings[0]) as typeof original
  const [value, copy] = restored.value
  expect(value).toBe(copy)
  expect(value.map.get(value.map)).toBe(value.set)
  expect(value.set.has(value.map)).toBe(true)
  expect(value.nums).toStrictEqual(nested.nums)
  expect(value.date.getTime()).toBe(0)
  expect(Number.isNaN(value.invalid.getTime())).toBe(true)
  expect(Object.hasOwn(value, 'missing')).toBe(true)
  expect(value.missing).toBeUndefined()
  expect(value['__proto__']).toBe(true)
  expect(value.ref).toEqual(['ref', 0])
  expect(0 in value.sparse).toBe(false)
  expect(1 in value.sparse).toBe(true)
  expect(value.buffer).toBe(value.short.buffer)
  expect(value.view.buffer).toBe(value.data.buffer)
  expect(value.data).toStrictEqual(data)
  expect(value.short).toStrictEqual(nested.short)
  expect(value.large).toStrictEqual(nested.large)
  expect(value.view.byteLength).toBe(6)
  expect(value.view.byteOffset).toBe(2)
  expect(file.categories.map(unpack)).toEqual(await db.categories.toArray())
})

it('诊断文件拒绝直接恢复，即使仅修改 format', async () => {
  const file = await createDiagnosticBackup()
  expect(() => parseBackupJson(JSON.stringify({ ...file, format: 'caelum-ledger-backup' }))).toThrow('不支持')
})

it('不能无损编码的类型明确失败，原始数据保留', async () => {
  await db.settings.add({ key: 'blob', updatedAt: 1, value: new Blob(['保留原始内容']) })
  await expect(createBackup()).rejects.toBeInstanceOf(BackupIntegrityError)
  await expect(createDiagnosticBackup()).rejects.toThrow(/无法.*Blob/)
  const original = await db.settings.get('blob')
  expect(original?.value).toBeInstanceOf(Blob)
  expect(await (original!.value as Blob).text()).toBe('保留原始内容')
})

it('普通 v3 文件和恢复原样保留四表的 JSON 扩展、历史项目拼写及旧图标', async () => {
  const extra = { unknownX: { nested: ['旧', null, 1], ['__proto__']: { original: true } } }
  const base = { note: '历史', date: '2024-02-01', createdAt: 1, updatedAt: 1, ...extra }
  await db.transactions.add({
    ...base,
    id: 't',
    type: 'expense',
    amount: 600,
    project: ' Ａ  旅行 ',
    categoryId: 'expense-0',
  })
  await db.refunds.add({ ...base, id: 'r', transactionId: 't', amount: 200 })
  await db.settings.add({ ...extra, key: 'k', updatedAt: 1, value: { a: 1 } })
  const original = (await db.categories.get('expense-0'))!
  await db.categories.put({ ...original, ...extra, icon: '旧图标' })
  const before = await Promise.all([
    db.transactions.toArray(),
    db.refunds.toArray(),
    db.categories.toArray(),
    db.settings.toArray(),
  ])
  const text = JSON.stringify(await createBackup())
  const file = parseBackupJson(text)
  expect([file.transactions, file.refunds, file.categories, file.settings]).toStrictEqual(before)
  await db.transactions.clear()
  await db.refunds.clear()
  await db.categories.clear()
  await db.settings.clear()
  await restoreWithPreview(file)
  expect(
    await Promise.all([
      db.transactions.toArray(),
      db.refunds.toArray(),
      db.categories.toArray(),
      db.settings.toArray(),
    ]),
  ).toStrictEqual(before)
})

it.each([
  ['非 JSON 值', undefined],
  ['负零', -0],
  [
    '共享引用',
    (() => {
      const a = {}
      return [a, a]
    })(),
  ],
  ['空洞', Array(3)],
  ['类型对象', new Set(['旧'])],
])('扩展字段包含%s 时禁止标准导出，诊断不丢字段', async (_label, unknownX) => {
  const row = { key: 'k', value: true, updatedAt: 1, unknownX }
  await db.settings.put(row)
  await expect(createBackup()).rejects.toBeInstanceOf(BackupIntegrityError)
  const file = JSON.parse(JSON.stringify(await createDiagnosticBackup()))
  const decoded = unpack(file.settings[0]) as typeof row
  expect(decoded).toStrictEqual(row)
  if (Array.isArray(unknownX) && unknownX.length === 2)
    expect((decoded.unknownX as unknown[])[0]).toBe((decoded.unknownX as unknown[])[1])
})
