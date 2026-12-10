import { describe, expect, it } from 'vitest'
import { formatFen, parseYuan } from '../../src/domain/money'
describe('money helpers', () => {
  it('converts yuan to integer fen', () => { expect(parseYuan('12.50')).toBe(1250); expect(parseYuan('0.01')).toBe(1) })
  it('rejects invalid precision and values', () => { expect(parseYuan('1.234')).toBeNull(); expect(parseYuan('-1')).toBeNull() })
  it('formats fen', () => { expect(formatFen(1234)).toBe('12.34') })
})
