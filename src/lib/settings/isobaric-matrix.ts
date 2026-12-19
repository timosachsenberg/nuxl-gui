// The isotope correction matrix of an isobaric quantification (OpenNuXL's `isobaric:correction_matrix`): one row per
// channel, in the order of the channels, each the impurities of its reagent in percent at the method's offsets
// ('<-2>/<-1>/<+1>/<+2>' for TMT 6/10/11-plex and iTRAQ, eight 13C/15N offsets for TMTpro 16/18-plex), as on the data
// sheet of the reagent lot. Empty: the method's default (the lot OpenMS has, isobaric-matrices.json, generated from the
// OpenMS sources by scripts/isobaric-matrices.mjs). TMTpro 32-plex and 35-plex, whose matrix has a deuterated part, are
// not edited here. Pure functions, no UI.

import MATRICES from './isobaric-matrices.json'

/** OpenNuXL's option. */
export const CORRECTION_MATRIX = 'isobaric:correction_matrix'

/** The cells of a matrix: per channel the impurities at the method's offsets ('8.3', 'NA': none possible). */
export type MatrixCells = string[][]

/** The default matrix of a method: the names of its offsets ('-2', '+1', '-C13') and its cells. */
export type DefaultMatrix = { columns: readonly string[]; rows: readonly (readonly string[])[] }

const DEFAULTS = MATRICES as Readonly<Record<string, DefaultMatrix>>

/** The default matrix of `type` (null: none, or one the app does not edit, TMTpro 32/35-plex). */
export function defaultMatrix(type: string): DefaultMatrix | null {
  return DEFAULTS[type] ?? null
}

/** A cell that is not possible for the reagent (OpenMS' 'NA', '-1'): it stays as it is. */
export const isNA = (cell: string) => /^(na|-1)$/i.test(cell.trim())

/** The text of a cell as a percentage from 0 to 100 (',' as the decimal mark too); null if not one. */
export function parseCell(text: string): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null
  const v = Number(t)
  return v <= 100 ? v : null
}

/**
 * The cells of the option's value `rows` for `type` ('0.0/0.0/8.3/0.3', ...): the default's for an empty value;
 * a string saying what is wrong when the rows do not fit the method (their number, their cells).
 */
export function matrixCells(type: string, rows: readonly string[]): MatrixCells | string {
  const d = defaultMatrix(type)
  if (!d) return 'The app has no correction matrix of this method.'
  if (rows.length === 0) return d.rows.map((r) => [...r])
  if (rows.length !== d.rows.length) return `The matrix has ${rows.length} rows, the method ${d.rows.length} channels.`
  const cells = rows.map((r) => r.split('/').map((c) => c.trim()))
  for (const [i, row] of cells.entries()) {
    if (row.length !== d.columns.length) return `Row ${i + 1} of the matrix has ${row.length} values, the method ${d.columns.length}.`
    for (const c of row) if (!isNA(c) && parseCell(c) === null) return `Row ${i + 1} of the matrix has '${c}', not a percentage.`
    if (rowTooHigh(type, row)) return `The impurities of row ${i + 1} of the matrix ${tooHighText(type)}.`
  }
  return cells
}

/**
 * Whether the data sheets of `type` give the impurities relative to the label's main peak, which they list as 100 %
 * (TMT, Thermo), rather than as shares of all ions of the label, a row summing to 100 % with the main peak (iTRAQ,
 * SCIEX). OpenMS reads the matrix that way: for TMT the label keeps 100 / (100 + sum) of its ions.
 */
export const relativeToMainPeak = (type: string) => type.startsWith('tmt')

/**
 * Whether the impurities of a row are more than OpenMS takes (NA cells and cells that are no percentage count 0):
 * for TMT 100 % or more, impurities as large as the main peak, the label's largest by definition (e.g. a misplaced
 * decimal point); for iTRAQ more than 100 %, leaving no share for its own channel (exactly 100 % it takes, with the same
 * tolerance for the sum).
 */
export function rowTooHigh(type: string, row: readonly string[]): boolean {
  const sum = row.reduce((s, c) => s + (isNA(c) ? 0 : (parseCell(c) ?? 0)), 0)
  return relativeToMainPeak(type) ? sum >= 100 : sum > 100 + 1e-9
}

/** What is wrong with a row that rowTooHigh() refuses, after "the impurities ...". */
export function tooHighText(type: string): string {
  return relativeToMainPeak(type) ? 'sum to 100 % or more of the main peak' : 'sum to more than 100 %'
}

/** Whether `cells` make a matrix of `type` that OpenNuXL takes: every cell a percentage (or NA), no row too high. */
export function cellsValid(type: string, cells: MatrixCells): boolean {
  return cells.every((row) => row.every((c) => isNA(c) || parseCell(c) !== null) && !rowTooHigh(type, row))
}

/** Whether `cells` are the default matrix of `type` (the same numbers). */
export function isDefaultMatrix(type: string, cells: MatrixCells): boolean {
  const d = defaultMatrix(type)
  return (
    d !== null &&
    d.rows.length === cells.length &&
    d.rows.every((row, i) => row.length === cells[i].length && row.every((c, j) => sameCell(c, cells[i][j])))
  )
}

const sameCell = (a: string, b: string) => (isNA(a) || isNA(b) ? isNA(a) && isNA(b) : parseCell(a) === parseCell(b))

/** The option's value of `cells`: [] for the default matrix (OpenNuXL's own), else one 'a/b/c/d' row per channel. */
export function matrixValue(type: string, cells: MatrixCells): string[] {
  if (isDefaultMatrix(type, cells)) return []
  return cells.map((row) => row.map((c) => (isNA(c) ? 'NA' : String(parseCell(c) ?? 0))).join('/'))
}

/**
 * Fills `cells` from text pasted at row `row`, column `column` (e.g. a block copied from the lot's data sheet or a
 * spreadsheet): lines are rows, tabs or spaces separate the values; a value with '%' (the data sheet's monoisotopic
 * "100%") and anything that is not a number are left out; the 'NA' cells of the method are skipped. Returns the new
 * cells (`cells` itself if nothing fits).
 */
export function pasteCells(cells: MatrixCells, row: number, column: number, text: string): MatrixCells {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
  const next = cells.map((r) => [...r])
  let changed = false
  lines.forEach((line, k) => {
    const r = row + k
    if (r >= next.length) return
    const values = line
      .split(/[\t ]+/)
      .filter((t) => t !== '' && !t.includes('%'))
      .filter((t) => parseCell(t) !== null)
    let c = column
    for (const v of values) {
      while (c < next[r].length && isNA(next[r][c])) c++
      if (c >= next[r].length) break
      next[r][c++] = v.replace(',', '.')
      changed = true
    }
  })
  return changed ? next : cells
}
