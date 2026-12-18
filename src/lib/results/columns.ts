// The columns of the three tables: what their sort keys and CSV columns mean. A column is named by
// its id ("psms", "qValue", "sample:1"); `sortRows` takes an id as key and `toCsv` a list of ids.
// The per-sample counts of proteins and peptides are the columns "sample:<n>" (n = the index into
// `ResultModel.samples`); in `toCsv` the id "samples" stands for all of them.
//
// The peptide counts ("psms", "foundIn", "sample:<n>") depend on the cutoff of the Peptides table
// (see `peptideCounts`): the getters get the counts to read as their third argument.

import { MARK_NAMES, peptideMarks } from './curation'
import { parseAccession, parseDescription } from './display'
import { baseName, fractionsOf, psmFractionNumber, type Level, type PeptideCounts, type ResultModel } from './model'
import { firstOccurrence, occurrences, peptideSite, positionText, proteinSites, psmSite, rangeSortKey, siteSortKey, siteText } from './positions'
import { proteinXlSites } from './protein'
import { lfqColumn, lfqColumnOf, lfqId, lfqOf } from './lfq'
import { meanReporterSN, quantityName, quantOf, reporterCount, statusWord } from './quant'
import { rawOf } from './quant-values'
import { hasReporterSN, reporterChannelOf, reporterId, reportersColumn, reporterSNChannelOf, reporterSNColumn, reporterSNId } from './reporters'

type Get<T> = (m: ResultModel, row: number, peptideCounts: PeptideCounts) => T

export type ColumnDef = {
  /** The header in a CSV file. */
  header: string
  /** The value, for a column that sorts and prints as a number (NaN = missing). */
  number?: Get<number>
  /** The value, for a column that sorts and prints as text. */
  text?: Get<string>
  /** How the column prints in a CSV file when that differs from the number or text. */
  csv?: Get<string>
  /** The CSV cells are text (and need protection against spreadsheet formulas), not numbers. */
  csvText: boolean
  /**
   * A text column of native IDs: it sorts by the scan number when every row has one, else in natural
   * order (digits as numbers, "frame=5" before "frame=12").
   */
  natural?: boolean
}

const num = (header: string, number: Get<number>, csv?: Get<string>): ColumnDef => ({ header, number, csv, csvText: false })
const str = (header: string, text: Get<string>, csv?: Get<string>): ColumnDef => ({ header, text, csv, csvText: true })
/** A column that sorts by a number and prints as text. */
const label = (header: string, number: Get<number>, csv: Get<string>): ColumnDef => ({ header, number, csv, csvText: true })

const accessions = (m: ResultModel, peptide: number) =>
  Array.from(m.peptide.proteins[peptide], (p) => m.tables.proteins.accession[p])

/**
 * An accession as the tables show it (`parseAccession`): "P02768" for "sp|P02768|ALBU_HUMAN", a contaminant
 * without its CON__. The accession columns sort by it (not by the FASTA's prefixes); the CSV has the accession.
 */
const shown = (accession: string | undefined) => (accession === undefined ? '' : parseAccession(accession).id)

/**
 * The positions of peptide `k` in its proteins (`positions.ts`): the Start, End and Protein site columns of the PSM and
 * Peptides tables. They sort by the first occurrence (the Proteins column's first protein): by its accession as shown,
 * then the position, so that a protein's peptides come together in order (missing positions last); the CSV has every occurrence, joined by ";" in the order of the Proteins
 * column's accessions ("12;3", "12?" as the search recorded it, empty without position; a site with its accession,
 * "Cas7 K123"). `site` is the cross-linked residue in the peptide (0-based, -1 none).
 */
function positionColumns(peptideOf: (m: ResultModel, row: number) => number, siteOf: (m: ResultModel, row: number) => number): Record<string, ColumnDef> {
  const all = (m: ResultModel, row: number, end: boolean) =>
    occurrences(m, peptideOf(m, row))
      .map((o) => positionText(end ? o.end : o.start, o.exact))
      .join(';')
  const sites = (m: ResultModel, row: number) => proteinSites(m, peptideOf(m, row), siteOf(m, row))
  return {
    proteinStart: str('Protein start', (m, row) => rangeSortKey(m, firstOccurrence(m, peptideOf(m, row)), false), (m, row) => all(m, row, false)),
    proteinEnd: str('Protein end', (m, row) => rangeSortKey(m, firstOccurrence(m, peptideOf(m, row)), true), (m, row) => all(m, row, true)),
    proteinSite: str(
      'Protein site',
      (m, row) => siteSortKey(m, sites(m, row)[0]),
      (m, row) =>
        sites(m, row)
          .map((s) => (s ? `${m.tables.proteins.accession[s.protein]} ${siteText(s)}` : ''))
          .join(';'),
    ),
  }
}

const proteins: Record<string, ColumnDef> = {
  accession: str('Accession', (m, p) => shown(m.tables.proteins.accession[p]), (m, p) => m.tables.proteins.accession[p]),
  // the gene name (GN=) of a UniProt-style description; '' without one
  gene: str('Gene', (m, p) => parseDescription(m.tables.proteins.description[p]).gene ?? ''),
  description: str('Description', (m, p) => m.tables.proteins.description[p]),
  // the best PSM score; the header names it (see `columnDef`)
  score: num('Score', (m, p) => m.tables.proteins.score[p]),
  length: num('Length', (m, p) => m.tables.proteins.sequence[p].length),
  coverage: num('Coverage (%)', (m, p) => m.protein.coverage[p], (m, p) => (m.protein.coverage[p] * 100).toFixed(1)),
  peptides: num('Peptides', (m, p) => m.protein.peptides[p]),
  psms: num('PSMs', (m, p) => m.protein.psms[p]),
  // NuXL: the cross-linked residues and the cross-link PSMs, at the search's cross-link FDR
  xlSites: num('XL sites', (m, p) => proteinXlSites(m)[p]),
  xlPsms: num('XL PSMs', (m, p) => m.protein.xlPsms[p]),
  foundIn: num('Found in', (m, p) => m.protein.foundIn[p]),
  // the fractions with a PSM (fractionated samples): how many, and which ("1;2;5")
  foundInFractions: num('Found in fractions', (m, p) => m.protein.foundInFractions[p]),
  fractionList: str('Fractions', (m, p) => fractionsOf(m, m.protein.inFraction, p).join(';')),
  contaminant: num('Contaminant', (m, p) => m.protein.contaminant[p]),
  decoy: num('Decoy', (m, p) => m.tables.proteins.decoy[p]),
}

const peptides: Record<string, ColumnDef> = {
  // ProForma, as the table has it: all modifications, fixed ones too
  peptide: str('Peptide', (m, k) => m.tables.peptides.proforma[k]),
  sequence: str('Sequence', (m, k) => m.tables.peptides.sequence[k]),
  // the same, as the Sequence column's sort key (the Peptide column sorts by "sequence": one sorted header at a time)
  residues: str('Sequence', (m, k) => m.tables.peptides.sequence[k]),
  length: num('Length', (m, k) => m.tables.peptides.sequence[k].length),
  proteins: str('Proteins', (m, k) => shown(accessions(m, k)[0]), (m, k) => accessions(m, k).join(';')),
  psms: num('PSMs', (_, k, c) => c.psms[k]),
  bestQ: num('Best PSM q-value', (m, k) => m.peptide.bestQ[k]),
  foundIn: num('Found in', (_, k, c) => c.foundIn[k]),
  foundInFractions: num('Found in fractions', (_, k, c) => c.foundInFractions[k]),
  fractionList: str('Fractions', (m, k, c) => fractionsOf(m, c.inFraction, k).join(';')),
  contaminant: num('Contaminant', (m, k) => m.peptide.contaminant[k]),
  decoy: num('Decoy', (m, k) => m.tables.peptides.decoy[k]),
  // NuXL: the nucleic acid adduct ('' none) and whether the peptide is a cross-link
  adduct: str('Adduct', (m, k) => m.tables.peptides.adduct[k]),
  crossLink: num('Cross-link', (m, k) => m.tables.peptides.isXL[k]),
  // where it is in its proteins; the cross-linked residue: where its sequence has the adduct
  ...positionColumns((_, k) => k, peptideSite),
  // its PSMs that the user accepted, rejected (curation.ts; all its PSMs, whatever the cutoffs)
  acceptedPsms: num('Accepted PSMs', (m, k) => peptideMarks(m).accepted[k]),
  rejectedPsms: num('Rejected PSMs', (m, k) => peptideMarks(m).rejected[k]),
}

const psms: Record<string, ColumnDef> = {
  // sorts by the file's position in the search, prints its name (without directories)
  file: label('File', (m, i) => m.tables.psms.file[i], (m, i) => baseName(m.tables.files[m.tables.psms.file[i]])),
  sample: label('Sample', (m, i) => m.psmSample[i], (m, i) => m.samples[m.psmSample[i]].label),
  // the fraction of its file as entered in the design (empty for a file without one)
  fraction: num('Fraction', (m, i) => psmFractionNumber(m, i)),
  nativeId: { ...str('Spectrum', (m, i) => m.tables.psms.nativeId[i]), natural: true },
  rt: num('RT (s)', (m, i) => m.tables.psms.rt[i]),
  mz: num('m/z', (m, i) => m.tables.psms.mz[i]),
  charge: num('Charge', (m, i) => m.tables.psms.charge[i]),
  // ProForma, as the peptide's (a localized adduct as its mass delta)
  peptide: str('Peptide', (m, i) => m.tables.peptides.proforma[m.tables.psms.peptide[i]]),
  sequence: str('Sequence', (m, i) => m.tables.peptides.sequence[m.tables.psms.peptide[i]]),
  residues: str('Sequence', (m, i) => m.tables.peptides.sequence[m.tables.psms.peptide[i]]),
  proteins: str(
    'Proteins',
    (m, i) => shown(accessions(m, m.tables.psms.peptide[i])[0]),
    (m, i) => accessions(m, m.tables.psms.peptide[i]).join(';'),
  ),
  // Percolator's score when every file was rescored, else NuXL's (NuXL:score); the header names it (see `columnDef`)
  score: num('Score', (m, i) => m.tables.psms.score[i]),
  qValue: num('q-value', (m, i) => m.tables.psms.qValue[i]),
  pep: num('PEP', (m, i) => m.tables.psms.pep[i]),
  precursorErrorPpm: num('Precursor error (ppm)', (m, i) => m.tables.psms.precursorErrorPpm[i]),
  isotopeError: num('Isotope error', (m, i) => m.tables.psms.isotopeError[i]),
  decoy: num('Decoy', (m, i) => m.tables.psms.decoy[i]),
  // NuXL: the cross-link facts of the PSM (psms.xl)
  crossLink: num('Cross-link', (m, i) => m.tables.psms.xl.isXL[i]),
  adduct: str('Adduct', (m, i) => m.tables.psms.xl.adduct[i]),
  adductMass: num('Adduct mass (Da)', (m, i) => (m.tables.psms.xl.adduct[i] === '' ? NaN : m.tables.psms.xl.adductMass[i])),
  nucleotide: str('Nucleotide', (m, i) => m.tables.psms.xl.nucleotide[i]),
  // the cross-linked residue, 1-based as a residue is named ('K9'); sorts by its position, '' when not localized
  site: label(
    'Site',
    (m, i) => (m.tables.psms.xl.site[i] >= 0 ? m.tables.psms.xl.site[i] + 1 : NaN),
    (m, i) => siteName(m, i),
  ),
  siteScore: num('Site score', (m, i) => m.tables.psms.xl.siteScore[i]),
  fdrGroup: str('FDR group', (m, i) => m.tables.psms.xl.fdrGroup[i]),
  // isobaric quantification: the precursor purity of the spectrum (the reporter channels are "reporter:<channel>")
  reporterPurity: num('Reporter purity', (m, i) => m.tables.psms.xl.reporterPurity[i]),
  // whether the roll-up uses the PSM ('yes'), else why not; sorts by the status (quant.ts)
  quantStatus: label(
    'Quantified',
    (m, i) => quantOf(m)?.status[i] ?? NaN,
    (m, i) => {
      const q = quantOf(m)
      return q ? statusWord(q, i) : ''
    },
  ),
  // its channels with a reporter ion (an intensity above 0), and their mean S/N over all channels (NaN: no S/N)
  reporterCount: num('Reporter ions', (m, i) => (m.tables.psms.xl.reporterChannels.length > 0 ? reporterCount(m, i) : NaN)),
  reporterMeanSN: num('Mean reporter S/N', (m, i) => meanReporterSN(m, i)),
  // label-free quantification: the MS1 intensity of the precursor's feature (NaN: not quantified)
  lfqIntensity: num('MS1 intensity', (m, i) => m.tables.psms.xl.lfqIntensity[i]),
  // where its peptide is in the proteins, and the cross-linked residue there (localized cross-links only)
  ...positionColumns((m, i) => m.tables.psms.peptide[i], psmSite),
  // the user's mark (curation.ts): sorts accepted, rejected, then the PSMs without a mark; prints its name
  curation: label('Curation', (m, i) => m.curation[i] || NaN, (m, i) => MARK_NAMES[m.curation[i]] ?? ''),
  curationNote: str('Curation note', (m, i) => m.curationNotes.get(i) ?? ''),
}

/** The cross-linked residue of PSM `i` with its 1-based position ('K9'); '' when not localized. */
export function siteName(m: ResultModel, i: number): string {
  const site = m.tables.psms.xl.site[i]
  if (site < 0) return ''
  const residue = m.tables.peptides.sequence[m.tables.psms.peptide[i]][site] ?? ''
  return `${residue}${site + 1}`
}

const tables: Record<Level, Record<string, ColumnDef>> = { proteins, peptides, psms }

/**
 * The column `id` of a level, or `undefined`. "sample:<n>" is the count of sample column n (proteins
 * and peptides; the protein counts are at the search's PSM FDR, the peptide counts are the third
 * argument of the getter). "reporter:<channel>" is the reporter ion intensity of a channel of the isobaric
 * quantification (PSMs), "reporterSN:<channel>" its signal-to-noise ratio (where the search has one).
 */
export function columnDef(m: ResultModel, level: Level, id: string): ColumnDef | undefined {
  if (id === 'score' && level !== 'peptides') {
    const name = m.rescored ? 'Percolator score' : 'NuXL score'
    return { ...tables[level].score, header: level === 'psms' ? name : `Best ${name}` }
  }
  if (Object.hasOwn(tables[level], id)) return tables[level][id]
  const channel = level === 'psms' ? reporterChannelOf(id) : null
  if (channel !== null) {
    const xl = m.tables.psms.xl
    const c = xl.reporterChannels.indexOf(channel)
    if (c < 0) return undefined
    const n = xl.reporterChannels.length
    return num(`Reporter ${channel}`, (m, i) => m.tables.psms.xl.reporterIntensity[i * n + c])
  }
  const snChannel = level === 'psms' ? reporterSNChannelOf(id) : null
  if (snChannel !== null) {
    const xl = m.tables.psms.xl
    const c = xl.reporterChannels.indexOf(snChannel)
    if (c < 0 || !hasReporterSN(xl)) return undefined
    const n = xl.reporterChannels.length
    return num(`Reporter ${snChannel} S/N`, (m, i) => m.tables.psms.xl.reporterSN[i * n + c])
  }
  if (level !== 'psms') {
    const quant = quantColumnDef(m, level, id) ?? lfqColumnDef(m, level, id)
    if (quant) return quant
  }
  const match = level !== 'psms' ? /^sample:(\d+)$/.exec(id) : null
  const sample = match ? Number(match[1]) : -1
  if (sample < 0 || sample >= m.samples.length) return undefined
  const nS = m.samples.length
  const header = m.samples[sample].label
  return level === 'proteins'
    ? num(header, (m, p) => m.protein.perSample[p * nS + sample])
    : num(header, (_, k, c) => c.perSample[k * nS + sample])
}

/**
 * The roll-up of an isobaric quantification on the Peptides and Proteins levels (quant.ts): "reporter:<key>" the
 * relative value of a channel of a plex, "reporterSum:<key>" its summed (normalized) intensity or S/N (the roll-up's
 * quantity), "reporterRaw:<key>" the sum before the normalization (quant-values.ts), "quantPsms" the quantified PSMs. Undefined for another id, or without quantification.
 */
function quantColumnDef(m: ResultModel, level: 'peptides' | 'proteins', id: string): ColumnDef | undefined {
  const q = quantOf(m)
  if (!q) return undefined
  const rollup = (m: ResultModel) => (level === 'peptides' ? quantOf(m)!.peptide : quantOf(m)!.protein)
  if (id === 'quantPsms') return num('Quantified PSMs', (m, k) => rollup(m).psms[k])
  const sum = id.startsWith('reporterSum:')
  const raw = id.startsWith('reporterRaw:')
  const key = sum || raw ? id.slice(12) : reporterChannelOf(id)
  const col = key === null ? -1 : q.columns.findIndex((c) => c.key === key)
  if (col < 0) return undefined
  const n = q.columns.length
  const { label, condition } = q.columns[col]
  // "EGF 1 (127N)"; a channel without a condition is named by itself ("127N", with several plexes "127N · plex 1")
  const header = condition === null ? label : `${label} (${q.channels[q.columns[col].channel].channel})`
  const quantity = quantityName(q)
  if (raw) return num(`${header} raw ${quantity}`, (m, k) => rawOf(rollup(m).sum, quantOf(m)!.factors)[k * n + col])
  return sum
    ? num(`${header} ${quantity}`, (m, k) => rollup(m).sum[k * n + col])
    : num(header, (m, k) => rollup(m).relative[k * n + col])
}

/**
 * The roll-up of a label-free quantification on the Peptides and Proteins levels (lfq.ts): "lfq:<s>" the normalized
 * MS1 intensity of sample column s, "lfqRaw:<s>" the one before the normalization (quant-values.ts), "lfqIons" the
 * quantified precursor ions. Undefined for another id, or without one.
 */
function lfqColumnDef(m: ResultModel, level: 'peptides' | 'proteins', id: string): ColumnDef | undefined {
  if (!lfqOf(m)) return undefined
  const rollup = (m: ResultModel) => (level === 'peptides' ? lfqOf(m)!.peptide : lfqOf(m)!.protein)
  if (id === 'lfqIons') return num('Quantified precursor ions', (m, k) => rollup(m).ions[k])
  const raw = id.startsWith('lfqRaw:')
  const s = lfqColumnOf(raw ? `lfq:${id.slice(7)}` : id)
  if (s < 0 || s >= m.samples.length) return undefined
  const nS = m.samples.length
  if (raw) return num(`${m.samples[s].label} raw MS1 intensity`, (m, k) => rawOf(rollup(m).intensity, lfqOf(m)!.factors)[k * nS + s])
  return num(`${m.samples[s].label} MS1 intensity`, (m, k) => rollup(m).intensity[k * nS + s])
}

/**
 * The ids of `columns` with "samples" replaced by "sample:0" ... "sample:<n - 1>", "reporters" by the reporter
 * channels of the PSMs ("reporter:126", ...) and "reporterSN" by their S/N ("reporterSN:126", ...; PSMs of a search
 * with S/N), on the Peptides and Proteins levels by the roll-up's relative values and
 * intensities. Unknown ids throw.
 */
export function expandColumns(m: ResultModel, level: Level, columns: string[]): string[] {
  const ids: string[] = []
  for (const id of columns) {
    if (id === 'samples' && level !== 'psms') for (let s = 0; s < m.samples.length; s++) ids.push(`sample:${s}`)
    else if (id === reportersColumn && level === 'psms') for (const c of m.tables.psms.xl.reporterChannels) ids.push(reporterId(c))
    else if (id === reporterSNColumn && level === 'psms') {
      if (hasReporterSN(m.tables.psms.xl)) for (const c of m.tables.psms.xl.reporterChannels) ids.push(reporterSNId(c))
    } else if (id === reportersColumn) for (const c of quantOf(m)?.columns ?? []) ids.push(reporterId(c.key), `reporterSum:${c.key}`)
    else if (id === lfqColumn && level !== 'psms') for (let s = 0; lfqOf(m) && s < m.samples.length; s++) ids.push(lfqId(s))
    else if (columnDef(m, level, id)) ids.push(id)
    else throw new Error(`Unknown column "${id}" of the ${level} table`)
  }
  return ids
}
