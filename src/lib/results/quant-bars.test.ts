import { describe, expect, it } from 'vitest'
import { barFraction, conditionColor, conditionOrder, rowMaxima } from './quant-bars'

describe('rowMaxima', () => {
  it('takes the largest value above 0 of each row, NaN for a row without one', () => {
    const values = Float64Array.from([1, 4, NaN, NaN, NaN, NaN, 0, 2, 0.5])
    const max = rowMaxima(values, 3)
    expect(Array.from(max)).toEqual([4, NaN, 2])
  })

  it('computes once per array', () => {
    const values = Float64Array.from([1, 2])
    expect(rowMaxima(values, 2)).toBe(rowMaxima(values, 2))
  })

  it('has no rows without columns', () => {
    expect(rowMaxima(new Float64Array(0), 0).length).toBe(0)
  })
})

describe('barFraction', () => {
  it('is the share of the row maximum', () => {
    expect(barFraction(2, 4)).toBe(0.5)
    expect(barFraction(4, 4)).toBe(1)
  })

  it('is null for a missing value, zero or no maximum', () => {
    expect(barFraction(NaN, 4)).toBeNull()
    expect(barFraction(0, 4)).toBeNull()
    expect(barFraction(2, NaN)).toBeNull()
  })
})

describe('conditionColor', () => {
  const conditions = conditionOrder(['ctrl', null, 'EGF', 'ctrl'])

  it('orders the conditions by first appearance', () => {
    expect(conditions).toEqual(['ctrl', 'EGF'])
  })

  it('gives each condition its series colour, grey without one', () => {
    expect(conditionColor(conditions, 'ctrl')).toBe('var(--series-1)')
    expect(conditionColor(conditions, 'EGF')).toBe('var(--series-2)')
    expect(conditionColor(conditions, null)).toBe('var(--plot-neutral)')
  })

  it('is grey beyond the eighth condition', () => {
    const many = Array.from({ length: 9 }, (_, i) => `c${i}`)
    expect(conditionColor(many, 'c7')).toBe('var(--series-8)')
    expect(conditionColor(many, 'c8')).toBe('var(--plot-neutral)')
  })
})
