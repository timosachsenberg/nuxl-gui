// The roll-up of an isobaric quantification (TMT, iTRAQ): OpenNuXL gives each PSM the reporter ion intensities of its
// spectrum (`psms.xl.reporterIntensity`, reporters.ts); this sums them up to peptides, proteins and cross-linked sites.
//
// - Quantity: the intensities (default), or the reporter ions' signal-to-noise ratios (`psms.xl.reporterSN`) when the
//   design asks for them (`ChannelDesign.quantity`) and every PSM quantified by its intensities has an S/N (spectra
//   with the noise the instrument sampled); else the intensities (`snUnavailable` says why). Everything below is the
//   same for either: "intensity" is the quantity's value.
// - Plexes: the files of one measurement of one sample of the design (its fraction group: the fractions of a plex,
//   `ResolvedRow.fractionGroup`) are one plex. A channel of one plex is one column (`QuantColumn`).
// - Channels: what the channel design says of them (design/channels.ts): the condition and replicate of the sample in
//   the channel, a reference channel. One assignment holds for every plex.
// - Quantified PSMs: targets within the search's cutoffs with a reporter signal, whose precursor purity is at least the
//   design's minimum (a PSM without a purity counts). The rest are not quantified (`QuantStatus`).
// - Normalization (on by default): per plex and channel the median of the log2 intensities of the quantified PSMs of
//   peptides without cross-link and contaminant; each channel is scaled to the mean of the plex's medians. Cross-links
//   are few and change with the binding, so they do not normalize.
// - Roll-up: the sum of the normalized intensities of the quantified PSMs, per plex and channel: per peptide (a row of
//   the Peptides table: a cross-linked peptide with its adduct is a row of its own), per protein (its peptides without
//   cross-link: the protein's amount; a peptide of several proteins counts for each, as the PSM counts do) and per
//   cross-linked site (the localized cross-link PSMs at it, `crossLinkedSites`).
// - Relative values: per plex, to the mean of its reference channels where it has any with a signal, else to the mean
//   of the plex's channels with a value; 1 is average.
// Computed once per model (the model is built anew when the channel design changes).

import { minPurityOf, normalizesChannels, quantityOf, resolveChannels, type ReporterQuantity, type ResolvedChannel } from '../design/channels'
import { psmPasses, type ResultModel } from './model'
import { hasReporterSN } from './reporters'

/** Why a PSM is (not) quantified. */
export const QUANTIFIED = 0
/** A decoy, or beyond the search's cutoffs. */
export const NOT_COUNTED = 1
/** No reporter ion signal (no MS3 spectrum, a scan window that misses the reporter ions). */
export const NO_SIGNAL = 2
/** The precursor purity is below the design's minimum. */
export const LOW_PURITY = 3
export type QuantStatus = typeof QUANTIFIED | typeof NOT_COUNTED | typeof NO_SIGNAL | typeof LOW_PURITY

/** One column of the roll-up: a channel of a plex. */
export type QuantColumn = {
  /** "127N" with one plex, else "<plex>/127N" (plex 1-based): the column id is "reporter:<key>". */
  key: string
  plex: number
  /** Index into `channels` (and `psms.xl.reporterChannels`). */
  channel: number
  /** The channel's label ("EGF 1"; its name without a condition), with several plexes followed by the plex's. */
  label: string
  condition: string | null
  reference: boolean
}

/** Per row of a level (rows × columns, row-major): the summed normalized intensities and the relative values. */
export type Rollup = {
  /** NaN: the row has no quantified PSM in the column's plex. */
  sum: Float64Array
  relative: Float64Array
  /** Per row: its quantified PSMs. */
  psms: Uint32Array
}

export type Quant = {
  channels: ResolvedChannel[]
  /** The plexes: per fraction group of the design, its sample's label ("EGF 1", "run"; "· TR2" for a technical replicate). */
  plexes: { label: string }[]
  /** Plex-major: every channel of plex 0, then of plex 1, ... */
  columns: QuantColumn[]
  minPurity: number
  normalized: boolean
  /** The quantity rolled up: the reporter ion intensities, or their S/N (only when every quantified PSM has one). */
  quantity: ReporterQuantity
  /** Per PSM row × channel: the values of the quantity (`psms.xl.reporterIntensity` or `psms.xl.reporterSN`). */
  values: Float64Array
  /**
   * Whether the roll-up could use the S/N: the search has S/N, and every PSM quantified by its intensities has one
   * (`snMissing` of them have none).
   */
  snAvailable: boolean
  /** The PSMs quantified by their intensities that have no S/N (spectra without noise data); 0 without S/N at all. */
  snMissing: number
  /** Per PSM row: QuantStatus. */
  status: Uint8Array
  /** Per PSM row: its plex. */
  psmPlex: Uint16Array
  /** Per plex × channel: the factor of the normalization (1 without one, or without PSMs to normalize by). */
  factors: Float64Array
  /** Per plex: the PSMs the normalization used. */
  normalizedBy: Uint32Array
  /** The quantified PSMs. */
  quantified: number
  peptide: Rollup
  protein: Rollup
}

/** The column id of a roll-up column on the Peptides and Proteins levels (as the PSM level's reporter columns). */
export const quantColumnId = (c: QuantColumn) => `reporter:${c.key}`

const cache = new WeakMap<ResultModel, Quant | null>()

/** The roll-up of `m` (null for a search without isobaric quantification). */
export function quantOf(m: ResultModel): Quant | null {
  let q = cache.get(m)
  if (q === undefined) cache.set(m, (q = m.tables.psms.xl.reporterChannels.length > 0 ? buildQuant(m) : null))
  return q
}

function median(values: number[]): number {
  if (values.length === 0) return NaN
  values.sort((a, b) => a - b)
  const h = values.length >> 1
  return values.length % 2 ? values[h] : (values[h - 1] + values[h]) / 2
}

function buildQuant(m: ResultModel): Quant {
  const ps = m.tables.psms
  const xl = ps.xl
  const nCh = xl.reporterChannels.length
  const channels = resolveChannels(xl.reporterChannels, m.channels)
  const minPurity = minPurityOf(m.channels)
  const normalized = normalizesChannels(m.channels)

  // the plexes: the fraction groups of the design, in their order
  const rows = m.design.rows
  const groups = [...new Set(rows.map((r) => r.fractionGroup))].sort((a, b) => a - b)
  const plexOfGroup = new Map(groups.map((g, x) => [g, x]))
  const techs = new Map<number, Set<number>>()
  for (const r of rows) {
    const set = techs.get(r.sample)
    if (set) set.add(r.techReplicate)
    else techs.set(r.sample, new Set([r.techReplicate]))
  }
  const plexes = groups.map((g) => {
    const r = rows.find((row) => row.fractionGroup === g)!
    const label = m.design.samples[r.sample]?.label ?? `Plex ${plexOfGroup.get(g)! + 1}`
    return { label: techs.get(r.sample)!.size > 1 ? `${label} · TR${r.techReplicate}` : label }
  })
  const nPlex = plexes.length
  const filePlex = Uint16Array.from(rows, (r) => plexOfGroup.get(r.fractionGroup)!)
  const columns: QuantColumn[] = []
  for (let x = 0; x < nPlex; x++) {
    channels.forEach((c, k) =>
      columns.push({
        key: nPlex === 1 ? c.channel : `${x + 1}/${c.channel}`,
        plex: x,
        channel: k,
        label: nPlex === 1 ? c.label : `${c.label} · ${plexes[x].label}`,
        condition: c.condition,
        reference: c.reference,
      }),
    )
  }

  // which PSMs are quantified: by their intensities; by their S/N if the design asks for it and each of those has one
  const psmPlex = Uint16Array.from({ length: ps.count }, (_, i) => filePlex[ps.file[i]])
  let status = statusOf(m, xl.reporterIntensity, nCh, minPurity)
  const withSN = hasReporterSN(xl)
  let snMissing = 0
  for (let i = 0; withSN && i < ps.count; i++) {
    if (status[i] !== QUANTIFIED) continue
    let known = false
    for (let c = 0; c < nCh && !known; c++) known = xl.reporterSN[i * nCh + c] === xl.reporterSN[i * nCh + c]
    if (!known) snMissing++
  }
  const snAvailable = withSN && snMissing === 0
  const quantity: ReporterQuantity = quantityOf(m.channels) === 'sn' && snAvailable ? 'sn' : 'intensity'
  const values = quantity === 'sn' ? xl.reporterSN : xl.reporterIntensity
  if (quantity === 'sn') status = statusOf(m, values, nCh, minPurity)
  let quantified = 0
  for (let i = 0; i < ps.count; i++) if (status[i] === QUANTIFIED) quantified++

  // the normalization: per plex and channel, the median log2 intensity of the quantified peptide PSMs (no cross-link,
  // no contaminant); each channel to the mean of the medians of its plex
  const factors = new Float64Array(nPlex * nCh).fill(1)
  const normalizedBy = new Uint32Array(nPlex)
  if (normalized) {
    const logs: number[][] = Array.from({ length: nPlex * nCh }, () => [])
    for (let i = 0; i < ps.count; i++) {
      if (status[i] !== QUANTIFIED || xl.isXL[i] || m.peptide.contaminant[ps.peptide[i]]) continue
      normalizedBy[psmPlex[i]]++
      for (let c = 0; c < nCh; c++) {
        const v = values[i * nCh + c]
        if (v > 0) logs[psmPlex[i] * nCh + c].push(Math.log2(v))
      }
    }
    for (let x = 0; x < nPlex; x++) {
      const medians = Array.from({ length: nCh }, (_, c) => median(logs[x * nCh + c]))
      const known = medians.filter((v) => v === v)
      if (known.length === 0) continue
      const target = known.reduce((a, b) => a + b, 0) / known.length
      medians.forEach((v, c) => {
        if (v === v) factors[x * nCh + c] = 2 ** (target - v)
      })
    }
  }

  const quant: Quant = {
    channels,
    plexes,
    columns,
    minPurity,
    normalized,
    quantity,
    values,
    snAvailable,
    snMissing,
    status,
    psmPlex,
    factors,
    normalizedBy,
    quantified,
    peptide: emptyRollup(0, 0),
    protein: emptyRollup(0, 0),
  }

  // peptides: their quantified PSMs
  const nPep = m.tables.peptides.count
  const pepAcc = accumulator(nPep, nPlex, nCh)
  for (let i = 0; i < ps.count; i++) if (status[i] === QUANTIFIED) pepAcc.add(ps.peptide[i], i, quant, m)
  quant.peptide = pepAcc.finish(quant)

  // proteins: their peptides without cross-link (each once)
  const nProt = m.tables.proteins.count
  const proAcc = accumulator(nProt, nPlex, nCh)
  const { offsets, peptide: members } = m.protein.members
  const seen = new Int32Array(nPep).fill(-1)
  const nCol = nPlex * nCh
  for (let p = 0; p < nProt; p++) {
    for (let r = offsets[p]; r < offsets[p + 1]; r++) {
      const k = members[r]
      if (seen[k] === p || m.tables.peptides.isXL[k] || quant.peptide.psms[k] === 0) continue
      seen[k] = p
      proAcc.merge(p, quant.peptide, k, nCol)
    }
  }
  quant.protein = proAcc.finish(quant)
  return quant
}

/**
 * The QuantStatus of each PSM with the reporter ion values `values` (rows × `nCh`): not counted (a decoy, beyond the
 * search's cutoffs), no signal (no value above 0), a precursor purity below `minPurity`, else quantified.
 */
function statusOf(m: ResultModel, values: Float64Array, nCh: number, minPurity: number): Uint8Array {
  const ps = m.tables.psms
  const status = new Uint8Array(ps.count)
  const limits = { peptide: m.psmFdr, xl: m.xlFdr }
  for (let i = 0; i < ps.count; i++) {
    if (ps.decoy[i] || !psmPasses(m, i, limits)) {
      status[i] = NOT_COUNTED
      continue
    }
    let signal = 0
    for (let c = 0; c < nCh; c++) {
      const v = values[i * nCh + c]
      if (v > 0) signal += v
    }
    if (!(signal > 0)) status[i] = NO_SIGNAL
    else if (ps.xl.reporterPurity[i] < minPurity) status[i] = LOW_PURITY
    else status[i] = QUANTIFIED
  }
  return status
}

function emptyRollup(rows: number, nCol: number): Rollup {
  return { sum: new Float64Array(rows * nCol).fill(NaN), relative: new Float64Array(rows * nCol).fill(NaN), psms: new Uint32Array(rows) }
}

/** The normalized intensity (or S/N: the roll-up's quantity) of PSM `i` in channel `c` (0 for none). */
export function normalizedIntensity(_m: ResultModel, q: Quant, i: number, c: number): number {
  const nCh = q.channels.length
  const v = q.values[i * nCh + c]
  return v > 0 ? v * q.factors[q.psmPlex[i] * nCh + c] : 0
}

/** Sums per row × plex × channel, with the rows' PSMs; NaN where a row has no PSM of a plex. */
function accumulator(rows: number, nPlex: number, nCh: number) {
  const nCol = nPlex * nCh
  const sum = new Float64Array(rows * nCol)
  const inPlex = new Uint8Array(rows * nPlex)
  const psms = new Uint32Array(rows)
  return {
    add(row: number, i: number, q: Quant, m: ResultModel) {
      const x = q.psmPlex[i]
      inPlex[row * nPlex + x] = 1
      psms[row]++
      for (let c = 0; c < nCh; c++) sum[row * nCol + x * nCh + c] += normalizedIntensity(m, q, i, c)
    },
    /** Adds row `from` of `other` (a finished roll-up of the same columns). */
    merge(row: number, other: Rollup, from: number, n: number) {
      psms[row] += other.psms[from]
      for (let col = 0; col < n; col++) {
        const v = other.sum[from * n + col]
        if (v !== v) continue
        inPlex[row * nPlex + Math.floor(col / nCh)] = 1
        sum[row * n + col] += v
      }
    },
    finish(q: Quant): Rollup {
      for (let r = 0; r < rows; r++) {
        for (let x = 0; x < nPlex; x++) {
          if (inPlex[r * nPlex + x]) continue
          sum.fill(NaN, r * nCol + x * nCh, r * nCol + (x + 1) * nCh)
        }
      }
      return { sum, relative: relativeOf(sum, rows, q), psms }
    },
  }
}

/**
 * Relative values of `sum` (rows × columns): per row and plex, to the mean of the plex's reference channels with a
 * signal, else to the mean of its channels with a value.
 */
export function relativeOf(sum: Float64Array, rows: number, q: Pick<Quant, 'channels' | 'plexes'>): Float64Array {
  const nCh = q.channels.length
  const nPlex = q.plexes.length
  const nCol = nCh * nPlex
  const relative = new Float64Array(sum.length).fill(NaN)
  const isReference = q.channels.map((c) => c.reference)
  for (let r = 0; r < rows; r++) {
    for (let x = 0; x < nPlex; x++) {
      const at = r * nCol + x * nCh
      const base = plexBase(sum, at, nCh, isReference)
      if (!(base > 0)) continue
      for (let c = 0; c < nCh; c++) relative[at + c] = sum[at + c] / base
    }
  }
  return relative
}

/** The base of the relative values of one plex's channels `values[at .. at + nCh]`. */
function plexBase(values: ArrayLike<number>, at: number, nCh: number, isReference: boolean[]): number {
  let refSum = 0
  let refs = 0
  let allSum = 0
  let all = 0
  for (let c = 0; c < nCh; c++) {
    const v = values[at + c]
    if (v !== v) continue
    allSum += v
    all++
    if (isReference[c] && v > 0) {
      refSum += v
      refs++
    }
  }
  return refs > 0 ? refSum / refs : all > 0 ? allSum / all : NaN
}

/**
 * The roll-up of the PSM rows `psms` (e.g. those of a cross-linked site): its sums and relative values per column, and
 * how many of them are quantified.
 */
export function rollupOf(m: ResultModel, q: Quant, psms: ArrayLike<number>): { sum: Float64Array; relative: Float64Array; psms: number } {
  const acc = accumulator(1, q.plexes.length, q.channels.length)
  for (let j = 0; j < psms.length; j++) if (q.status[psms[j]] === QUANTIFIED) acc.add(0, psms[j], q, m)
  const r = acc.finish(q)
  return { sum: r.sum, relative: r.relative, psms: r.psms[0] }
}

/** The relative values of one PSM's normalized intensities (to its plex's reference channels, else their mean). */
export function psmRelative(m: ResultModel, q: Quant, i: number): Float64Array {
  const nCh = q.channels.length
  const values = Float64Array.from({ length: nCh }, (_, c) => normalizedIntensity(m, q, i, c))
  const base = plexBase(values, 0, nCh, q.channels.map((c) => c.reference))
  return values.map((v) => (base > 0 ? v / base : NaN))
}

/** Why PSM `i` is not quantified, as a sentence; null when it is. */
export function statusText(q: Quant, i: number): string | null {
  switch (q.status[i]) {
    case NOT_COUNTED:
      return 'Not quantified: a decoy, or beyond the search’s cutoffs.'
    case NO_SIGNAL:
      return q.quantity === 'sn' ? 'Not quantified: the spectrum has no reporter ion S/N above 0.' : 'Not quantified: the spectrum has no reporter ion signal.'
    case LOW_PURITY:
      return `Not quantified: its precursor purity is below ${q.minPurity}.`
    default:
      return null
  }
}

/** The name of the roll-up's quantity: "intensity" / "intensities", or "S/N" for both. */
export function quantityName(q: Pick<Quant, 'quantity'>, plural = false): string {
  return q.quantity === 'sn' ? 'S/N' : plural ? 'intensities' : 'intensity'
}

/**
 * Why the roll-up cannot use the reporter ions' S/N (a sentence), or null when it can: the search has no S/N, or some
 * quantified PSMs have none (their spectra carry no noise data).
 */
export function snUnavailable(q: Pick<Quant, 'snAvailable' | 'snMissing'>): string | null {
  if (q.snAvailable) return null
  if (q.snMissing > 0)
    return `${q.snMissing === 1 ? 'One quantified PSM has' : `${q.snMissing.toLocaleString('en-US')} quantified PSMs have`} no S/N (spectra without the noise the instrument sampled), so the roll-up sums the intensities.`
  return 'The search has no reporter ion S/N: its spectra carry no noise data (Thermo Orbitrap .raw files have it, mzML files only when converted with the noise arrays).'
}
