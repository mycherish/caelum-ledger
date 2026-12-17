import { describe, expect, it } from 'vitest'
import type { Transaction } from '../../src/domain/types'
import { buildProjectHistory, originalProjectAliases, suggestProjects } from '../../src/domain/project-suggestions'

let seq = 0
function tx(project: string | undefined, date: string, overrides: Partial<Transaction> = {}, time?: string): Transaction {
  seq += 1
  return {
    id: 'rec-' + seq, type: 'expense', amount: 100, categoryId: 'expense-0', date,
    ...(project === undefined ? {} : { project }), ...(time ? { time } : {}),
    note: '', createdAt: seq, updatedAt: seq, ...overrides,
  }
}

describe('项目推荐统计', () => {
  it('空输入显示常用 Top 6 与最近 Top 5，两组去重且常用优先', () => {
    const counts: Record<string, number> = { A: 10, B: 9, C: 8, D: 7, E: 6, F: 5, G: 4, H: 3, I: 2, J: 1 }
    const dates: Record<string, string> = { A: '2026-01-01', B: '2026-01-02', C: '2026-01-03', D: '2026-01-04', E: '2026-01-05', F: '2026-01-06', G: '2026-01-07', H: '2026-01-08', I: '2026-01-09', J: '2026-01-10' }
    const rows: Transaction[] = []
    for (const name of Object.keys(counts)) for (let index = 0; index < counts[name]; index += 1) rows.push(tx(name, dates[name]))
    const groups = suggestProjects(rows, '')

    expect(groups.query).toBe('')
    expect(groups.frequent.map(item => item.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F'])
    expect(groups.frequent.map(item => item.count)).toEqual([10, 9, 8, 7, 6, 5])
    expect(groups.recent.map(item => item.name)).toEqual(['J', 'I', 'H', 'G'])
    expect(groups.recent.some(item => groups.frequent.some(frequent => frequent.name === item.name))).toBe(false)
    expect(groups.matches).toEqual([])
  })

  it('忽略大小写与首尾空白合并同一项目，不把不同分类视作不同项目', () => {
    const rows = [
      tx(' Coffee ', '2026-11-01', { categoryId: 'expense-0' }),
      tx('coffee', '2026-11-02', { categoryId: 'expense-1' }),
      tx('COFFEE', '2026-11-03', { categoryId: 'income-0', type: 'income' }),
      tx('Coffee', '2026-11-04', { categoryId: 'expense-2' }),
    ]
    const history = buildProjectHistory(rows)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ name: 'Coffee', count: 4 })
    expect(buildProjectHistory([...rows, tx(undefined, '2026-11-05'), tx('   ', '2026-11-06')])[0].count).toBe(4)
  })

  it('有时间的最近使用优先，其次按日期倒序', () => {
    const rows = [
      tx('Old', '2026-10-01'),
      tx('SameDayEarly', '2026-11-10', {}, '08:00'),
      tx('SameDayLate', '2026-11-10', {}, '17:30'),
      tx('NoTime', '2026-11-10'),
      tx('OlderDay', '2026-11-09', {}, '23:59'),
    ]
    const groups = suggestProjects(rows, '', { frequentLimit: 0, recentLimit: 5 })
    expect(groups.recent.map(item => item.name)).toEqual(['SameDayLate', 'SameDayEarly', 'NoTime', 'OlderDay', 'Old'])
  })

  it('旧记录没有 project 或只有空白时不参与推荐', () => {
    const groups = suggestProjects([tx(undefined, '2026-11-01'), tx('', '2026-11-02'), tx('  ', '2026-11-03')], '')
    expect(groups.frequent).toEqual([])
    expect(groups.recent).toEqual([])
    expect(buildProjectHistory([tx(undefined, '2026-11-01')])).toEqual([])
  })
})

describe('项目实时模糊搜索', () => {
  const rows = [
    tx('Subway', '2026-11-01'), tx('Subway', '2026-10-30'),
    tx('Coffee', '2026-11-11', { note: '原项目：Americano' }),
    tx('Coffee', '2026-11-12'),
    tx('Lunch', '2026-11-09'), tx('早餐', '2026-11-08'),
    tx('拍照打印', '2026-11-07'),
  ]

  it('输入 Sub 或带首尾空白的 sub 都推荐 Subway，忽略大小写', () => {
    for (const query of ['Sub', '  sub  ', 'WAY']) {
      const groups = suggestProjects(rows, query)
      expect(groups.matches.map(item => item.name)).toContain('Subway')
    }
    expect(suggestProjects(rows, '  sub  ').query).toBe('sub')
  })

  it('输入 Americano 能找到归并后的 Coffee，也能按“原项目”旧名搜索', () => {
    const byAlias = suggestProjects(rows, 'Americano')
    expect(byAlias.matches.map(item => item.name)).toEqual(['Coffee'])
    expect(byAlias.matches[0]).toMatchObject({ count: 2 })
    expect(suggestProjects(rows, '  AMERICANO ').matches.map(item => item.name)).toEqual(['Coffee'])
    expect(originalProjectAliases('原项目：Americano · 原项目：Latte')).toEqual(['Americano', 'Latte'])
  })

  it('支持按字符顺序的模糊匹配；没有命中时返回空，不阻止输入新项目', () => {
    expect(suggestProjects(rows, 'sbw').matches.map(item => item.name)).toContain('Subway')
    expect(suggestProjects(rows, '完全的新项目').matches).toEqual([])
    expect(suggestProjects(rows, '   ').matches).toEqual([])
  })

  it('不会把“午餐”与“Lunch”或“早餐”与“Breakfast”自动合并', () => {
    const both = [...rows, tx('午餐', '2026-11-13'), tx('Breakfast', '2026-11-14')]
    const names = buildProjectHistory(both).map(item => item.name)
    expect(names).toEqual(expect.arrayContaining(['Lunch', '午餐', '早餐', 'Breakfast']))
    expect(suggestProjects(both, '午餐').matches.map(item => item.name)).toEqual(['午餐'])
  })
})
