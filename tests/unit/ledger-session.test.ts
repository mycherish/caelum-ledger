import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { createLedgerSession, newEntryDate, useMonthFields } from '../../src/composables/useLedgerSession'

describe('账本会话', () => {
  it('选日只接受有效且不晚于今天的本地日期', () => {
    expect(newEntryDate('2024-02-29', '2026-01-01')).toBe('2024-02-29')
    for (const date of ['', '2025-02-29', '2026-01-02']) {
      expect(newEntryDate(date, '2026-01-01')).toBe('2026-01-01')
    }
  })

  it('跨年往返保留各月筛选，恢复备份清空旧位置和筛选但保留遮罩', () => {
    const session = createLedgerSession()
    const month = ref('2026-12')
    const field = useMonthFields(session, month)
    const day = field('selectedDate')
    const project = field('projectQuery')
    day.value = '2026-12-30'
    month.value = '2027-01'
    expect(day.value).toBe('')
    project.value = '旅行'
    month.value = '2026-12'
    expect(day.value).toBe('2026-12-30')
    expect(project.value).toBe('')
    session.hidden.value = true
    session.positions.set('ledger', { top: 180 })
    session.reset()
    expect(session.positions.size).toBe(0)
    expect(day.value).toBe('')
    month.value = '2027-01'
    expect(project.value).toBe('')
    expect(session.hidden.value).toBe(true)
  })
})
