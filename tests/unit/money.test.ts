import { describe, expect, it } from 'vitest'
import { applyAmountKey, formatFen, formatFenInput, isValidAmountFen, parseYuan } from '../../src/domain/money'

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
  it('formats fen back to keypad input without floating point math', () => {
    expect(formatFenInput(1250)).toBe('12.50')
    expect(formatFenInput(1200)).toBe('12')
    expect(formatFenInput(5)).toBe('0.05')
  })
})

describe('amount keypad', () => {
  it('appends digits and handles leading zero', () => {
    expect(applyAmountKey('', '1')).toBe('1')
    expect(applyAmountKey('1', '2')).toBe('12')
    expect(applyAmountKey('', '0')).toBe('0')
    expect(applyAmountKey('0', '5')).toBe('5')
    expect(applyAmountKey('0', '0')).toBe('0')
  })
  it('allows at most two decimals and one dot', () => {
    expect(applyAmountKey('', '.')).toBe('0.')
    expect(applyAmountKey('12.', '5')).toBe('12.5')
    expect(applyAmountKey('12.5', '0')).toBe('12.50')
    expect(applyAmountKey('12.50', '1')).toBe('12.50')
    expect(applyAmountKey('12', '.')).toBe('12.')
    expect(applyAmountKey('12.3', '.')).toBe('12.3')
  })
  it('supports delete, clear and limits integer digits', () => {
    expect(applyAmountKey('12.5', 'del')).toBe('12.')
    expect(applyAmountKey('12', 'clear')).toBe('')
    expect(applyAmountKey('123456789', '1')).toBe('123456789')
    expect(applyAmountKey('1.2', 'del')).toBe('1.')
  })
})
