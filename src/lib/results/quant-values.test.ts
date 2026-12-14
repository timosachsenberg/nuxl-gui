import { describe, expect, it } from 'vitest'
import { quantSortKey, rawOf } from './quant-values'

describe('rawOf', () => {
  it('divides each value by its column factor', () => {
    const values = Float64Array.from([2, 9, NaN, 3])
    expect(Array.from(rawOf(values, Float64Array.from([2, 3])))).toEqual([1, 3, NaN, 1])
  })

  it('computes once per array', () => {
    const values = Float64Array.from([1])
    const factors = Float64Array.from([1])
    expect(rawOf(values, factors)).toBe(rawOf(values, factors))
  })
})

describe('quantSortKey', () => {
  it('sorts the reporter columns by what they show', () => {
    expect(quantSortKey('reporter:2/127N', 'relative')).toBe('reporter:2/127N')
    expect(quantSortKey('reporter:2/127N', 'normalized')).toBe('reporterSum:2/127N')
    expect(quantSortKey('reporterSum:127N', 'raw')).toBe('reporterRaw:127N')
    expect(quantSortKey('reporterRaw:127N', 'relative')).toBe('reporter:127N')
  })

  it('sorts the MS1 intensities normalized, also for relative, or raw', () => {
    expect(quantSortKey('lfq:3', 'relative')).toBe('lfq:3')
    expect(quantSortKey('lfq:3', 'normalized')).toBe('lfq:3')
    expect(quantSortKey('lfq:3', 'raw')).toBe('lfqRaw:3')
    expect(quantSortKey('lfqRaw:3', 'normalized')).toBe('lfq:3')
  })

  it('leaves other keys', () => {
    expect(quantSortKey('reporterPurity', 'raw')).toBe('reporterPurity')
    expect(quantSortKey('lfqIons', 'raw')).toBe('lfqIons')
    expect(quantSortKey('psms', 'raw')).toBe('psms')
  })
})
