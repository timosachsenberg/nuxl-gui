// The cells of the roll-up of an isobaric quantification (results/quant.ts) in the Peptides and Proteins tables: per
// channel and plex the relative value, the summed normalized intensity (or S/N) or the raw one ("reporter:<key>"), and the
// quantified PSMs ("quantPsms"); and those of a label-free quantification (results/lfq.ts): per sample column the
// normalized or raw MS1 intensity ("lfq:<s>"), and the quantified precursor ions ("lfqIons"). What they show is the
// display setting `quantValues` (results/quant-values.ts); the tooltip has all of them. With the display setting
// `quantBars` each value has a bar beside it, scaled to the largest of its row and coloured by its condition
// (results/quant-bars.ts); without `quantNumbers` only the bar, in a narrow column (table-columns.ts).

import { displaySettings } from '$lib/format/settings.svelte'
import { formatCount, formatIntensity, formatQuantity, formatRelative } from '$lib/results/display'
import type { ResultModel } from '$lib/results/model'
import { lfqColumnOf, lfqOf } from '$lib/results/lfq'
import { quantityName, quantOf } from '$lib/results/quant'
import { barFraction, conditionColor, conditionOrder, rowMaxima } from '$lib/results/quant-bars'
import { rawOf } from '$lib/results/quant-values'
import { reporterChannelOf } from '$lib/results/reporters'
import type { CellDef } from './cells'
import type { CellBar } from './DataTable.svelte'

/** The cells of column `id` of the roll-up on `level`, or null for another column. */
export function quantCells(m: ResultModel, level: 'peptides' | 'proteins', id: string): CellDef | null {
  const lfq = lfqCells(m, level, id)
  if (lfq) return lfq
  const q = quantOf(m)
  if (!q) return null
  const r = level === 'peptides' ? q.peptide : q.protein
  if (id === 'quantPsms') return { cell: (k) => (r.psms[k] === 0 ? '–' : formatCount(r.psms[k])), placeholder: (k) => r.psms[k] === 0 }
  const key = reporterChannelOf(id)
  const col = key === null ? -1 : q.columns.findIndex((c) => c.key === key)
  if (col < 0) return null
  const n = q.columns.length
  const column = q.columns[col]
  const mode = displaySettings.quantValues
  const raw = rawOf(r.sum, q.factors)
  const shown = { relative: r.relative, normalized: r.sum, raw }[mode]
  const quantity = (x: number) => formatQuantity(x, q.quantity)
  const format = mode === 'relative' ? formatRelative : quantity
  const value = (k: number) => shown[k * n + col]
  const color = conditionColor(conditionOrder(q.channels.map((c) => c.condition)), column.condition)
  return {
    cell: (k) => format(value(k)),
    bar: barsOf(shown, n, col, color, column.reference),
    barOnly: displaySettings.quantBarsOnly,
    placeholder: (k) => value(k) !== value(k),
    cellTitle: (k) => {
      const name = `${column.label} (${q.channels[column.channel].channel})`
      const sum = r.sum[k * n + col]
      if (sum !== sum) return `${name}: no quantified PSM in this plex`
      const parts = [`${formatRelative(r.relative[k * n + col])} relative`]
      if (q.normalized) parts.push(`${quantity(sum)} normalized`)
      parts.push(`${quantity(raw[k * n + col])} raw${q.normalized ? '' : ' (not normalized)'}`)
      return `${name}: ${parts.join(' · ')} (the summed ${quantityName(q, true)})`
    },
  }
}

/** The cells of column `id` of the label-free roll-up on `level`, or null for another column. */
function lfqCells(m: ResultModel, level: 'peptides' | 'proteins', id: string): CellDef | null {
  const q = lfqOf(m)
  if (!q) return null
  const r = level === 'peptides' ? q.peptide : q.protein
  if (id === 'lfqIons') return { cell: (k) => (r.ions[k] === 0 ? '–' : formatCount(r.ions[k])), placeholder: (k) => r.ions[k] === 0 }
  const s = lfqColumnOf(id)
  if (s < 0 || s >= m.samples.length) return null
  const nS = m.samples.length
  const raw = rawOf(r.intensity, q.factors)
  const shown = displaySettings.quantValues === 'raw' ? raw : r.intensity
  const value = (k: number) => shown[k * nS + s]
  const factor = q.factors[s]
  const color = conditionColor(conditionOrder(m.samples.map((x) => x.condition)), m.samples[s].condition)
  return {
    cell: (k) => formatIntensity(value(k)),
    bar: barsOf(shown, nS, s, color),
    barOnly: displaySettings.quantBarsOnly,
    placeholder: (k) => value(k) !== value(k),
    cellTitle: (k) => {
      const normalized = r.intensity[k * nS + s]
      if (normalized !== normalized) return `${m.samples[s].label}: no quantified precursor ion`
      return factor !== 1
        ? `${m.samples[s].label}: ${formatIntensity(normalized)} normalized (× ${factor.toFixed(2)}) · ${formatIntensity(raw[k * nS + s])} raw`
        : `${m.samples[s].label}: ${formatIntensity(normalized)}`
    },
  }
}

/**
 * The bars of column `col` of `values` (rows × `columns`): each value as a share of its row's largest; undefined
 * without the display setting `quantBars` (read here, so that a table's columns follow it).
 */
function barsOf(values: Float64Array, columns: number, col: number, color: string, faint = false): ((k: number) => CellBar | null) | undefined {
  if (!displaySettings.quantBars) return undefined
  const max = rowMaxima(values, columns)
  return (k) => {
    const fraction = barFraction(values[k * columns + col], max[k])
    return fraction === null ? null : { fraction, color, faint }
  }
}
