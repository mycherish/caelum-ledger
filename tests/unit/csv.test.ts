import { describe, expect, it } from 'vitest'
import { parseCsvDocument, parseCsvMatrix } from '../../src/domain/csv'
import { detectFieldMapping, validateFieldMapping } from '../../src/domain/csv-import'

describe('CSV 解析', () => {
  it('去掉 BOM，支持 CRLF、引号内逗号与双引号转义', () => {
    const doc = parseCsvDocument('\uFEFF项目,备注,金额\r\nCoffee,"拿铁, 大杯",12.50\r\n"他说""好""","",20\r\n')
    expect(doc.headers).toEqual(['项目', '备注', '金额'])
    expect(doc.rows).toEqual([['Coffee', '拿铁, 大杯', '12.50'], ['他说"好"', '', '20']])
    expect(doc.delimiter).toBe(',')
  })

  it('引号内可以包含换行；自动识别制表符与分号', () => {
    const matrix = parseCsvMatrix('a,b\n"第一行\n第二行",x\n')
    expect(matrix.records).toEqual([['a', 'b'], ['第一行\n第二行', 'x']])
    expect(parseCsvDocument('a\tb\n1\t2\n').delimiter).toBe('\t')
    expect(parseCsvDocument('a;b\n1;2\n').delimiter).toBe(';')
  })

  it('引号未闭合或闭合后还有字符会报错', () => {
    expect(() => parseCsvDocument('a,b\n"未闭合,x\n')).toThrow('引号未闭合')
    expect(() => parseCsvDocument('a,b\n"x"y,2\n')).toThrow('多余字符')
  })

  it('空文件与只有表头的文件可被明确区分', () => {
    expect(() => parseCsvDocument('  ')).toThrow('CSV 文件为空')
    expect(parseCsvDocument('a,b\n').rows).toEqual([])
  })
})

describe('自动字段识别', () => {
  it('识别飞书账单表头并把附件、父记录留作未映射', () => {
    const mapping = detectFieldMapping(['项目', '金额', '类别', '创建时间', '备注', '附件', '父记录'])
    expect(mapping).toEqual({ datetime: 3, date: null, time: null, amount: 1, type: null, category: 2, project: 0, note: 4 })
    expect(validateFieldMapping(mapping, ['项目', '金额', '类别', '创建时间', '备注', '附件', '父记录'])).toEqual([])
  })

  it('识别英文别名与带单位的金额列', () => {
    const headers = ['Date', 'Amount (CNY)', 'Type', 'Category', 'Project', 'Note']
    expect(detectFieldMapping(headers)).toEqual({ datetime: null, date: 0, time: null, amount: 1, type: 2, category: 3, project: 4, note: 5 })
  })

  it('拒绝缺少金额/日期、日期时间与日期同时选择、重复列映射', () => {
    const headers = ['日期', '时间', '金额', '类别']
    const mapping = { datetime: 0, date: 0, time: 1, amount: 2, type: null, category: 3, project: null, note: null }
    const errors = validateFieldMapping(mapping, headers)
    expect(errors.join('；')).toContain('被同时映射为日期时间和日期')
    expect(errors.join('；')).toContain('只能二选一')
    expect(validateFieldMapping({ ...mapping, datetime: null, date: null, amount: null }, headers).join('；')).toContain('请选择金额列')
  })
})
