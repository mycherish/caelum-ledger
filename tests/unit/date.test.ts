import { describe, expect, it } from 'vitest'
import { isFutureLocalDate, isValidLocalDate, localDate, monthKey } from '../../src/domain/date'

describe('date helpers', () => {
  it('formats local calendar dates', () => {
    expect(localDate(new Date(2026, 11, 9))).toBe('2026-12-09')
    expect(monthKey('2026-12-09')).toBe('2026-12')
  })
  it('validates real calendar dates', () => {
    expect(isValidLocalDate('2026-12-10')).toBe(true)
    expect(isValidLocalDate('2024-02-29')).toBe(true)
    expect(isValidLocalDate('2026-02-29')).toBe(false)
    expect(isValidLocalDate('2026-13-01')).toBe(false)
    expect(isValidLocalDate('2026-1-1')).toBe(false)
  })
  it('detects future dates using local date strings', () => {
    expect(isFutureLocalDate('2026-12-11', '2026-12-10')).toBe(true)
    expect(isFutureLocalDate('2026-12-10', '2026-12-10')).toBe(false)
    expect(isFutureLocalDate('2026-12-09', '2026-12-10')).toBe(false)
  })
})
