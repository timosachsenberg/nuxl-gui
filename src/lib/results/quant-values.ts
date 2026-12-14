// What the quantities of the Peptides and Proteins tables show (the display setting `quantValues`): an isobaric
// quantification's reporter ions relative to the reference (default), their summed normalized intensities or the raw
// ones; a label-free quantification's normalized MS1 intensities (default) or the raw ones. Raw is a value before the
// normalization: its column's factor divided out (every PSM of a column, and so every sum of them, has the same one).
// The columns keep their ids ("reporter:<key>", "lfq:<s>"); what they sort by follows the setting (`quantSortKey`).

import type { QuantValues } from '$lib/format/settings.svelte'

const raws = new WeakMap<Float64Array, Float64Array>()

/**
 * The raw values of `values` (rows × `columns`, row-major, normalized with `factors` per column): each divided by its
 * column's factor. Computed once per array.
 */
export function rawOf(values: Float64Array, factors: Float64Array): Float64Array {
  let raw = raws.get(values)
  if (raw) return raw
  const n = factors.length
  raw = new Float64Array(values.length)
  for (let x = 0; x < values.length; x++) raw[x] = values[x] / factors[x % n]
  raws.set(values, raw)
  return raw
}

/**
 * The sort key of a quantity column on the Peptides and Proteins levels for `mode`: "reporter:<key>" (relative),
 * "reporterSum:<key>" (normalized) or "reporterRaw:<key>"; "lfq:<s>" (normalized, also for relative) or "lfqRaw:<s>".
 * Any other key as it is.
 */
export function quantSortKey(key: string, mode: QuantValues): string {
  const reporter = /^reporter(?:Sum|Raw)?:(.+)$/.exec(key)
  if (reporter) return `${{ relative: 'reporter', normalized: 'reporterSum', raw: 'reporterRaw' }[mode]}:${reporter[1]}`
  const lfq = /^lfq(?:Raw)?:(\d+)$/.exec(key)
  if (lfq) return `${mode === 'raw' ? 'lfqRaw' : 'lfq'}:${lfq[1]}`
  return key
}
