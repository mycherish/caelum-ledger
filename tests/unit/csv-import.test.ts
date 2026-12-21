import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '../../src/domain/categories'
import { parseCsvDocument } from '../../src/domain/csv'
import { projectMatchKey } from '../../src/domain/project'
import {
  buildCsvImportPreview, detectFieldMapping, parseImportAmount, parseImportDate,
  parseImportDateTime, parseImportTime, suggestCategoryMapping,
  suggestProjectMapping, transactionSignature, type CsvImportPreview,
} from '../../src/domain/csv-import'
import { detectCsvLoanPrincipalMovement } from '../../src/domain/loan-movement'
import type { Category, Transaction } from '../../src/domain/types'

const HEADERS = ['项目', '金额', '类别', '创建时间', '备注', '附件', '父记录']
const CATEGORIES: Category[] = DEFAULT_CATEGORIES.map(category => ({ ...category }))
const categoryId = (name: string) => {
  const found = CATEGORIES.find(category => category.name === name && category.type === 'expense')
  if (!found) throw new Error('测试分类不存在：' + name)
  return found.id
}

function rowsDoc(rows: string[]) {
  return parseCsvDocument([HEADERS.join(','), ...rows].join('\n'))
}

function previewFor(rows: string[], existing: Transaction[] = [], overrides: number[] = []) {
  const document = rowsDoc(rows)
  const mapping = detectFieldMapping(document.headers)
  const categoryMapping = suggestCategoryMapping(document, mapping, CATEGORIES, 'expense')
  const projectMapping = suggestProjectMapping(document, mapping, existing)
  return buildCsvImportPreview({ document, mapping, defaultType: 'expense', categoryMapping, projectMapping, existingTransactions: existing, categories: CATEGORIES, duplicateOverrides: overrides })
}

function asExisting(preview: CsvImportPreview, only?: number[]): Transaction[] {
  return preview.rows.filter(row => row.transaction && row.willImport && (!only || only.includes(row.rowIndex))).map((row, index) => ({
    ...row.transaction!, id: 'existing-' + index, createdAt: index + 1, updatedAt: index + 1,
  }))
}

describe('CSV 字段值解析', () => {
  it('金额按整数分解析，支持货币符号、千分位与一/两位小数', () => {
    expect(parseImportAmount('20')).toBe(2000)
    expect(parseImportAmount('72.1')).toBe(7210)
    expect(parseImportAmount('72.10')).toBe(7210)
    expect(parseImportAmount('0.02')).toBe(2)
    expect(parseImportAmount('¥1,234.50')).toBe(123450)
    expect(parseImportAmount('776')).toBe(77600)
  })

  it('负数只报错，不自动解释为支出；零、三位小数、非法千分位都拒绝', () => {
    expect(() => parseImportAmount('-12.00')).toThrow('不能为负数')
    expect(() => parseImportAmount('−12.00')).toThrow('不能为负数')
    expect(() => parseImportAmount('0')).toThrow('大于 0')
    expect(() => parseImportAmount('1.234')).toThrow('最多两位小数')
    expect(() => parseImportAmount('1,23')).toThrow('金额格式不正确')
    expect(Number.isSafeInteger(parseImportAmount('72.10'))).toBe(true)
  })

  it('日期与时间规范为 YYYY-MM-DD / HH:mm，拒绝不存在的日期与时间', () => {
    expect(parseImportDate('2026/11/1')).toBe('2026-11-01')
    expect(parseImportDateTime('2026/11/11 17:04')).toEqual({ date: '2026-11-11', time: '17:04' })
    expect(parseImportDateTime('2026/11/11')).toEqual({ date: '2026-11-11' })
    expect(parseImportTime('9:05')).toBe('09:05')
    expect(parseImportTime('')).toBeUndefined()
    expect(() => parseImportDateTime('2026/02/30 10:00')).toThrow('日期无效')
    expect(() => parseImportDateTime('2026/11/11 24:00')).toThrow('时间无效')
    expect(() => parseImportTime('10:30:15')).toThrow('仅支持到分钟')
  })
})

describe('映射建议', () => {
  it('按已确认规则建议分类映射，不新增投资理财分类', () => {
    const document = rowsDoc([
      'Coffee,12.5,Coffee,2026/11/11 17:04,,,',
      '工行,776,投资,2026/11/20 14:11,如意金积存,,',
      '某处,3,网络通讯,2026/11/19 10:00,,,',
      '某处,5,数码配件,2026/11/21 10:00,,,',
      '某处,6,日用百货,2026/11/22 10:00,,,',
      '某处,10,人情,2026/11/23 10:00,,,',
    ])
    const mapping = detectFieldMapping(document.headers)
    const suggested = suggestCategoryMapping(document, mapping, CATEGORIES, 'expense')
    expect(suggested).toMatchObject({
      'expense:Coffee': categoryId('餐饮'), 'expense:投资': categoryId('其他'), 'expense:网络通讯': categoryId('通讯'), 'expense:数码配件': categoryId('数码产品'), 'expense:日用百货': categoryId('日用百货'), 'expense:人情': categoryId('人情往来'),
    })
    expect(suggested['expense:投资']).not.toBeUndefined()
    expect(suggested['expense:人情']).toBe(categoryId('人情往来'))
    expect(CATEGORIES.some(category => category.name.includes('投资'))).toBe(false)
  })

  it('大小写变体归到首字母大写的写法，四个已确认别名都指向 Coffee', () => {
    const document = rowsDoc([
      'Americano,1,Coffee,2026/11/11 10:00,,,',
      'Latte,1,Coffee,2026/11/11 10:00,,,', '茶百道,1,Coffee,2026/11/11 10:00,,,',
      'Americano 茶百道美团券,1,Coffee,2026/11/11 10:00,,,',
      'subway,1,交通,2026/11/11 10:00,,,', 'Subway,1,交通,2026/11/11 10:00,,,',
      'lunch,1,餐饮,2026/11/11 10:00,,,', 'Lunch,1,餐饮,2026/11/11 10:00,,,',
      'water,1,购物,2026/11/11 10:00,,,', 'Water,1,购物,2026/11/11 10:00,,,',
    ])
    const mapping = detectFieldMapping(document.headers)
    const projects = suggestProjectMapping(document, mapping, [])
    for (const alias of ['Americano', 'Latte', '茶百道', 'Americano 茶百道美团券']) {
      expect(projects[projectMatchKey(alias)]).toBe('Coffee')
    }
    expect(projects[projectMatchKey('subway')]).toBe('Subway')
    expect(projects[projectMatchKey('lunch')]).toBe('Lunch')
    expect(projects[projectMatchKey('water')]).toBe('Water')
  })
})

describe('CSV 预览、项目备注与重复配平', () => {
  it('识别四类借贷本金并在预览阶段阻止进入普通收支', () => {
    expect(detectCsvLoanPrincipalMovement(['借出'])).toBe('lend-principal')
    expect(detectCsvLoanPrincipalMovement(['收回刘东洋'])).toBe('lend-repayment')
    expect(detectCsvLoanPrincipalMovement(['借入本金'])).toBe('borrow-principal')
    expect(detectCsvLoanPrincipalMovement(['归还刘东洋'])).toBe('borrow-repayment')

    const rows = [
      ['借出刘东洋,1000,人情,2026/12/17 13:43,借出,,,', '借出本金'],
      ['收回刘东洋,500,人情,2026/12/18 13:43,收回,,,', '收回本金'],
      ['借入张三,800,人情,2026/12/18 14:43,借入,,,', '借入本金'],
      ['归还张三,300,人情,2026/12/19 14:43,归还,,,', '归还本金'],
    ] as const
    for (const [row, label] of rows) {
      const preview = previewFor([row])
      expect(preview.errorCount).toBe(1)
      expect(preview.importCount).toBe(0)
      expect(preview.rows[0].errors.join('')).toContain(label)
      expect(preview.rows[0].transaction).toBeUndefined()
    }
  })

  it('映射后 Coffee 归并、改写项目时保留原备注并追加原项目', () => {
    const preview = previewFor([
      'Coffee,12.50,Coffee,2026/11/11 17:04,,,',
      'Americano,4.33,餐饮,2026/11/11 17:04,,,',
      'Latte,10.00,Coffee,2026/11/12 08:05,早餐,,',
      'subway,15.00,交通,2026/11/15 11:00,,,',
      'Subway,20.00,交通,2026/11/15 12:00,,,',
      '工行,776.00,投资,2026/11/20 14:11,如意金积存,,',
    ])
    expect(preview.errorCount).toBe(0)
    expect(preview.validCount).toBe(6)
    expect(preview.importCount).toBe(6)
    const byProject = (name: string) => preview.rows.filter(row => row.raw.project === name)
    expect(byProject('Americano')[0].transaction).toMatchObject({ project: 'Coffee', time: '17:04', date: '2026-11-11', note: '原项目：Americano' })
    expect(byProject('Latte')[0].transaction).toMatchObject({ project: 'Coffee', note: '早餐 · 原项目：Latte' })
    expect(byProject('Coffee')[0].transaction?.note).toBe('')
    expect(byProject('subway')[0].transaction).toMatchObject({ project: 'Subway', note: '' })
    expect(byProject('工行')[0].transaction).toMatchObject({ type: 'expense', amount: 77600, date: '2026-11-20', time: '14:11', note: '如意金积存', categoryId: categoryId('其他') })
    expect(preview.noteAppendedCount).toBe(2)
    expect(preview.validAmountFen).toBe(1250 + 433 + 1000 + 1500 + 2000 + 77600)
  })

  it('首次预览全部新增；再次导入同文件全部重复且 importKey 稳定', () => {
    const rows = [
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
      'Coffee,12.50,餐饮,2026/11/11 18:04,,,',
    ]
    const first = previewFor(rows)
    expect([first.newCount, first.duplicateCount, first.importCount]).toEqual([3, 0, 3])
    expect(new Set(first.rows.map(row => row.transaction?.importKey)).size).toBe(3)
    const existing = asExisting(first)
    const second = previewFor(rows, existing)
    expect([second.newCount, second.duplicateCount, second.importCount]).toEqual([0, 3, 0])
    expect(second.rows.every(row => row.duplicateReason === 'importKey')).toBe(true)
    expect(second.rows.map(row => row.transaction?.importKey)).toEqual(first.rows.map(row => row.transaction?.importKey))
  })

  it('金额相同但时间不同不会误判重复', () => {
    const rows = [
      'Coffee,12.50,餐饮,2026/11/11 10:00,,,',
      'Coffee,12.50,餐饮,2026/11/11 11:00,,,',
    ]
    const first = previewFor(rows)
    const existing = asExisting(first, [0])
    const second = previewFor(rows, existing)
    expect(second.rows[0].duplicate).toBe(true)
    expect(second.rows[1].duplicate).toBe(false)
    expect(second.rows[1].willImport).toBe(true)
    expect(second.importCount).toBe(1)
    expect(transactionSignature(first.rows[0].transaction!)).not.toBe(transactionSignature(first.rows[1].transaction!))
  })

  it('相同内容的真实多笔按文件出现次数全部保留；已有 1 条时只补 2 条', () => {
    const rows = [
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
      'Coffee,12.50,餐饮,2026/11/11 17:04,,,',
    ]
    const first = previewFor(rows)
    expect(first.importCount).toBe(3)
    const existing = asExisting(first, [0])
    const second = previewFor(rows, existing)
    expect(second.duplicateCount).toBe(1)
    expect(second.newCount).toBe(2)
    expect(second.importCount).toBe(2)
    expect(second.rows.map(row => row.willImport)).toEqual([false, true, true])
  })

  it('没有 importKey 的旧交易也按完整签名配平，不覆盖已有记录', () => {
    const rows = ['Coffee,12.50,餐饮,2026/11/11 17:04,,,', 'Coffee,12.50,餐饮,2026/11/11 17:04,,,']
    const fresh = previewFor(rows)
    const old: Transaction = { ...fresh.rows[0].transaction!, importKey: undefined, id: 'old', createdAt: 1, updatedAt: 2 }
    const preview = previewFor(rows, [old])
    expect(preview.newCount).toBe(1)
    expect(preview.duplicateCount).toBe(1)
    expect(preview.rows[0].duplicateReason).toBe('signature')
  })

  it('重复行可逐条改为“仍要导入”，只影响被勾选的那一行', () => {
    const rows = ['Coffee,12.50,餐饮,2026/11/11 17:04,,,']
    const first = previewFor(rows)
    const existing = asExisting(first)
    const preview = previewFor(rows, existing, [0])
    expect(preview.rows[0].duplicate).toBe(true)
    expect(preview.rows[0].willImport).toBe(true)
    expect(preview.importCount).toBe(1)
    expect(preview.importAmountFen).toBe(1250)
  })

  it('未映射分类、类型不匹配或缺失项目映射时逐行报错，不生成交易', () => {
    const document = rowsDoc(['Coffee,12.50,Coffee,2026/11/11 17:04,,,'])
    const mapping = detectFieldMapping(document.headers)
    const categoryMapping = suggestCategoryMapping(document, mapping, CATEGORIES, 'expense')
    const projectMapping = suggestProjectMapping(document, mapping, [])
    const wrongCategory = buildCsvImportPreview({ document, mapping, defaultType: 'expense', categoryMapping: { ...categoryMapping, 'expense:Coffee': 'income-0' }, projectMapping, existingTransactions: [], categories: CATEGORIES })
    expect(wrongCategory.rows[0].errors.join('；')).toContain('收支类型不一致')
    const missingProject = buildCsvImportPreview({ document, mapping, defaultType: 'expense', categoryMapping, projectMapping: {}, existingTransactions: [], categories: CATEGORIES })
    expect(missingProject.rows[0].errors.join('；')).toContain('项目未映射')
    expect(missingProject.rows[0].transaction).toBeUndefined()
  })
})
