// The roll-up of a label-free (MS1) quantification: OpenNuXL's `lfq:enabled` quantifies the precursor ions of its PSMs
// in the MS1 spectra of each run (FeatureFinderIdentification) and gives each PSM mapped to the feature of its
// precursor the feature's intensity ('lfq_intensity', `psms.xl.lfqIntensity`); this sums them up to peptides, proteins
// and cross-linked sites per sample.
//
// - Counted PSMs: targets within the search's cutoffs with an intensity.
// - Features: the PSMs of one feature of a run ('lfq_feature') share its intensity, counted once. Adducts of the same
//   sum formula (e.g. U-H2O and C-NH3) are one precursor ion with one feature, though rows of their own in the peptide
//   table: a cross-linked site with both counts it once. A precursor ion with several features in a run (e.g. in two
//   FAIMS CV groups, isomers eluting apart) counts each. Without 'lfq_feature' (an older OpenNuXL) a peptide row's
//   charge in a file stands for one feature (the largest intensity of its PSMs). The "precursor ions" counted below are
//   these features.
// - Samples: the columns of the per-sample counts (`ResultModel.samples`): a column sums its fractions; the technical
//   replicates merged into a column are averaged (those with a value).
// - Normalization: per column the median log2 intensity of the peptides without cross-link and contaminant is brought
//   to the mean of the columns' medians. Cross-links are few and change with the binding, so they do not normalize.
// - Roll-up: per peptide row its precursor ions (charges); per protein its peptides without cross-link (each once: the
//   protein's amount); per cross-linked site its localized PSMs' precursor ions. No intensity: NaN (a missing value;
//   there is no match between runs).
// Computed once per model.

import { psmPasses, type ResultModel } from './model'

/** The UserParam of the MS1 intensity of a PSM's precursor. */
export const LFQ_INTENSITY = 'lfq_intensity'

/** The UserParam of the feature of the intensity (its number in the run). */
export const LFQ_FEATURE = 'lfq_feature'

/** The pseudo-id of the Columns menu that hides all per-sample MS1 intensity columns. */
export const lfqColumn = 'lfq'

/** The column id of the MS1 intensity of sample column `s`. */
export function lfqId(s: number): string {
  return `lfq:${s}`
}

/** The sample column of a column id "lfq:<s>", or -1. */
export function lfqColumnOf(id: string): number {
  const match = /^lfq:(\d+)$/.exec(id)
  return match ? Number(match[1]) : -1
}

/** Intensities per row and sample column. */
export type LfqRollup = {
  /** rows × columns (`ResultModel.samples`): the normalized intensity; NaN: none */
  intensity: Float64Array
  /** Per row: its precursor ions with an intensity (over all files). */
  ions: Uint32Array
}

export type Lfq = {
  /** Per PSM row: 1 if it counts (a target within the cutoffs with an intensity). */
  counted: Uint8Array
  /** The PSMs that count. */
  quantified: number
  /** Per sample column: the factor of the normalization (1: none). */
  factors: Float64Array
  /** The peptides the normalization is based on (without cross-link and contaminant, with an intensity). */
  normalizedBy: number
  peptide: LfqRollup
  protein: LfqRollup
}

const cache = new WeakMap<ResultModel, Lfq | null>()

/** The label-free roll-up of `m`; null if its search did not quantify. */
export function lfqOf(m: ResultModel): Lfq | null {
  let q = cache.get(m)
  if (q === undefined) cache.set(m, (q = m.tables.psms.xl.lfq ? buildLfq(m) : null))
  return q
}

/** The MS1 intensity of PSM row `i` if it counts, else NaN. */
function countedIntensity(m: ResultModel, counted: Uint8Array, i: number): number {
  return counted[i] ? m.tables.psms.xl.lfqIntensity[i] : NaN
}

/**
 * The feature of PSM row `i` in its file: OpenNuXL's ('lfq_feature'), else (an older OpenNuXL) its peptide row and
 * charge.
 */
function featureOf(m: ResultModel, i: number): string {
  const ps = m.tables.psms
  const feature = ps.xl.lfqFeature[i]
  return feature >= 0 ? `f${feature}` : `p${ps.peptide[i]}/${ps.charge[i]}`
}

/**
 * The raw (not normalized) intensities of the rows of `pairs` (row, PSM row) per sample column: per row the precursor
 * ions of its PSMs (their features: featureOf(), file) once, summed per measurement (the fractions), averaged over the measurements
 * (technical replicates) of a column.
 */
function rawRollup(m: ResultModel, counted: Uint8Array, rows: number, pairs: (add: (row: number, i: number) => void) => void): LfqRollup {
  const ps = m.tables.psms
  const nCol = m.samples.length
  const ions = new Map<string, number>() // row, file, feature -> intensity
  const ionColumn = new Map<string, number>()
  pairs((row, i) => {
    const v = countedIntensity(m, counted, i)
    if (!(v > 0)) return
    const key = `${row}\u0000${ps.file[i]}\u0000${featureOf(m, i)}`
    const known = ions.get(key)
    if (known === undefined) ionColumn.set(key, m.psmSample[i])
    if (known === undefined || v > known) ions.set(key, v)
  })
  // per row, column and measurement (technical replicate) the summed ions
  const measurements = new Map<string, number>()
  const ionCount = new Uint32Array(rows)
  for (const [key, v] of ions) {
    const parts = key.split('\u0000')
    const row = Number(parts[0])
    const file = Number(parts[1])
    ionCount[row]++
    const mkey = `${row}\u0000${ionColumn.get(key)}\u0000${m.design.rows[file]?.techReplicate ?? file}`
    measurements.set(mkey, (measurements.get(mkey) ?? 0) + v)
  }
  const sum = new Float64Array(rows * nCol)
  const n = new Uint16Array(rows * nCol)
  for (const [key, v] of measurements) {
    const [row, col] = key.split('\u0000').map(Number)
    sum[row * nCol + col] += v
    n[row * nCol + col]++
  }
  const intensity = new Float64Array(rows * nCol).fill(NaN)
  for (let x = 0; x < sum.length; x++) if (n[x] > 0) intensity[x] = sum[x] / n[x]
  return { intensity, ions: ionCount }
}

function median(values: number[]): number {
  if (values.length === 0) return NaN
  const s = [...values].sort((a, b) => a - b)
  const mid = s.length >> 1
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function scale(r: LfqRollup, factors: Float64Array): LfqRollup {
  const nCol = factors.length
  for (let x = 0; x < r.intensity.length; x++) r.intensity[x] *= factors[x % nCol]
  return r
}

function buildLfq(m: ResultModel): Lfq {
  const ps = m.tables.psms
  const nCol = m.samples.length
  const limits = { peptide: m.psmFdr, xl: m.xlFdr }
  const counted = new Uint8Array(ps.count)
  let quantified = 0
  for (let i = 0; i < ps.count; i++) {
    if (ps.decoy[i] || !(ps.xl.lfqIntensity[i] > 0) || !psmPasses(m, i, limits)) continue
    counted[i] = 1
    quantified++
  }

  // peptides: their precursor ions
  const nPep = m.tables.peptides.count
  const peptide = rawRollup(m, counted, nPep, (add) => {
    for (let i = 0; i < ps.count; i++) if (counted[i]) add(ps.peptide[i], i)
  })

  // the normalization: per column the median log2 intensity of the peptides without cross-link and contaminant
  const factors = new Float64Array(nCol).fill(1)
  const logs: number[][] = Array.from({ length: nCol }, () => [])
  let normalizedBy = 0
  for (let k = 0; k < nPep; k++) {
    if (m.tables.peptides.isXL[k] || m.peptide.contaminant[k]) continue
    let any = false
    for (let c = 0; c < nCol; c++) {
      const v = peptide.intensity[k * nCol + c]
      if (v > 0) {
        logs[c].push(Math.log2(v))
        any = true
      }
    }
    if (any) normalizedBy++
  }
  const medians = logs.map(median)
  const known = medians.filter((v) => v === v)
  if (known.length > 1) {
    const target = known.reduce((a, b) => a + b, 0) / known.length
    medians.forEach((v, c) => {
      if (v === v) factors[c] = 2 ** (target - v)
    })
  }
  scale(peptide, factors)

  // proteins: their peptides without cross-link, each once
  const nProt = m.tables.proteins.count
  const protein: LfqRollup = { intensity: new Float64Array(nProt * nCol).fill(NaN), ions: new Uint32Array(nProt) }
  const { offsets, peptide: members } = m.protein.members
  const seen = new Int32Array(nPep).fill(-1)
  for (let p = 0; p < nProt; p++) {
    for (let r = offsets[p]; r < offsets[p + 1]; r++) {
      const k = members[r]
      if (seen[k] === p || m.tables.peptides.isXL[k] || peptide.ions[k] === 0) continue
      seen[k] = p
      protein.ions[p] += peptide.ions[k]
      for (let c = 0; c < nCol; c++) {
        const v = peptide.intensity[k * nCol + c]
        if (v !== v) continue
        const at = p * nCol + c
        protein.intensity[at] = (protein.intensity[at] === protein.intensity[at] ? protein.intensity[at] : 0) + v
      }
    }
  }

  return { counted, quantified, factors, normalizedBy, peptide, protein }
}

/**
 * The roll-up of the PSM rows `psms` (e.g. those of a cross-linked site): its normalized intensity per sample column and
 * how many precursor ions it has.
 */
export function lfqRollupOf(m: ResultModel, q: Lfq, psms: ArrayLike<number>): { intensity: Float64Array; ions: number } {
  const r = rawRollup(m, q.counted, 1, (add) => {
    for (let j = 0; j < psms.length; j++) add(0, psms[j])
  })
  scale(r, q.factors)
  return { intensity: r.intensity, ions: r.ions[0] }
}
