// Filtering and sorting of the three levels. Both work on arrays of row indices (protein, peptide
// or PSM numbers): `applyFilters` returns the rows that pass, in table order, and `sortRows` a sorted
// copy of any such array. No row is ever turned into an object.

import { columnDef } from './columns'
import { passesCuration, peptideMarks, peptidePassesCuration, type CurationFilter } from './curation'
import { naturalKey, parseAccession, scanNumber } from './display'
import { NO_FRACTION, baseName, passesPeptideQ, psmFractionNumber, passesQ, peptideCounts, psmPasses, qLimit, qLimits, type Level, type ResultModel } from './model'

/** Which PSMs (peptides, proteins) a table shows: all, the cross-links (cross-linked proteins), the peptides without. */
export type Kind = 'all' | 'xl' | 'peptide'

export type FilterState = {
  /** Words that all have to match, case-insensitively, anywhere in a row (see `applyFilters`). */
  text: string
  /**
   * The q-value limit of the level (a protein's own, a peptide's best PSM, a PSM's); on peptides and PSMs that of
   * the peptide PSMs (not cross-links). It can only tighten the search: a value above the search's FDR
   * (`ResultModel.psmFdr` / `proteinFdr`) works like the search's FDR, and so does NaN. The Peptides table shows its
   * PSM counts at this cutoff and `maxXlQ`: `sortRows` and `toCsv` take the level's filter state for that (and the
   * cells read `peptideCounts(m, maxQ, maxXlQ)`).
   */
  maxQ: number
  /** Peptides and PSMs: the q-value limit of the cross-link PSMs (peptides: their best PSM's), limited by `xlFdr`. */
  maxXlQ: number
  /**
   * Cross-links or peptides only. A PSM is one by `xl.isXL`, a peptide by `peptides.isXL`; on proteins 'xl' keeps
   * the cross-linked ones (a cross-link PSM within the search's cutoff) and 'peptide' those without.
   */
  kind: Kind
  /** Peptides and PSMs: only this adduct (`'U-H3O4P1'`); '' any. */
  adduct: string
  /** Peptides and PSMs: only this cross-linked nucleotide (`'U'`; a peptide: one of its PSMs'); '' any. */
  nucleotide: string
  /** Proteins only: at least this many peptides with PSMs. 0 = any. */
  minPeptides: number
  /** Proteins only: in at least one condition, at least this many of its samples found the protein. 0 = any. */
  minReplicatesInCondition: number
  hideContaminants: boolean
  showDecoys: boolean
  /** Peptides and PSMs: only those of this protein. */
  proteinFilter?: number
  /** PSMs: only those of this peptide. */
  peptideFilter?: number
  /** PSMs: by their curation mark (`ResultModel.curation`); peptides: by the marks of their PSMs (curation.ts). */
  curation: CurationFilter
  /** PSMs: only those of this fraction (a fraction number of `ResultModel.fractions`); 0 any. */
  fraction: number
  /** PSMs: only those of this file (a position in `tables.files`); -1 any. */
  file: number
}

/**
 * The filters a level starts with: its search cutoff (`proteinFdr` for proteins, `psmFdr` for
 * peptides and PSMs), contaminants and decoys hidden. A new object per call: one state per level.
 */
export function initialFilters(m: ResultModel, level: Level): FilterState {
  return {
    ...defaultFilters(),
    maxQ: level === 'proteins' ? m.proteinFdr : m.psmFdr,
    maxXlQ: m.xlFdr,
    hideContaminants: true,
    // a cross-link search is about its cross-links: the Peptides and PSMs tables start with them, if there are any
    kind: level !== 'proteins' && m.xlPsms > 0 ? 'xl' : 'all',
  }
}

/** No filter, at the search's own FDR, decoys hidden. */
export function defaultFilters(): FilterState {
  return {
    text: '',
    maxQ: 1,
    maxXlQ: 1,
    kind: 'all',
    adduct: '',
    nucleotide: '',
    minPeptides: 0,
    minReplicatesInCondition: 0,
    hideContaminants: false,
    showDecoys: false,
    curation: 'any',
    fraction: 0,
    file: -1,
  }
}

/** A choice of the adduct or nucleotide filter: the value and its target PSMs at the search's cutoffs. */
export type Choice = { value: string; psms: number }

const choiceCache = new WeakMap<ResultModel, { adducts: Choice[]; nucleotides: Choice[] }>()

/**
 * The adducts and the cross-linked nucleotides of the target PSMs within the search's cutoffs, most PSMs first
 * (then by name): what the adduct and nucleotide filters offer. Once per model.
 */
export function crossLinkChoices(m: ResultModel): { adducts: Choice[]; nucleotides: Choice[] } {
  let choices = choiceCache.get(m)
  if (!choices) {
    const ps = m.tables.psms
    const adducts = new Map<string, number>()
    const nucleotides = new Map<string, number>()
    const limits = { peptide: m.psmFdr, xl: m.xlFdr }
    for (let i = 0; i < ps.count; i++) {
      if (ps.decoy[i] || !psmPasses(m, i, limits)) continue
      const a = ps.xl.adduct[i]
      const n = ps.xl.nucleotide[i]
      if (a !== '') adducts.set(a, (adducts.get(a) ?? 0) + 1)
      if (n !== '') nucleotides.set(n, (nucleotides.get(n) ?? 0) + 1)
    }
    const sorted = (counts: Map<string, number>) =>
      [...counts].map(([value, psms]) => ({ value, psms })).sort((a, b) => b.psms - a.psms || (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
    choices = { adducts: sorted(adducts), nucleotides: sorted(nucleotides) }
    choiceCache.set(m, choices)
  }
  return choices
}

/** A choice of the fraction or file filter: the fraction number or file position, and its target PSMs at the search's cutoffs. */
export type SourceChoice = { value: number; label: string; psms: number }

const sourceCache = new WeakMap<ResultModel, { fractions: SourceChoice[]; files: SourceChoice[] }>()

/**
 * What the PSM table's fraction and file filters offer: every fraction entered in the design and every searched file,
 * in their order, with their target PSMs within the search's cutoffs (also those without any). Once per model.
 */
export function sourceChoices(m: ResultModel): { fractions: SourceChoice[]; files: SourceChoice[] } {
  let choices = sourceCache.get(m)
  if (!choices) {
    const ps = m.tables.psms
    const perFraction = new Uint32Array(m.fractions.length)
    const perFile = new Uint32Array(m.tables.files.length)
    const limits = { peptide: m.psmFdr, xl: m.xlFdr }
    for (let i = 0; i < ps.count; i++) {
      if (ps.decoy[i] || !psmPasses(m, i, limits)) continue
      if (m.psmFraction[i] !== NO_FRACTION) perFraction[m.psmFraction[i]]++
      perFile[ps.file[i]]++
    }
    choices = {
      fractions: m.fractions.map((f, x) => ({ value: f, label: `Fraction ${f}`, psms: perFraction[x] })),
      files: m.tables.files.map((path, x) => ({ value: x, label: baseName(path), psms: perFile[x] })),
    }
    sourceCache.set(m, choices)
  }
  return choices
}

/** Whether a row of kind `isXL` passes the kind filter. */
const kindPasses = (kind: Kind, isXL: boolean) => kind === 'all' || (kind === 'xl') === isXL

/**
 * What the text filters find of an accession: the ID the tables show and the UniProt entry name ("P02768",
 * "ALBU_HUMAN" of "sp|P02768|ALBU_HUMAN"), not the FASTA's "sp|", "tr|" or "CON__" (typing "sp" would match
 * every Swiss-Prot entry; the contaminants have their own filter).
 */
function accessionText(accession: string): string {
  const { id, entry } = parseAccession(accession)
  return entry === null ? id : `${id}\n${entry}`
}

/**
 * What the protein text filter searches, per protein, lower-cased: its accession (`accessionText`), its
 * description and the sequences of its peptides. Made once per model, on the first text filter.
 */
const proteinTexts = new WeakMap<ResultModel, string[]>()
function proteinText(m: ResultModel): string[] {
  let texts = proteinTexts.get(m)
  if (!texts) {
    const pr = m.tables.proteins
    const { offsets, peptide } = m.protein.members
    const sequence = m.tables.peptides.sequence
    texts = new Array(pr.count)
    for (let p = 0; p < pr.count; p++) {
      const parts = [accessionText(pr.accession[p]), pr.description[p]]
      for (let i = offsets[p]; i < offsets[p + 1]; i++) parts.push(sequence[peptide[i]])
      texts[p] = parts.join('\n').toLowerCase()
    }
    proteinTexts.set(m, texts)
  }
  return texts
}

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean)
const matches = (haystack: string, tokens: string[]) => tokens.every((t) => haystack.includes(t))

/** In at least one condition, at least `need` of its biological samples have a PSM for the protein. */
function foundInReplicates(m: ResultModel, protein: number, need: number): boolean {
  const counts = m.protein.perSample
  const base = protein * m.samples.length
  for (const condition of m.conditionColumns) {
    if (condition.samples.length < need) continue
    let found = 0
    for (const columns of condition.samples) {
      if (columns.some((c) => counts[base + c] > 0) && ++found >= need) return true
    }
  }
  return false
}

/**
 * The peptides that the text, contaminant, protein and adduct filters let through (a mask, 1 = passes); the
 * q-value, kind, nucleotide and decoy filters differ between the peptide and PSM levels and are applied there.
 */
function peptideMask(m: ResultModel, f: FilterState): Uint8Array {
  const pt = m.tables.peptides
  const mask = new Uint8Array(pt.count)
  if (f.proteinFilter === undefined) {
    mask.fill(1)
  } else if (Number.isInteger(f.proteinFilter) && f.proteinFilter >= 0 && f.proteinFilter < m.tables.proteins.count) {
    const { offsets, peptide } = m.protein.members
    for (let i = offsets[f.proteinFilter]; i < offsets[f.proteinFilter + 1]; i++) mask[peptide[i]] = 1
  }
  if (f.hideContaminants) {
    for (let k = 0; k < pt.count; k++) if (m.peptide.contaminant[k]) mask[k] = 0
  }
  if (f.adduct) {
    for (let k = 0; k < pt.count; k++) if (pt.adduct[k] !== f.adduct) mask[k] = 0
  }
  const tokens = words(f.text)
  if (tokens.length > 0) {
    // (each protein's text once, not once per peptide)
    const accession = m.tables.proteins.accession
    const texts = new Map<number, string>()
    const textOf = (p: number) => {
      let text = texts.get(p)
      if (text === undefined) texts.set(p, (text = accessionText(accession[p])))
      return text
    }
    for (let k = 0; k < pt.count; k++) {
      if (!mask[k]) continue
      const proteins = Array.from(m.peptide.proteins[k], textOf)
      mask[k] = matches(`${pt.sequence[k]}\n${pt.proforma[k]}\n${proteins.join('\n')}`.toLowerCase(), tokens) ? 1 : 0
    }
  }
  return mask
}

/**
 * The rows of `level` that pass the filters, ascending.
 *
 * - Proteins: `text` (accession as shown and entry name, description, the sequences of its peptides), `maxQ` (protein q-value, limited by `proteinFdr`),
 *   `minPeptides`, `minReplicatesInCondition`, `hideContaminants`, `showDecoys`, `kind` (cross-linked: a
 *   cross-link PSM within the search's cutoff).
 * - Peptides: `text` (sequence, ProForma, accessions of the proteins as shown), `maxQ` (`maxXlQ` for a cross-link)
 *   on the best PSM's q-value (limited by `psmFdr` / `xlFdr`; also on the best peptide-level q-value of its PSMs of
 *   the peptide's kind: at `maxQ` for a peptide, at the search's `xlPeptideFdr` for a cross-link), `hideContaminants`
 *   (peptides whose target proteins are all contaminants), `showDecoys`, `proteinFilter`, `kind`, `adduct`, `nucleotide`.
 * - PSMs: `text`, `hideContaminants` and `adduct` through the peptide, `maxQ` (`maxXlQ` for a cross-link; PSM
 *   q-value, limited by `psmFdr` / `xlFdr`), `showDecoys`, `proteinFilter`, `peptideFilter`, `kind`, `nucleotide`, `curation` (the
 *   marks of `ResultModel.curation`), `fraction` and `file` (the PSM's file).
 *
 * A row without a q-value passes `maxQ` at the search's cutoff only (`passesQ`): the search did not apply that FDR
 * to it, and a tighter cutoff cannot be shown to pass. A protein without PSMs within the PSM FDR never passes. The
 * filters that do not belong to a level are ignored by it.
 */
export function applyFilters(m: ResultModel, level: Level, f: FilterState): Uint32Array {
  let kept = 0
  if (level === 'proteins') {
    const pr = m.tables.proteins
    const out = new Uint32Array(pr.count)
    const limit = qLimit(f.maxQ, m.proteinFdr)
    const tokens = words(f.text)
    const texts = tokens.length > 0 ? proteinText(m) : []
    for (let p = 0; p < pr.count; p++) {
      if (!f.showDecoys && pr.decoy[p]) continue
      if (f.hideContaminants && m.protein.contaminant[p]) continue
      if (!passesQ(pr.qValue[p], limit, m.proteinFdr)) continue
      // a protein without PSMs within the PSM FDR is no identification (ProSE may list proteins that no reported
      // PSM maps to: one input without protein FDR)
      if (m.protein.psms[p] === 0) continue
      if (!kindPasses(f.kind, m.protein.xlPsms[p] > 0)) continue
      if (m.protein.peptides[p] < f.minPeptides) continue
      if (tokens.length > 0 && !matches(texts[p], tokens)) continue
      if (f.minReplicatesInCondition > 0 && !foundInReplicates(m, p, f.minReplicatesInCondition)) continue
      out[kept++] = p
    }
    return out.slice(0, kept)
  }
  if (level === 'peptides') {
    const pt = m.tables.peptides
    const out = new Uint32Array(pt.count)
    const limits = qLimits(m, f.maxQ, f.maxXlQ)
    const mask = peptideMask(m, f)
    const nucleotide = f.nucleotide
    const marks = f.curation !== 'any' ? peptideMarks(m) : null
    for (let k = 0; k < pt.count; k++) {
      if (!mask[k] || (!f.showDecoys && pt.decoy[k])) continue
      const xl = pt.isXL[k] === 1
      if (!kindPasses(f.kind, xl)) continue
      if (
        !(xl
          ? passesQ(m.peptide.bestQ[k], limits.xl, m.xlFdr) && passesPeptideQ(m.peptide.bestXlPeptideQ[k], m.xlPeptideFdr)
          : passesQ(m.peptide.bestQ[k], limits.peptide, m.psmFdr) && passesPeptideQ(m.peptide.bestPeptideQ[k], limits.peptide))
      )
        continue
      if (nucleotide && !m.peptide.nucleotides[k].split(',').includes(nucleotide)) continue
      if (marks && !peptidePassesCuration(marks, k, f.curation)) continue
      out[kept++] = k
    }
    return out.slice(0, kept)
  }
  const ps = m.tables.psms
  const out = new Uint32Array(ps.count)
  const limits = qLimits(m, f.maxQ, f.maxXlQ)
  const mask = peptideMask(m, f)
  const only = f.peptideFilter
  const { isXL, nucleotide } = ps.xl
  for (let i = 0; i < ps.count; i++) {
    const k = ps.peptide[i]
    if (!mask[k] || (!f.showDecoys && ps.decoy[i]) || !psmPasses(m, i, limits)) continue
    if (!kindPasses(f.kind, isXL[i] === 1)) continue
    if (f.nucleotide && nucleotide[i] !== f.nucleotide) continue
    if (only !== undefined && k !== only) continue // an index that is no peptide matches nothing
    if (f.curation !== 'any' && !passesCuration(m.curation[i], f.curation)) continue
    if (f.fraction > 0 && psmFractionNumber(m, i) !== f.fraction) continue
    if (f.file >= 0 && ps.file[i] !== f.file) continue
    out[kept++] = i
  }
  return out.slice(0, kept)
}

/**
 * A sorted copy of `rows` by the column `key` (an id of `columns.ts`: "qValue", "psms", "accession",
 * "sample:1", ...). Numbers sort numerically with missing values (NaN) last in both directions, text
 * case-insensitively by UTF-16 code unit with empty text (no gene, no protein) last in both
 * directions. The spectrum (native IDs) sorts by its scan number when every row has one, else in
 * natural order. Rows with equal keys stay in the order they have in `rows`.
 *
 * `filters` is the level's filter state that made `rows`: the peptide counts ("psms", "foundIn",
 * "sample:<n>" of the peptides) are those at its cutoff (see `peptideCounts`), as in the table cells
 * and the CSV. The other columns do not depend on it.
 */
export function sortRows(
  m: ResultModel,
  level: Level,
  rows: Uint32Array,
  key: string,
  dir: 'asc' | 'desc',
  filters: FilterState,
): Uint32Array {
  const def = columnDef(m, level, key)
  if (!def) throw new Error(`Cannot sort the ${level} table by "${key}"`)
  const counts = peptideCounts(m, level === 'peptides' ? filters.maxQ : NaN, level === 'peptides' ? filters.maxXlQ : NaN)
  const n = rows.length
  const order = new Uint32Array(n)
  for (let i = 0; i < n; i++) order[i] = i
  const sign = dir === 'desc' ? -1 : 1

  // numbers (a native ID with a scan number is one), or text
  let numbers: Float64Array | null = null
  let texts: string[] | null = null
  if (def.number) {
    numbers = new Float64Array(n)
    for (let i = 0; i < n; i++) numbers[i] = def.number(m, rows[i], counts)
  } else {
    texts = new Array(n)
    for (let i = 0; i < n; i++) texts[i] = def.text!(m, rows[i], counts)
    if (def.natural) {
      const scans = new Float64Array(n)
      let every = n > 0
      for (let i = 0; i < n && every; i++) {
        const scan = scanNumber(texts[i])
        if (scan === null) every = false
        else scans[i] = scan
      }
      if (every) {
        numbers = scans
        texts = null
      } else {
        texts = texts.map(naturalKey)
      }
    }
  }

  if (numbers) {
    const keys = new Float64Array(n)
    for (let i = 0; i < n; i++) keys[i] = numbers[i] === numbers[i] ? sign * numbers[i] : Infinity
    order.sort((a, b) => keys[a] - keys[b] || a - b) // Infinity - Infinity is NaN, which falls through
  } else {
    const keys = texts!.map((t) => t.toLowerCase())
    order.sort((a, b) => {
      const x = keys[a]
      const y = keys[b]
      if (x === y) return a - b
      if (x === '') return 1 // empty text is missing: last, whichever way it sorts
      if (y === '') return -1
      return x < y ? -sign : sign
    })
  }
  const sorted = new Uint32Array(n)
  for (let i = 0; i < n; i++) sorted[i] = rows[order[i]]
  return sorted
}
