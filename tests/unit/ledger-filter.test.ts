import { describe, expect, it } from 'vitest'
import { filterLedgerTransactions } from '../../src/views/ledger-filter'
import type { Transaction } from '../../src/domain/types'

const rows: Transaction[] = [
  { id: 'a', type: 'expense', amount: 100, categoryId: 'expense-0', date: '2026-12-17', time: '08:30', project: 'Coffee', note: '早晨拿铁', createdAt: 1, updatedAt: 1 },
  { id: 'b', type: 'expense', amount: 100, categoryId: 'expense-1', date: '2026-12-16', time: '12:00', project: 'SubWay', note: '工作午餐', createdAt: 2, updatedAt: 2 },
  { id: 'c', type: 'expense', amount: 100, categoryId: 'expense-3', date: '2026-12-15', project: undefined, note: 'Netflix 月费', createdAt: 3, updatedAt: 3 },
  { id: 'd', type: 'expense', amount: 100, categoryId: 'expense-1', date: '2026-12-14', time: '10:00', project: 'Coffee', note: '周末午餐', createdAt: 4, updatedAt: 4 },
]
const ids = (value: Transaction[]) => value.map((row) => row.id)

describe('账本搜索与分类筛选', () => {
  it('只匹配项目与备注，支持部分关键词、大小写不敏感和首尾空格', () => {
    expect(ids(filterLedgerTransactions(rows, 'coffee', ''))).toEqual(['a', 'd']);
    expect(ids(filterLedgerTransactions(rows, '  COF  ', ''))).toEqual(['a', 'd']);
    expect(ids(filterLedgerTransactions(rows, 'Way', ''))).toEqual(['b']);
    expect(ids(filterLedgerTransactions(rows, '拿铁', ''))).toEqual(['a']);
    expect(ids(filterLedgerTransactions(rows, '月费', ''))).toEqual(['c']);
  })

  it('项目搜索使用全半角、连续空格和大小写的统一规范化规则', () => {
    const legacy = { ...rows[0], id: 'legacy', project: ' Ａ  旅行 ' }
    expect(ids(filterLedgerTransactions([legacy], 'a 旅行', ''))).toEqual(['legacy']);
    expect(ids(filterLedgerTransactions([legacy], ' A   旅 ', ''))).toEqual(['legacy']);
  })

  it('不再搜索分类名、日期、时间、金额或收支类型；空查询和纯空格返回全部', () => {
    for (const keyword of ['餐饮', 'expense-1', '2026-12-17', '08:30', '100', 'expense']) {
      expect(filterLedgerTransactions(rows, keyword, '')).toEqual([]);
    }
    expect(ids(filterLedgerTransactions(rows, '', ''))).toEqual(['a', 'b', 'c', 'd']);
    expect(ids(filterLedgerTransactions(rows, '   ', ''))).toEqual(['a', 'b', 'c', 'd']);
  })

  it('分类筛选按精确 categoryId，支持全部分类、单个分类与当前月无记录的分类', () => {
    expect(ids(filterLedgerTransactions(rows, '', 'expense-1'))).toEqual(['b', 'd']);
    expect(ids(filterLedgerTransactions(rows, '', 'expense-3'))).toEqual(['c']);
    expect(filterLedgerTransactions(rows, '', 'expense-2')).toEqual([]);
    expect(ids(filterLedgerTransactions(rows, '', ''))).toEqual(['a', 'b', 'c', 'd']);
  })

  it('搜索与分类筛选同时生效，采用 AND 逻辑并保持原有顺序', () => {
    expect(ids(filterLedgerTransactions(rows, 'Coffee', 'expense-1'))).toEqual(['d']);
    expect(ids(filterLedgerTransactions(rows, '  lunch  ', 'expense-1'))).toEqual([]);
    expect(ids(filterLedgerTransactions(rows, '午', 'expense-1'))).toEqual(['b', 'd']);
    expect(ids(filterLedgerTransactions(rows, '午', 'expense-0'))).toEqual([]);
    expect(ids(filterLedgerTransactions(rows, 'coffee', 'expense-3'))).toEqual([]);
  })
})
