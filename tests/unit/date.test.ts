import { describe, expect, it } from 'vitest'
import {
  currentMonthKey,
  isFutureLocalDate,
  isValidLocalDate,
  localDate,
  monthKey,
  shiftMonthKey,
} from '../../src/domain/date'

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
  it('shifts month keys across year boundaries', () => {
    expect(shiftMonthKey('2026-12', 1)).toBe('2027-01')
    expect(shiftMonthKey('2026-01', -1)).toBe('2025-12')
    expect(shiftMonthKey('2026-06', 0)).toBe('2026-06')
    expect(shiftMonthKey('2026-06', 12)).toBe('2027-06')
    expect(shiftMonthKey('2026-03', -14)).toBe('2025-01')
    expect(shiftMonthKey('2024-02', 1)).toBe('2024-03')
    // 月底不钉住：只按「月」偏移，不受当月天数影响
    expect(shiftMonthKey('2026-01', 1)).toBe('2026-02')
  })
  it('rejects malformed month keys', () => {
    expect(() => shiftMonthKey('2026-1', 0)).toThrow()
    expect(() => shiftMonthKey('2026-13', 0)).toThrow()
    expect(() => shiftMonthKey('', 0)).toThrow()
  })
  it('derives the current month key from a local date', () => {
    expect(currentMonthKey('2026-12-09')).toBe('2026-12')
    expect(currentMonthKey('2027-01-01')).toBe('2027-01')
  })
})
