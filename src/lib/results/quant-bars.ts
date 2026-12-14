// The bars under the quantities of the Peptides and Proteins tables (components/results/quant-cells.ts): per row, each
// value as a share of the row's largest, so that a row shows at a glance how its peptide or protein differs between
// the channels or samples. Coloured by the column's condition, in the series colours of the conditions' fixed order
// (as the reporter ion bars of the PSM view); grey without one, and beyond the eighth condition.

const maxima = new WeakMap<Float64Array, Float64Array>()

/**
 * Per row of `values` (rows × `columns`, row-major): its largest value above 0; NaN for a row without one. Computed
 * once per array (a roll-up's arrays are made once per model).
 */
export function rowMaxima(values: Float64Array, columns: number): Float64Array {
  let max = maxima.get(values)
  if (max) return max
  const rows = columns > 0 ? Math.floor(values.length / columns) : 0
  max = new Float64Array(rows).fill(NaN)
  for (let r = 0; r < rows; r++) {
    let m = 0
    for (let c = 0; c < columns; c++) {
      const v = values[r * columns + c]
      if (v > m) m = v
    }
    if (m > 0) max[r] = m
  }
  maxima.set(values, max)
  return max
}

/** The share of `value` in `max` (0..1), or null where there is no bar: no value, or nothing above 0. */
export function barFraction(value: number, max: number): number | null {
  if (!(value > 0) || !(max > 0)) return null
  return Math.min(1, value / max)
}

/** The bar colour of `condition` among `conditions` (in their fixed order): a series colour, else neutral grey. */
export function conditionColor(conditions: readonly string[], condition: string | null | undefined): string {
  const i = condition ? conditions.indexOf(condition) : -1
  return i >= 0 && i < 8 ? `var(--series-${i + 1})` : 'var(--plot-neutral)'
}

/** The distinct conditions of `items`, in the order they first appear (null: none). */
export function conditionOrder(items: Iterable<string | null | undefined>): string[] {
  const seen: string[] = []
  for (const c of items) if (c && !seen.includes(c)) seen.push(c)
  return seen
}
