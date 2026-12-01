// The FDR over all files of a search ("pooled"): the q-values of the PSMs and of their peptides estimated once over
// the top hits of every run, targets and decoys, instead of per run as OpenNuXL estimates them (docs/design.md §5).
//
// Per run, a CSM FDR of 1 % adds up over the runs (1 % of each is 1 % of all), but the peptides do not: a false CSM
// of any run is a new peptide of one CSM in the union, while a true peptide seen in every run counts once. Pooled,
// the peptide-level q-value is that of the search, and the peptides of one CSM compete with the decoys of all runs.
//
// The estimation is OpenNuXL's, so that a single run gives OpenNuXL's own values:
// - NuXLFDR (NuXLFDR.cpp): one hit per spectrum, its top hit; the peptides (no cross-link) and the cross-links apart;
//   the short cross-links (`isShortXL`) a group of their own, by `report:xl_fdr_groups` (`useShortXLGroup`);
// - FalseDiscoveryRate::apply with NuXLFDR's settings: per group the PSMs' q-values, and the peptide-level q-value
//   (`peptide q-value`) from the best hit of each unmodified sequence (AASequence::toUnmodifiedString), targets and
//   decoys apart; calculateFDRs_ (D/T, D the decoys and T the targets scoring at least as well, the q-value the
//   lowest FDR at that score or a worse one; a decoy gets the q-value of the target closest in score).
//
// The score is one scale over the runs: Percolator's PEP when every run was rescored (calibrated per run; ties in
// the order of the run's svm score), else NuXL's score (NuXL:score) for every run.

/** `report:xl_fdr_groups`: a group of their own for the short cross-links never, always (with decoys), or as NuXLFDR decides. */
export type XLGroups = 'auto' | 'on' | 'off'

/** The top hit of a spectrum of a run, as the pooled FDR needs it. */
export interface PooledHit {
  /** the run (index of the search's inputs) */
  run: number
  /** the native ID of the spectrum */
  spectrum: string
  decoy: boolean
  /** NuXL:isXL */
  isXL: boolean
  /** a short cross-link (NuXLFDR::isShortXL): at most 9 residues, an adduct of at least 2 nucleotides */
  short: boolean
  /** the peptide's unmodified sequence (its peptide-level key) */
  sequence: string
  /** the pooled score: higher is better */
  score: number
}

/** NuXLFDR's short cross-links: at most this many residues ... */
export const SHORT_XL_MAX_LENGTH = 9
/** ... and at least this many nucleotides in the adduct. */
export const SHORT_XL_MIN_NA_LENGTH = 2
/** `auto`: the short cross-links get a group of their own with at least this many decoys ... */
export const AUTO_MIN_DECOYS = 10
/** ... among the cross-links at this FDR over all cross-links. */
export const AUTO_FDR = 0.1

/** NuXLFDR::isShortXL. */
export function isShortXL(isXL: boolean, residues: number, adductLength: number): boolean {
  return isXL && residues <= SHORT_XL_MAX_LENGTH && adductLength >= SHORT_XL_MIN_NA_LENGTH
}

/**
 * The q-value of each score of `targets` and `decoys` (higher scores better), as FalseDiscoveryRate::calculateFDRs_
 * computes it (q-values, higher_score_better): targets from the worst score up, D the decoys at least as good as
 * the target, T the targets from it up, the q-value the lowest D/T so far; a score that several targets share has the
 * value of the last of them. A decoy's score gets the q-value of the target closest in score (the better one of
 * two as close; the best target's below all targets, the worst one's above all). Without decoys, every target's is 0.
 */
export function qValuesOfScores(targets: readonly number[], decoys: readonly number[]): Map<number, number> {
  const t = Float64Array.from(targets).sort() // ascending: from the worst
  const d = Float64Array.from(decoys).sort().reverse() // descending: from the best
  const T = t.length
  const D = d.length
  const out = new Map<number, number>()
  let j = 0
  let minimal = 1
  for (let i = 0; i < T; i++) {
    if (D === 0) {
      // (FDR 0)
    } else if (i === 0 && j === 0) {
      while (j !== D && t[i] <= d[j]) j++
    } else {
      if (j === D) j--
      while (j !== 0 && t[i] > d[j]) j--
      // j is the number of decoys at least as good
      if (t[i] <= d[j]) j++
    }
    const fdr = j / (T - i)
    if (minimal >= fdr) minimal = fdr
    out.set(t[i], minimal)
  }
  for (let i = 0; i < D; i++) {
    const ds = d[i]
    // the first target better than the decoy (upper bound in the ascending targets)
    let lo = 0
    let hi = T
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (t[mid] <= ds) lo = mid + 1
      else hi = mid
    }
    const k = lo
    if (k === 0) out.set(ds, T > 0 ? out.get(t[0])! : 1)
    else if (k === T) out.set(ds, out.get(t[T - 1])!)
    else out.set(ds, Math.abs(t[k] - ds) < Math.abs(t[k - 1] - ds) ? out.get(t[k])! : out.get(t[k - 1])!)
  }
  return out
}

/** The pooled values of each hit (by its index in the hits given). */
export interface PooledQValues {
  /** the PSM q-value; NaN for a hit of a group without targets */
  q: Float64Array
  /** the peptide-level q-value (`peptide q-value`); NaN when the group has no decoys (FalseDiscoveryRate sets none) */
  peptideQ: Float64Array
  /** the FDR group: 'peptide', 'XL' or 'short_XL' */
  group: string[]
  /** whether the short cross-links formed a group of their own */
  shortGroup: boolean
  /** the decoys of short cross-links at AUTO_FDR over all cross-links (the `auto` decision; 0 when not counted) */
  shortDecoys: number
}

/**
 * FalseDiscoveryRate::apply on the hits `members` of a group (with NuXLFDR's settings): the q-values into `q` and,
 * with `peptides`, the peptide-level ones into `peptideQ`. A group without decoys or without targets: its targets
 * have q-value 0 and no peptide-level one (NaN), as FalseDiscoveryRate leaves them.
 */
function applyFdr(hits: readonly PooledHit[], members: readonly number[], q: Float64Array, peptideQ: Float64Array | null): void {
  const targets: number[] = []
  const decoys: number[] = []
  const bestTarget = new Map<string, number>()
  const bestDecoy = new Map<string, number>()
  for (const h of members) {
    const { score, sequence, decoy } = hits[h]
    ;(decoy ? decoys : targets).push(score)
    if (peptideQ) {
      const best = decoy ? bestDecoy : bestTarget
      const was = best.get(sequence)
      if (was === undefined || score > was) best.set(sequence, score)
    }
  }
  if (targets.length === 0 || decoys.length === 0) {
    for (const h of members) q[h] = hits[h].decoy ? NaN : 0
    return
  }
  const byScore = qValuesOfScores(targets, decoys)
  for (const h of members) q[h] = byScore.get(hits[h].score)!
  if (!peptideQ) return
  const byPeptideScore = qValuesOfScores([...bestTarget.values()], [...bestDecoy.values()])
  for (const h of members) {
    const { sequence, decoy } = hits[h]
    peptideQ[h] = byPeptideScore.get((decoy ? bestDecoy : bestTarget).get(sequence)!)!
  }
}

/**
 * The pooled q-values of `hits` (the top hits of every spectrum of every run, targets and decoys): as NuXLFDR's
 * calculatePeptideAndXLQValueAtPSMLevel over all of them, the peptides and the cross-links apart, the short
 * cross-links in a group of their own as `xlGroups` and NuXLFDR::useShortXLGroup decide.
 */
export function pooledQValues(hits: readonly PooledHit[], xlGroups: XLGroups): PooledQValues {
  const n = hits.length
  const q = new Float64Array(n).fill(NaN)
  const peptideQ = new Float64Array(n).fill(NaN)
  const group = new Array<string>(n)
  const peptides: number[] = []
  const xls: number[] = []
  for (let h = 0; h < n; h++) (hits[h].isXL ? xls : peptides).push(h)
  for (const h of peptides) group[h] = 'peptide'
  applyFdr(hits, peptides, q, peptideQ)

  const { use, shortDecoys } = useShortGroup(hits, xls, xlGroups)
  if (!use) {
    for (const h of xls) group[h] = 'XL'
    applyFdr(hits, xls, q, peptideQ)
  } else {
    const short = xls.filter((h) => hits[h].short)
    const other = xls.filter((h) => !hits[h].short)
    for (const h of short) group[h] = 'short_XL'
    for (const h of other) group[h] = 'XL'
    applyFdr(hits, other, q, peptideQ)
    applyFdr(hits, short, q, peptideQ)
  }
  return { q, peptideQ, group, shortGroup: use, shortDecoys }
}

/** NuXLFDR::useShortXLGroup on the cross-links `xls` of `hits`. */
function useShortGroup(hits: readonly PooledHit[], xls: readonly number[], xlGroups: XLGroups): { use: boolean; shortDecoys: number } {
  if (xlGroups === 'off') return { use: false, shortDecoys: 0 }
  if (!xls.some((h) => hits[h].short)) return { use: false, shortDecoys: 0 }
  // (FalseDiscoveryRate gives every target of a list without decoys q-value 0: both groups need decoys)
  const hasDecoy = (short: boolean) => xls.some((h) => hits[h].decoy && hits[h].short === short)
  if (!hasDecoy(true) || !hasDecoy(false)) return { use: false, shortDecoys: 0 }
  if (xlGroups === 'on') return { use: true, shortDecoys: 0 }
  // auto: the short decoys among the cross-links that pass AUTO_FDR with one FDR over all of them
  const all = new Float64Array(hits.length).fill(NaN)
  applyFdr(hits, xls, all, null)
  let shortDecoys = 0
  for (const h of xls) if (hits[h].decoy && hits[h].short && all[h] <= AUTO_FDR) shortDecoys++
  return { use: shortDecoys >= AUTO_MIN_DECOYS, shortDecoys }
}

/**
 * The pooled score of hits from several runs, higher better, from Percolator's PEP (lower better) with the run's
 * svm score (higher better) breaking ties: the hits ranked by (PEP, −svm), the score minus the rank, equal for equal
 * pairs. (PEP is calibrated within each run, so it means the same in every run; the svm scores do not, and only
 * order hits of the same PEP.)
 */
export function rankScores(pep: Float64Array, svm: Float64Array): Float64Array {
  const n = pep.length
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => pep[a] - pep[b] || svm[b] - svm[a])
  const score = new Float64Array(n)
  let rank = 0
  for (let r = 0; r < n; r++) {
    const i = order[r]
    if (r > 0) {
      const p = order[r - 1]
      if (pep[i] !== pep[p] || svm[i] !== svm[p]) rank = r
    }
    score[i] = -rank
  }
  return score
}
