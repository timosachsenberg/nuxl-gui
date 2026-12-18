// The columns of the three results tables, without their cells (the table components add those):
// headers, groups, widths, sort keys and the CSV columns they export. The CSV of a view writes the
// visible columns, in their order, as `columns.ts` defines them.

import { formatPercent, formatQ } from '../format/fdr'
import { displaySettings } from '../format/settings.svelte'
import { columnDef } from './columns'
import { parseDescription, sampleHeader } from './display'
import type { Level, ResultModel } from './model'
import { lfqColumn, lfqColumnOf, lfqId, lfqOf } from './lfq'
import { quantColumnId, quantityName, quantOf } from './quant'
import { quantSortKey } from './quant-values'
import { hasReporterSN, reporterChannelOf, reporterId, reportersColumn, reporterSNChannelOf, reporterSNColumn, reporterSNId } from './reporters'

export type ColumnSpec = {
  id: string
  header: string
  /** The group header above the column (per-sample columns: their condition). */
  group?: string
  /** Pixels, or 'auto' for the one column that takes the rest of the width. */
  width: number | 'auto'
  align: 'left' | 'right'
  /** The `columns.ts` id the column sorts by; none: not sortable. */
  sortKey?: string
  /** The `columns.ts` ids the column writes to a CSV file (none: not exported). */
  csv?: string[]
  /** A tooltip of the header (what the numbers count). */
  title?: string
  /** The sort button's accessible name when the header is not enough (sample "1" is "control 1"). */
  ariaLabel?: string
  /** The Columns menu can hide it; 'hidden': hidden until shown. */
  optional?: 'shown' | 'hidden'
}

/** The tooltip of a spectrum column: how it sorts (the PSM table and the protein panel share it). */
export const spectrumTitle = 'Sorts by scan number if every spectrum has one. Otherwise sorts by native ID in natural order, so scan 2 comes before scan 10.'

/** The columns of where a peptide is in its proteins (PSM and Peptides tables, `positions.ts`), after the Proteins column. */
function positionSpecs(site: string): ColumnSpec[] {
  const first = 'In the first protein of the Proteins column; sorts by protein, then position. +n: more occurrences (all in the tooltip and the CSV). ?: as the search recorded it, not confirmed by the protein’s sequence.'
  return [
    col('proteinStart', 'Start', 72, 'right', { optional: 'shown', title: `First residue of the peptide in the protein (1-based). ${first}` }),
    col('proteinEnd', 'End', 72, 'right', { optional: 'shown', title: `Last residue of the peptide in the protein (1-based, inclusive). ${first}` }),
    col('proteinSite', 'Protein site', 140, 'left', { optional: 'shown', title: `Cross-linked residue in the protein (${site}). ${first}` }),
  ]
}

const sequenceSpec = (): ColumnSpec =>
  col('sequence', 'Sequence', 150, 'left', { sortKey: 'residues', optional: 'shown', title: 'The residues of the peptide, without modifications or adduct' })

/** The pseudo-id of the Columns menu that hides all per-sample columns. */
export const samplesColumn = 'samples'

const isSample = (id: string) => id.startsWith('sample:')

function col(id: string, header: string, width: number | 'auto', align: 'left' | 'right', more: Partial<ColumnSpec> = {}): ColumnSpec {
  return { id, header, width, align, sortKey: id, csv: [id], ...more }
}

/** The per-sample count columns, in the order of the model, grouped by condition. */
function sampleSpecs(m: ResultModel): ColumnSpec[] {
  return m.samples.map((s) =>
    col(`sample:${s.index}`, sampleHeader(s), 56, 'right', { group: s.condition ?? undefined, title: s.label, ariaLabel: s.label }),
  )
}

/** The reporter ion intensity columns of an isobaric quantification (PSMs), in the order of the labels. */
function reporterSpecs(m: ResultModel): ColumnSpec[] {
  const title = (c: string) =>
    `Reporter ion intensity of channel ${c} (OpenNuXL’s isobaric quantification of the spectrum; not normalized). “–”: the spectrum was not quantified`
  return m.tables.psms.xl.reporterChannels.map((c) =>
    col(reporterId(c), c, 76, 'right', { group: 'Reporter ions', title: title(c), ariaLabel: `Reporter ${c}` }),
  )
}

/**
 * The reporter ion S/N columns of an isobaric quantification (PSMs), in the order of the labels; none when no PSM of the
 * search has an S/N (spectra without the noise the instrument sampled).
 */
function reporterSNSpecs(m: ResultModel): ColumnSpec[] {
  const xl = m.tables.psms.xl
  if (!hasReporterSN(xl)) return []
  const title = (c: string) =>
    `Signal-to-noise ratio of the reporter ion of channel ${c}: its intensity to the noise the instrument sampled (Thermo Orbitrap), as OpenNuXL computes it. “–”: unknown (a spectrum without noise data, or not quantified)`
  return xl.reporterChannels.map((c) => col(reporterSNId(c), c, 64, 'right', { group: 'Reporter S/N', title: title(c), ariaLabel: `Reporter ${c} S/N` }))
}

/** The width of a quantity column that shows only its bar (Columns → Numbers off). */
const BAR_ONLY_WIDTH = 34

/**
 * The roll-up of an isobaric quantification on the Peptides and Proteins tables (quant.ts): the quantified PSMs, and per
 * channel of each plex the relative value (1 is average; to the reference channels where there are any); the CSV also
 * writes the summed intensities.
 */
function quantSpecs(m: ResultModel, level: 'peptides' | 'proteins'): ColumnSpec[] {
  const q = quantOf(m)
  if (!q) return []
  const what = level === 'proteins' ? 'its peptides without cross-link (the protein’s amount)' : 'its PSMs'
  const values = `reporter ion ${quantityName(q, true)}`
  const how = q.normalized ? `median-normalized ${values}` : `${values} (not normalized)`
  const base = q.channels.some((c) => c.reference) ? 'the reference channels of the plex' : 'the mean of the plex’s channels'
  const counted = `PSMs within the search’s cutoffs with a reporter signal and a precursor purity of at least ${q.minPurity}`
  // what the cells show (the display setting; read here, so that the specs follow it)
  const mode = displaySettings.quantValues
  const barsOnly = displaySettings.quantBarsOnly
  const groupSuffix = { relative: null, normalized: 'normalized', raw: 'raw' }[mode]
  return [
    col('quantPsms', 'Quant. PSMs', 96, 'right', { optional: 'shown', title: `Quantified ${counted}` }),
    ...q.columns.map((c) => {
      // the plex is the group's: the header is the channel's sample ("EGF 1"), the full label in its aria label
      const header = q.channels[c.channel].label
      const channel = `Channel ${q.channels[c.channel].channel}${c.reference ? ' (reference)' : ''}`
      const shown = {
        relative: `the summed ${how} of ${what}, relative to ${base} (1 is average)`,
        normalized: `the summed ${how} of ${what}`,
        raw: `the summed ${values} of ${what}, before the normalization`,
      }[mode]
      // an intensity ("979,261") needs more room than a relative value ("0.98"); only bars need little, and the
      // header is the sample's replicate, its condition in the bar's colour and the tooltip ("EGF 1" → "1")
      const short = barsOnly && c.condition !== null && header.startsWith(`${c.condition} `) ? header.slice(c.condition.length + 1) : header
      const width = barsOnly ? BAR_ONLY_WIDTH : Math.max(mode === 'relative' ? 76 : 100, Math.ceil(24 + 7.5 * header.length))
      return col(quantColumnId(c), short, width, 'right', {
        group: ['Reporter ions', q.plexes.length > 1 ? q.plexes[c.plex].label : null, groupSuffix].filter((x) => x).join(' · '),
        sortKey: quantSortKey(quantColumnId(c), mode),
        csv: [quantColumnId(c), `reporterSum:${c.key}`],
        title: `${barsOnly ? `${c.label}. ` : ''}${channel}: ${shown}. Counts the quantified ${counted}. The CSV writes the relative values and the sums. Columns → Quantities: what the table shows.`,
        ariaLabel: `Reporter ${c.label}`,
      })
    }),
  ]
}

/**
 * The roll-up of a label-free quantification on the Peptides and Proteins tables (lfq.ts): the quantified precursor
 * ions, and per sample column the normalized MS1 intensity.
 */
function lfqSpecs(m: ResultModel, level: 'peptides' | 'proteins'): ColumnSpec[] {
  const q = lfqOf(m)
  if (!q) return []
  const what =
    level === 'proteins'
      ? 'the summed intensities of its peptides without cross-link (each once: the protein’s amount)'
      : 'the summed intensities of its precursor ions (charges)'
  const ions = 'precursor ions (peptide, charge and file) of PSMs within the search’s cutoffs that OpenNuXL quantified in the MS1 spectra'
  const norm =
    q.normalizedBy > 0 && m.samples.length > 1
      ? 'median-normalized on the peptides without cross-link and contaminant'
      : 'not normalized'
  const fractions = m.fractions.length > 1 ? ' A sample’s fractions are summed.' : ''
  // the display setting (read here, so that the specs follow it)
  const raw = displaySettings.quantValues === 'raw'
  return [
    col('lfqIons', 'Quant. ions', 96, 'right', { optional: 'shown', title: `Quantified ${ions}` }),
    ...m.samples.map((s) => {
      const header = sampleHeader(s)
      // over narrow columns of bars only, the short name
      const group = displaySettings.quantBarsOnly ? (raw ? 'Raw MS1' : 'MS1') : raw ? 'Raw MS1 intensity' : 'MS1 intensity'
      const width = displaySettings.quantBarsOnly ? BAR_ONLY_WIDTH : Math.max(84, Math.ceil(24 + 7.5 * header.length))
      return col(lfqId(s.index), header, width, 'right', {
        group: s.condition ? `${group} · ${s.condition}` : group,
        sortKey: quantSortKey(lfqId(s.index), displaySettings.quantValues),
        title: `${s.label}: ${raw ? 'raw ' : ''}MS1 intensity (label-free), ${what}; ${raw ? 'before the normalization' : norm}.${fractions} “–”: no quantified precursor ion in this sample. Columns → Quantities: what the table shows.`,
        ariaLabel: `MS1 intensity ${s.label}`,
      })
    }),
  ]
}

/**
 * The "Fractions" column of the Proteins and Peptides tables, when fractions were entered in the design: in how many
 * fractions the row has a PSM, of any sample. Shown when the samples were fractionated (more than one fraction
 * number), else hidden until shown.
 */
function fractionSpecs(m: ResultModel, counted: string): ColumnSpec[] {
  if (m.fractions.length === 0) return []
  const title = `Fractions with a PSM, out of ${m.fractions.length} (the fraction numbers entered in the design; a fraction counts if any sample’s file of it has a PSM, a file without one counts in none). ${counted} The tooltip and the CSV list them.`
  return [
    col('foundInFractions', 'Fractions', 90, 'left', {
      csv: ['foundInFractions', 'fractionList'],
      optional: m.fractions.length > 1 ? 'shown' : 'hidden',
      title,
    }),
  ]
}

/** The columns of a level's table. */
export function columnSpecs(m: ResultModel, level: Level): ColumnSpec[] {
  const nSamples = new Set(m.columnSample).size
  const foundTitle = `Biological samples with a PSM, out of ${nSamples}. Each condition and replicate is one sample.`
  const fractionated = m.fractions.length > 1
  if (level === 'proteins') {
    const atSearch = `Counted at the search's PSM FDR (${formatPercent(m.psmFdr)}, ${formatQ(m.psmFdr)})`
    const atXl = `at the search's cross-link FDR (${formatPercent(m.xlFdr)}, ${formatQ(m.xlFdr)})`
    return [
      col('accession', 'Accession', 160, 'left'),
      col('gene', 'Gene', 84, 'left', { optional: 'shown' }),
      col('description', 'Description', 'auto', 'left'),
      col('coverage', 'Coverage', 112, 'left', { title: `Residues covered by peptides with PSMs at the search's PSM FDR` }),
      col('peptides', 'Peptides', 90, 'right', { title: atSearch }),
      col('psms', 'PSMs', 84, 'right', { title: atSearch }),
      col('xlSites', 'XL sites', 84, 'right', { optional: 'shown', title: `Cross-linked residues of the protein: where its localized cross-link PSMs put the nucleic acid, ${atXl}` }),
      col('xlPsms', 'XL PSMs', 84, 'right', { optional: 'shown', title: `Cross-link PSMs ${atXl}` }),
      ...sampleSpecs(m).map((s) => ({ ...s, title: `${s.title}. ${atSearch}` })),
      col('foundIn', 'Found in', 84, 'left', { title: foundTitle }),
      ...fractionSpecs(m, `${atSearch}.`),
      ...quantSpecs(m, 'proteins'),
      ...lfqSpecs(m, 'proteins'),
      col('score', columnDef(m, 'proteins', 'score')!.header, 170, 'right', { optional: 'hidden' }),
      col('length', 'Length', 70, 'right', { optional: 'hidden', title: 'Residues' }),
    ]
  }
  if (level === 'peptides') {
    return [
      col('peptide', 'Peptide', 'auto', 'left', { sortKey: 'sequence' }),
      sequenceSpec(),
      col('adduct', 'Adduct', 150, 'left', { csv: ['adduct', 'crossLink'], optional: 'shown', title: 'Nucleic acid adduct of the precursor (OpenNuXL)' }),
      col('proteins', 'Proteins', 190, 'left'),
      ...positionSpecs('where the peptide’s sequence has the adduct; empty when it is not localized'),
      col('psms', 'PSMs', 84, 'right', { title: 'PSMs that pass the Best PSM q-value filter' }),
      ...sampleSpecs(m),
      col('foundIn', 'Found in', 84, 'left', { title: foundTitle }),
      ...fractionSpecs(m, 'Counts the PSMs that pass the Best PSM q-value filter.'),
      ...quantSpecs(m, 'peptides'),
      ...lfqSpecs(m, 'peptides'),
      col('bestQ', 'Best PSM q-value', 148, 'right'),
      col('curation', 'Curation', 96, 'left', {
        sortKey: 'acceptedPsms',
        csv: ['acceptedPsms', 'rejectedPsms'],
        optional: 'shown',
        title: 'Its PSMs that you accepted (✓) and rejected (✗), whatever the cutoffs. Sorts by the accepted ones',
      }),
      col('length', 'Length', 70, 'right', { optional: 'hidden' }),
    ]
  }
  return [
    col('peptide', 'Peptide', 'auto', 'left', { sortKey: 'sequence' }),
    sequenceSpec(),
    col('adduct', 'Adduct', 150, 'left', { csv: ['crossLink', 'adduct', 'adductMass', 'nucleotide'], optional: 'shown', title: 'Nucleic acid adduct of the precursor (OpenNuXL)' }),
    col('site', 'Site', 64, 'left', { csv: ['site', 'siteScore'], optional: 'shown', title: 'Cross-linked residue (OpenNuXL’s best localization)' }),
    col('proteins', 'Proteins', 150, 'left'),
    ...positionSpecs('OpenNuXL’s best localization; “–” when it is not localized, the possible residues in the tooltip'),
    col('sample', 'Sample', 96, 'left'),
    ...(m.fractions.length > 0
      ? [
          col('fraction', 'Fraction', 76, 'right', {
            optional: fractionated ? 'shown' : 'hidden',
            title: 'The fraction of the PSM’s file (the experimental design’s Fraction); empty for a file without one',
          }),
        ]
      : []),
    col('scan', 'Spectrum', 90, 'left', { sortKey: 'nativeId', csv: ['nativeId'], title: spectrumTitle }),
    col('charge', 'z', 44, 'right', { title: 'Charge' }),
    col('mz', 'm/z', 94, 'right'),
    col('rt', 'RT (min)', 84, 'right', { title: 'Retention time. The CSV file has it in seconds.' }),
    col('precursorError', 'Error (ppm)', 106, 'right', { sortKey: 'precursorErrorPpm', csv: ['precursorErrorPpm'], title: 'Precursor mass error' }),
    col('score', columnDef(m, 'psms', 'score')!.header, 130, 'right'),
    col('qValue', 'q-value', 90, 'right'),
    ...reporterSpecs(m),
    ...reporterSNSpecs(m),
    ...(m.tables.psms.xl.reporterChannels.length > 0
      ? [
          col('reporterPurity', 'Purity', 70, 'right', {
            optional: 'shown',
            title: 'Precursor purity of the spectrum: the share of the precursor in its isolation window (isobaric quantification)',
          }),
          col('reporterCount', 'Reporters', 82, 'right', {
            optional: 'shown',
            title: 'Reporter ions of the spectrum: its channels with an intensity above 0',
          }),
          ...(hasReporterSN(m.tables.psms.xl)
            ? [
                col('reporterMeanSN', 'Mean S/N', 82, 'right', {
                  optional: 'shown',
                  title: 'Mean reporter ion S/N over all channels (0 for a channel without a reporter ion). “–”: the spectrum has no S/N (no noise sampled by the instrument at the reporter ions)',
                }),
              ]
            : []),
          col('quantStatus', 'Quant.', 96, 'left', {
            optional: 'shown',
            title: 'Whether the roll-up of the Peptides and Proteins tables uses the PSM (“yes”), else why not: not counted (a decoy, beyond the search’s cutoffs), no signal, low purity, few reporters, no S/N, low S/N (the Samples tab’s reporter channel options)',
          }),
        ]
      : []),
    ...(m.tables.psms.xl.lfq
      ? [
          col('lfqIntensity', 'MS1 intensity', 112, 'right', {
            optional: 'shown',
            title: 'MS1 intensity of the precursor ion: the feature OpenNuXL’s label-free quantification found for it in the MS1 spectra (not normalized). “–”: not quantified',
          }),
        ]
      : []),
    col('curation', 'Curation', 96, 'left', { optional: 'shown', title: 'Your mark of the PSM: accepted or rejected (the PSM view, keys A and R)' }),
    col('note', 'Note', 180, 'left', { sortKey: 'curationNote', csv: ['curationNote'], optional: 'hidden', title: 'Your note on the PSM (the PSM view)' }),
    col('pep', 'PEP', 70, 'right', { optional: 'hidden', title: 'Posterior error probability (Percolator)' }),
    col('fdrGroup', 'FDR group', 96, 'left', { optional: 'hidden', title: 'The target-decoy group of the PSM’s q-value: peptides, cross-links (short cross-links can be their own)' }),
    col('file', 'File', 160, 'left', { optional: fractionated ? 'shown' : 'hidden', title: 'The searched file of the PSM' }),
    col('isotopeError', 'Isotope error', 110, 'right', { optional: 'hidden' }),
  ]
}

/**
 * The columns hidden at first: the optional ones marked 'hidden', the gene column when no
 * description names a gene (GN=), and the description column when the FASTA has no descriptions (bare headers).
 */
export function defaultHidden(specs: ColumnSpec[], m: ResultModel): string[] {
  const hidden: string[] = []
  for (const s of specs) {
    if (s.id === 'gene') {
      const named = m.tables.proteins.description.some((d) => parseDescription(d).gene !== null)
      if (!named) hidden.push(s.id)
    } else if (s.id === 'description') {
      if (m.tables.proteins.description.every((d) => parseDescription(d).name === '')) hidden.push(s.id)
    } else if (s.optional === 'hidden') {
      hidden.push(s.id)
    }
  }
  return hidden
}

/**
 * The columns not hidden; "samples" in `hidden` stands for all per-sample columns, "reporters" for all reporter
 * channels, "reporterSN" for all their S/N, "lfq" for all per-sample MS1 intensities.
 */
export function visibleSpecs(specs: ColumnSpec[], hidden: readonly string[]): ColumnSpec[] {
  const noSamples = hidden.includes(samplesColumn)
  const noReporters = hidden.includes(reportersColumn)
  const noSN = hidden.includes(reporterSNColumn)
  const noLfq = hidden.includes(lfqColumn)
  return specs.filter(
    (s) =>
      !hidden.includes(s.id) &&
      !(noSamples && isSample(s.id)) &&
      !(noReporters && reporterChannelOf(s.id) !== null) &&
      !(noSN && reporterSNChannelOf(s.id) !== null) &&
      !(noLfq && lfqColumnOf(s.id) >= 0),
  )
}

/** The `columns.ts` ids the CSV of these columns writes, in their order. */
export function csvColumns(specs: ColumnSpec[]): string[] {
  return specs.flatMap((s) => s.csv ?? [])
}
