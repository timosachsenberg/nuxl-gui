import { describe, expect, it } from 'vitest'
import { isobaricChannels } from './isobaric'
import { cellsValid, defaultMatrix, isDefaultMatrix, matrixCells, matrixValue, parseCell, pasteCells, relativeToMainPeak, rowTooHigh } from './isobaric-matrix'

// TMTsixplex 90066, lot XH351170: -2 / -1 / +1 / +2 (the data sheet's monoisotopic 100 % between -1 and +1)
const LOT = ['0.0/0.0/8.3/0.3', '0.0/0.1/7.8/0.1', '0.0/1.3/5.7/0.1', '0.0/1.5/5.7/0.1', '0.0/3.1/3.6/0.0', '0.1/2.9/3.8/0.0']

describe('isotope correction matrix', () => {
  it('has the default of every method the app edits, one row per channel (OpenMS sources)', () => {
    for (const type of ['tmt6plex', 'tmt10plex', 'tmt11plex', 'tmt16plex', 'tmt18plex', 'itraq4plex', 'itraq8plex']) {
      const d = defaultMatrix(type)!
      expect(d.rows.length, type).toBe(isobaricChannels(type).length)
      for (const row of d.rows) expect(row.length, type).toBe(d.columns.length)
    }
    expect(defaultMatrix('tmt6plex')!.columns).toEqual(['-2', '-1', '+1', '+2'])
    expect(defaultMatrix('tmt6plex')!.rows[0]).toEqual(['0.0', '0.0', '8.6', '0.3'])
    expect(defaultMatrix('tmt16plex')!.columns).toHaveLength(8)
    // not edited here: with a deuterated part
    expect(defaultMatrix('tmt32plex')).toBeNull()
    expect(defaultMatrix('none')).toBeNull()
  })

  it('reads the option: empty is the default; rows that do not fit say why', () => {
    expect(matrixCells('tmt6plex', [])).toEqual(defaultMatrix('tmt6plex')!.rows)
    expect(matrixCells('tmt6plex', LOT)).toEqual(LOT.map((r) => r.split('/')))
    expect(matrixCells('tmt6plex', LOT.slice(1))).toBe('The matrix has 5 rows, the method 6 channels.')
    expect(matrixCells('tmt6plex', [...LOT.slice(1), '0/1/2'])).toBe('Row 6 of the matrix has 3 values, the method 4.')
    expect(matrixCells('tmt6plex', [...LOT.slice(1), '0/1/x/0'])).toBe("Row 6 of the matrix has 'x', not a percentage.")
    expect(matrixCells('tmt32plex', [])).toMatch(/no correction matrix/)
    expect(matrixCells('tmt6plex', [...LOT.slice(1), '60/60/0/0'])).toBe('The impurities of row 6 of the matrix sum to 100 % or more of the main peak.')
  })

  it('iTRAQ: a row of impurities over 100 % leaves its channel no share (OpenMS rejects it); exactly 100 % is a matrix', () => {
    expect(relativeToMainPeak('itraq4plex')).toBe(false)
    expect(rowTooHigh('itraq4plex', ['60', '60', '0', '0'])).toBe(true)
    expect(rowTooHigh('itraq4plex', ['33.3', '33.3', '33.4', '0'])).toBe(false) // 100 %, not exact in floating point
    expect(rowTooHigh('itraq4plex', ['NA', 'NA', '50', 'x'])).toBe(false)
    expect(matrixCells('itraq4plex', ['60/60/0/0', '0/1/5.9/0.2', '0/2/5.6/0.1', '0.1/3/4.5/0.1'])).toBe(
      'The impurities of row 1 of the matrix sum to more than 100 %.',
    )
  })

  it('TMT: impurities relative to the main peak (100 %); as large as it is an input error (OpenMS rejects it)', () => {
    expect(['tmt6plex', 'tmt10plex', 'tmt11plex', 'tmt16plex', 'tmt18plex'].every(relativeToMainPeak)).toBe(true)
    expect(rowTooHigh('tmt6plex', ['0', '0', '100', '0'])).toBe(true)
    expect(rowTooHigh('tmt6plex', ['0', '0', '83', '30'])).toBe(true) // 8.3/0.3 with a misplaced decimal point
    expect(rowTooHigh('tmt6plex', ['0', '0', '99.9', '0'])).toBe(false)
    expect(rowTooHigh('tmt6plex', ['33.3', '33.3', '33.4', '0'])).toBe(true) // exactly 100 (summed in OpenMS' order)
    const lot = LOT.map((r) => r.split('/'))
    expect(cellsValid('tmt6plex', lot)).toBe(true)
    expect(cellsValid('tmt6plex', [...lot.slice(1), ['0', '0', '100', '0']])).toBe(false)
    expect(cellsValid('tmt6plex', [...lot.slice(1), ['0', '1', 'x', '0']])).toBe(false)
  })

  it('writes the option: nothing for the default, else a row per channel', () => {
    const d = matrixCells('tmt6plex', []) as string[][]
    expect(matrixValue('tmt6plex', d)).toEqual([])
    expect(matrixValue('tmt6plex', d.map((r) => r.map((c) => (c === '0.0' ? '0' : c))))).toEqual([]) // the same numbers
    expect(matrixValue('tmt6plex', LOT.map((r) => r.split('/')))).toEqual(LOT.map((r) => r.split('/').map((c) => String(Number(c))).join('/')))
    // the NA cells of TMTpro stay NA
    const pro = (matrixCells('tmt16plex', []) as string[][]).map((r) => [...r])
    pro[0][5] = '9.5'
    expect(matrixValue('tmt16plex', pro)[0]).toBe('NA/NA/NA/NA/0.31/9.5/0.02/0.32')
    expect(isDefaultMatrix('tmt16plex', pro)).toBe(false)
  })

  it('reads a cell as a percentage', () => {
    expect([parseCell('8.3'), parseCell(' 0 '), parseCell('0,5'), parseCell('100')]).toEqual([8.3, 0, 0.5, 100])
    for (const bad of ['', '-1', '101', 'x', '1.2.3']) expect(parseCell(bad), bad).toBeNull()
  })

  it('pastes the rows of the lot’s data sheet: the mass tag, reporter and its m/z and the 100 % left out', () => {
    const sheet = [
      'TMT6-126\t126\t126.127726\t0.0\t0.0\t100%\t8.3\t0.3',
      'TMT6-127\t127N\t127.124761\t0.0\t0.1\t100%\t7.8\t0.1',
      'TMT6-128\t128C\t128.134436\t0.0\t1.3\t100%\t5.7\t0.1',
      'TMT6-129\t129N\t129.131471\t0.0\t1.5\t100%\t5.7\t0.1',
      'TMT6-130\t130C\t130.141145\t0.0\t3.1\t100%\t3.6\t0.0',
      'TMT6-131\t131\t131.138180\t0.1\t2.9\t100%\t3.8\t0.0',
    ].join('\n')
    const d = matrixCells('tmt6plex', []) as string[][]
    expect(pasteCells(d, 0, 0, sheet).map((r) => r.join('/'))).toEqual(LOT)
    // from a cell on: the cells to its right and below
    expect(pasteCells(d, 5, 2, '4.0 0.2')[5]).toEqual(['0.1', '2.9', '4.0', '0.2'])
    // nothing that fits: unchanged
    expect(pasteCells(d, 0, 0, 'abc')).toBe(d)
    // TMTpro: the NA cells are skipped
    const pro = matrixCells('tmt16plex', []) as string[][]
    expect(pasteCells(pro, 0, 0, '0.3 9.0 0.0 0.3')[0]).toEqual(['NA', 'NA', 'NA', 'NA', '0.3', '9.0', '0.0', '0.3'])
  })
})
