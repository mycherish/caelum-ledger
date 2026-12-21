import 'fake-indexeddb/auto'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { db, initializeDatabase } from '../../src/repositories/db'
import { ledgerRepository } from '../../src/repositories/ledger'
import { parseCsvDocument } from '../../src/domain/csv'
import { createLedgerCsv } from '../../src/services/backup'
import { commitCsvImport } from '../../src/services/csv-import'
import { buildCsvImportPreview, detectFieldMapping, suggestCategoryMapping, suggestProjectMapping, type CsvImportRequest } from '../../src/domain/csv-import'
import type { Transaction } from '../../src/domain/types'

const CSV = [
  '项目,金额,类别,创建时间,备注,附件,父记录',
  'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
  'Americano,4.33,餐饮,2026/11/11 17:04,,,',
  'Coffee,12.50,餐饮,2026/11/11 18:04,第二杯,,',
  'subway,15.00,交通,2026/11/15 11:00,,,',
].join('\n')

async function requestFor(text: string, overrides?: number[]): Promise<CsvImportRequest> {
  const document = parseCsvDocument(text)
  const mapping = detectFieldMapping(document.headers)
  const categories = await db.categories.toArray()
  const existingTransactions = await db.transactions.toArray()
  return {
    document, mapping, defaultType: 'expense',
    categoryMapping: suggestCategoryMapping(document, mapping, categories, 'expense'),
    projectMapping: suggestProjectMapping(document, mapping, existingTransactions),
    duplicateOverrides: overrides ?? [],
  }
}

beforeEach(async () => {
  await db.open()
  await db.transactions.clear()
  await db.categories.clear()
  await db.settings.clear()
  await initializeDatabase()
})

afterAll(() => { db.close() })

describe('CSV 提交与单事务回滚', () => {
  it('借出本金行在提交阶段被拒绝且不写入普通交易表', async () => {
    const request = await requestFor([
      '项目,金额,类别,创建时间,备注,附件,父记录',
      '借出刘东洋,1000,人情,2026/12/17 13:43,借出,,,',
    ].join('\n'))
    await expect(commitCsvImport(request)).rejects.toThrow('没有写入')
    expect(await db.transactions.count()).toBe(0)
  })

  it('首次只追加新账单；保留项目改写备注；第二次导入新增 0', async () => {
    const request = await requestFor(CSV)
    const first = await commitCsvImport(request)
    expect(first.importCount).toBe(4)
    expect(await db.transactions.count()).toBe(4)
    const rows = await db.transactions.toArray()
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(4433)
    expect(rows.find(row => row.amount === 433)).toMatchObject({ project: 'Coffee', note: '原项目：Americano', importKey: expect.stringMatching(/^csv:/) })
    expect(rows.find(row => row.note === '第二杯')).toMatchObject({ project: 'Coffee' })
    expect(rows.every(row => row.time && row.date.startsWith('2026-11-'))).toBe(true)
    expect(rows.every(row => row.type === 'expense')).toBe(true)
    const snapshot = JSON.stringify(rows)

    const second = await commitCsvImport(request)
    expect(second.importCount).toBe(0)
    expect(second.duplicateCount).toBe(4)
    expect(await db.transactions.count()).toBe(4)
    expect(JSON.stringify(await db.transactions.toArray())).toBe(snapshot)
  })

  it('编辑导入交易后仍保留 importKey，再次导入不会覆盖它', async () => {
    const request = await requestFor(CSV)
    await commitCsvImport(request)
    const imported = (await db.transactions.toArray()).find(row => row.amount === 433)!
    await ledgerRepository.save({ ...imported, note: '买咖啡', updatedAt: imported.updatedAt + 10 })
    const before = await db.transactions.toArray()
    const again = await commitCsvImport(request)
    expect(again.importCount).toBe(0)
    expect(await db.transactions.count()).toBe(4)
    const edited = await db.transactions.get(imported.id)
    expect(edited).toMatchObject({ note: '买咖啡', importKey: imported.importKey, project: 'Coffee' })
    expect(await db.transactions.toArray()).toEqual(before)
  })

  it('调整分类/项目映射后 importKey 仍稳定，重新导入仍识别为原交易且不覆盖', async () => {
    const request = await requestFor(CSV)
    await commitCsvImport(request)
    const before = await db.transactions.toArray()
    const adjusted: CsvImportRequest = {
      ...request,
      categoryMapping: { ...request.categoryMapping, 'expense:餐饮': 'expense-1' },
      projectMapping: { ...request.projectMapping, coffee: 'Coffee Lab' },
    }
    const preview = await commitCsvImport(adjusted)
    expect(preview.importCount).toBe(0)
    expect(preview.duplicateCount).toBe(4)
    expect(preview.rows.every(row => row.duplicateReason === 'importKey')).toBe(true)
    // 调整后的映射确实产生了不同的目标字段，但仍凭 raw 行生成的 importKey 识别原交易。
    expect(preview.rows[0].transaction).toMatchObject({ categoryId: 'expense-1', project: 'Coffee Lab' })
    expect(await db.transactions.toArray()).toEqual(before)
  })

  it('没有 importKey 的同签名旧交易按次数配平，不被更新或删除', async () => {
    const text = ['项目,金额,类别,创建时间,备注', 'Coffee,12.50,餐饮,2026/11/11 17:04,', 'Coffee,12.50,餐饮,2026/11/11 17:04,'].join('\n')
    const base = await requestFor(text)
    const preview = (await import('../../src/domain/csv-import')).buildCsvImportPreview({ ...base, existingTransactions: [], categories: await db.categories.toArray() })
    const old: Transaction = { ...preview.rows[0].transaction!, importKey: undefined, id: 'old-row', createdAt: 1, updatedAt: 2 }
    delete old.importKey
    await db.transactions.add(old)
    const result = await commitCsvImport(base)
    expect(result).toMatchObject({ newCount: 1, duplicateCount: 1, importCount: 1 })
    expect(await db.transactions.count()).toBe(2)
    expect(await db.transactions.get('old-row')).toEqual(old)
  })

  it('显式勾选仍要导入时只追加那一条；后续普通导入仍跳过', async () => {
    const request = await requestFor(CSV)
    await commitCsvImport(request)
    const forced = await commitCsvImport({ ...request, duplicateOverrides: [0] })
    expect(forced.importCount).toBe(1)
    expect(forced.rows[0].willImport).toBe(true)
    expect(await db.transactions.count()).toBe(5)
    const after = await commitCsvImport(request)
    expect(after.importCount).toBe(0)
    expect(await db.transactions.count()).toBe(5)
  })

  it('bulkAdd 中途失败时整批回滚，账本仍只有原数据', async () => {
    const request = await requestFor(CSV)
    const spy = vi.spyOn(db.transactions, 'bulkAdd').mockRejectedValueOnce(new Error('注入写入失败'))
    await expect(commitCsvImport(request)).rejects.toThrow('注入写入失败')
    spy.mockRestore()
    expect(await db.transactions.count()).toBe(0)
  })

  it('有校验错误时拒绝写入，一个字节也不写', async () => {
    const request = await requestFor(CSV)
    request.categoryMapping = { ...request.categoryMapping, 'expense:餐饮': 'income-0' }
    await expect(commitCsvImport(request)).rejects.toThrow('未通过校验')
    expect(await db.transactions.count()).toBe(0)
  })
})


it('自建 Coffee 精确匹配，导出再导入及改映射均跳过原流水', async () => {
  const coffee = await ledgerRepository.saveCategory({ name: 'Coffee', icon: 'coffee', type: 'expense', isActive: true })
  await ledgerRepository.save({
    id: 't1',
    type: 'expense',
    categoryId: coffee.id,
    amount: 100,
    date: '2024-01-01',
    note: '备注',
    createdAt: 1,
    updatedAt: 1,
  })
  const request = await requestFor(await createLedgerCsv())
  const preview = buildCsvImportPreview({
    ...request,
    categories: await db.categories.toArray(),
    existingTransactions: await db.transactions.toArray(),
  })
  expect(preview.ignoredColumns.map((column) => column.header)).not.toContain('流水ID')
  expect(preview.rows[0]).toMatchObject({ duplicate: true, willImport: false, transaction: { categoryId: coffee.id } })
  expect((await commitCsvImport(request)).importCount).toBe(0)
  request.categoryMapping['expense:Coffee'] = 'expense-0'
  expect((await commitCsvImport(request)).importCount).toBe(0)
  expect(await db.transactions.count()).toBe(1)
})
it('精确候选歧义时要求手动选择，停用后回退历史别名', async () => {
  const coffee = await ledgerRepository.saveCategory({ name: 'Coffee', icon: 'coffee', type: 'expense', isActive: true })
  await db.categories.add({ ...coffee, id: 'legacy' })
  const text = '日期,分类,金额\n2024-01-01,Coffee,1'
  expect((await requestFor(text)).categoryMapping['expense:Coffee']).toBe('')
  await db.categories.where('id').anyOf(coffee.id, 'legacy').modify({ isActive: false })
  expect((await requestFor(text)).categoryMapping['expense:Coffee']).toBe('expense-0')
})

it('同名交通按收支分别预览、写入和再次导入', async () => {
  const income = await ledgerRepository.saveCategory({ name: '交通', icon: 'car', type: 'income', isActive: true })
  const request = await requestFor('日期,类型,金额,分类\n2024-01-01,支出,5,交通\n2024-01-01,收入,5,交通')
  expect(request.categoryMapping).toEqual({ 'expense:交通': 'expense-1', 'income:交通': income.id })
  const preview = buildCsvImportPreview({
    ...request,
    categories: await db.categories.toArray(),
    existingTransactions: [],
  })
  expect(preview.importCount).toBe(2)
  expect((await commitCsvImport(request)).importCount).toBe(2)
  expect((await db.transactions.where('type').equals('income').first())?.categoryId).toBe(income.id)
  expect((await db.transactions.where('type').equals('expense').first())?.categoryId).toBe('expense-1')
  expect((await commitCsvImport(request)).duplicateCount).toBe(2)
})
it('无方向旧文件使用选定的默认收入', async () => {
  const request = await requestFor('日期,分类,金额\n2024-01-01,其他,1')
  request.defaultType = 'income'
  request.categoryMapping = suggestCategoryMapping(
    request.document,
    request.mapping,
    await db.categories.toArray(),
    'income',
  )
  expect((await commitCsvImport(request)).importCount).toBe(1)
  expect(await db.transactions.toArray()).toMatchObject([{ type: 'income', categoryId: 'income-4' }])
})

it('旧文件首次按别名导入，随后创建同名分类不会重复追加', async () => {
  const text = '日期,分类,金额\n2024-01-01,Coffee,1'
  expect((await commitCsvImport(await requestFor(text))).importCount).toBe(1)
  const coffee = await ledgerRepository.saveCategory({ name: 'Coffee', icon: 'coffee', type: 'expense', isActive: true })
  const request = await requestFor(text)
  expect(request.categoryMapping['expense:Coffee']).toBe(coffee.id)
  expect((await commitCsvImport(request)).duplicateCount).toBe(1)
  expect(await db.transactions.toArray()).toMatchObject([{ categoryId: 'expense-0' }])
})

it('人情往来、礼金按方向映射，带时间和无时间的交易导出后均防重', async () => {
  const request = await requestFor(
    '日期,时间,类型,金额(元),分类,项目,备注\n2024-01-31,17:04,支出,1000.00,人情往来,家庭,婚礼\n2024-02-01,,收入,600.00,礼金,家庭,生日',
  )
  expect((await commitCsvImport(request)).importCount).toBe(2)
  expect(await ledgerRepository.list()).toMatchObject([
    { categoryId: 'income-5', type: 'income', amount: 60000, date: '2024-02-01', project: '家庭' },
    { categoryId: 'expense-12', type: 'expense', amount: 100000, date: '2024-01-31', time: '17:04', project: '家庭' },
  ])
  const result = await commitCsvImport(await requestFor(await createLedgerCsv()))
  expect(result).toMatchObject({ importCount: 0, duplicateCount: 2 })
})
