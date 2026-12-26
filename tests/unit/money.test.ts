import { describe, expect, it } from 'vitest'
import { formatFen, formatFenInput, isValidAmountFen, normalizeAmountInput, parseYuan } from '../../src/domain/money'

describe('money helpers', () => {
  it('converts yuan to integer fen', () => {
    expect(parseYuan('12.50')).toBe(1250)
    expect(parseYuan('0.01')).toBe(1)
    expect(parseYuan('100')).toBe(10000)
    expect(parseYuan('12.5')).toBe(1250)
  })
  it('rejects invalid precision and values', () => {
    expect(parseYuan('1.234')).toBeNull()
    expect(parseYuan('-1')).toBeNull()
    expect(parseYuan('')).toBeNull()
    expect(parseYuan('abc')).toBeNull()
    expect(parseYuan('1,000')).toBeNull()
    expect(parseYuan('1000000000')).toBeNull()
  })
  it('parses zero but treats it as invalid for saving', () => {
    expect(parseYuan('0')).toBe(0)
    expect(isValidAmountFen(0)).toBe(false)
    expect(isValidAmountFen(parseYuan('0.01'))).toBe(true)
    expect(isValidAmountFen(null)).toBe(false)
  })
  it('formats fen', () => {
    expect(formatFen(1234)).toBe('12.34')
    expect(formatFen(0)).toBe('0.00')
  })
  it('formats fen back to native input without floating point math', () => {
    expect(formatFenInput(1250)).toBe('12.50')
    expect(formatFenInput(1200)).toBe('12')
    expect(formatFenInput(5)).toBe('0.05')
  })
})

describe('native decimal amount input', () => {
  it('keeps digits, handles leading zero and limits the integer part to 9 digits', () => {
    expect(normalizeAmountInput('')).toBe('')
    expect(normalizeAmountInput('1')).toBe('1')
    expect(normalizeAmountInput('12')).toBe('12')
    expect(normalizeAmountInput('0')).toBe('0')
    expect(normalizeAmountInput('05')).toBe('5')
    expect(normalizeAmountInput('000')).toBe('0')
    expect(normalizeAmountInput('123456789')).toBe('123456789')
    expect(normalizeAmountInput('1234567890')).toBe('123456789')
    expect(normalizeAmountInput('0000000001')).toBe('1')
  })
  it('accepts dot and locale decimal separators, and prefixes a leading decimal with zero', () => {
    expect(normalizeAmountInput('.')).toBe('0.')
    expect(normalizeAmountInput(',')).toBe('0.')
    expect(normalizeAmountInput('.5')).toBe('0.5')
    expect(normalizeAmountInput(',5')).toBe('0.5')
    expect(normalizeAmountInput('12.')).toBe('12.')
    expect(normalizeAmountInput('12,5')).toBe('12.5')
    expect(normalizeAmountInput('12，5')).toBe('12.5')
    expect(normalizeAmountInput('12。5')).toBe('12.5')
    expect(normalizeAmountInput('12、5')).toBe('12.5')
    expect(normalizeAmountInput('１２，５')).toBe('12.5')
  })
  it('limits two fraction digits and ignores extra separators as grouping', () => {
    expect(normalizeAmountInput('12.345')).toBe('12.34')
    expect(normalizeAmountInput('12,345')).toBe('12.34')
    expect(normalizeAmountInput('12.34.56')).toBe('1234.56')
    expect(normalizeAmountInput('1,234.56')).toBe('1234.56')
    expect(normalizeAmountInput('1.234,56')).toBe('1234.56')
  })
  it('strips non-numeric characters while preserving a valid decimal prefix', () => {
    expect(normalizeAmountInput('abc')).toBe('')
    expect(normalizeAmountInput('-12.3')).toBe('12.3')
    expect(normalizeAmountInput('1 2 3')).toBe('123')
    expect(normalizeAmountInput('12..3')).toBe('12.3')
  })
  it('still feeds the existing integer-fen parser and precision rules', () => {
    expect(parseYuan(normalizeAmountInput('12,5'))).toBe(1250)
    expect(parseYuan(normalizeAmountInput('12.345'))).toBe(1234)
    expect(isValidAmountFen(parseYuan(normalizeAmountInput('.01')))).toBe(true)
    expect(isValidAmountFen(parseYuan(normalizeAmountInput('0')))).toBe(false)
  })
})
