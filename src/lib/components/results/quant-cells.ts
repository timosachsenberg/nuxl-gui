// The cells of the roll-up of an isobaric quantification (results/quant.ts) in the Peptides and Proteins tables: per
// channel and plex the relative value ("reporter:<key>"), and the quantified PSMs ("quantPsms").

import { formatCount, formatIntensity, formatRelative } from '$lib/results/display'
import type { ResultModel } from '$lib/results/model'
import { quantOf } from '$lib/results/quant'
import { reporterChannelOf } from '$lib/results/reporters'
import type { CellDef } from './cells'

/** The cells of column `id` of the roll-up on `level`, or null for another column. */
export function quantCells(m: ResultModel, level: 'peptides' | 'proteins', id: string): CellDef | null {
  const q = quantOf(m)
  if (!q) return null
  const r = level === 'peptides' ? q.peptide : q.protein
  if (id === 'quantPsms') return { cell: (k) => (r.psms[k] === 0 ? '–' : formatCount(r.psms[k])), placeholder: (k) => r.psms[k] === 0 }
  const key = reporterChannelOf(id)
  const col = key === null ? -1 : q.columns.findIndex((c) => c.key === key)
  if (col < 0) return null
  const n = q.columns.length
  const column = q.columns[col]
  const value = (k: number) => r.relative[k * n + col]
  return {
    cell: (k) => formatRelative(value(k)),
    placeholder: (k) => value(k) !== value(k),
    cellTitle: (k) => {
      const sum = r.sum[k * n + col]
      if (sum !== sum) return `${column.label} (${q.channels[column.channel].channel}): no quantified PSM in this plex`
      return `${column.label} (${q.channels[column.channel].channel}): ${formatIntensity(sum)}, the summed ${q.normalized ? 'normalized ' : ''}intensity`
    },
  }
}
