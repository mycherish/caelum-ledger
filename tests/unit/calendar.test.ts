import { describe, expect, it } from 'vitest'
import { calendarGrid, dailyLedger, dayAmount, offsetDay } from '../../src/domain/calendar'

describe('首页只读月历', () => {
  it('周一起始，跨年可逆，四周、闰月、六周不截断', () => {
    const week = calendarGrid('2026-12', '2026-12-31', false)
    expect(week[0]).toBe('2026-12-28')
    expect(week[6]).toBe('2027-01-03')
    expect(offsetDay(offsetDay(week[0], 7), -7)).toBe(week[0])
    expect(calendarGrid('2021-02', '', true)).toHaveLength(28)
    expect(calendarGrid('2024-02', '', true)).toContain('2024-02-29')
    expect(calendarGrid('2026-03', '', true)).toHaveLength(42)
  })

  it('按到账日展示退款，本金可见但不增加支出和热度', () => {
    const date = '2027-01-02'
    const map = dailyLedger([
      { date: '2026-12-31', amount: 50000, type: 'expense' },
      { date, amount: 20000, type: 'refund' },
      { date, amount: 80000, type: 'expense', loanPrincipal: { movement: 'lend-principal' } },
    ])
    expect(map.get('2026-12-31')).toMatchObject({ heat: 2, gross: 50000 })
    expect(map.get(date)).toMatchObject({ gross: 0, heat: 0, refunded: 20000, balance: 20000 })
    expect(map.get(date)?.items).toHaveLength(2)
    expect(dayAmount(8750)).toBe('87.5')
    expect(dayAmount(0)).toBe('–')
  })
})
