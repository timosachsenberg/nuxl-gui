import { describe, expect, it } from 'vitest'
import type { ChannelDesign } from '../design/channels'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { buildModel } from './model'
import { crossLinkedSites } from './protein'
import {
  FEW_REPORTERS,
  LOW_PURITY,
  LOW_SN,
  meanReporterSN,
  NO_SIGNAL,
  NO_SN,
  NOT_COUNTED,
  normalizedIntensity,
  psmRelative,
  QUANTIFIED,
  quantityName,
  quantOf,
  reporterCount,
  rollupOf,
  snMissingText,
  snUnavailable,
  statusText,
  statusWord,
} from './quant'
import { makeTables, type PsmSpec } from './synthetic'
import { columnSpecs } from './table-columns'

const CHANNELS = ['126', '127N', '127C', '128N']

// P1: AAAAAK and CCCCCK (peptides), CCCCCK with U-H2O (a cross-link at C8); P2: DDDDDK; a contaminant: EEEEEK.
function tables(psms: PsmSpec[], files = ['plex.mzML']) {
  return makeTables({
    files,
    reporterChannels: CHANNELS,
    proteins: [
      { accession: 'P1', sequence: 'AAAAAKCCCCCK' },
      { accession: 'P2', sequence: 'DDDDDK' },
      { accession: 'CON__P3', sequence: 'EEEEEK' },
    ],
    peptides: [
      { sequence: 'AAAAAK', proteins: [0] },
      { sequence: 'CCCCCK', proteins: [0] },
      { sequence: 'CCCCCK', adduct: 'U-H2O', proteins: [0] },
      { sequence: 'DDDDDK', proteins: [1] },
      { sequence: 'EEEEEK', proteins: [2] },
    ],
    psms,
  })
}

const PSMS: PsmSpec[] = [
  { peptide: 0, reporters: [100, 200, 300, 400], purity: 0.9 },
  { peptide: 0, reporters: [100, 200, 300, 400] }, // no purity: counts
  { peptide: 1, reporters: [400, 300, 200, 100], purity: 0.8 },
  { peptide: 2, site: 1, reporters: [10, 10, 10, 70], purity: 0.9 }, // a cross-link at C8 of P1
  { peptide: 2, site: 1 }, // no reporter ions
  { peptide: 1, reporters: [1000, 1000, 1000, 1000], purity: 0.3 }, // below the minimum purity
  { peptide: 0, reporters: [100, 100, 100, 100], qValue: 0.5 }, // beyond the cutoff
  { peptide: 3, reporters: [50, 50, 50, 50], purity: 1 },
  { peptide: 4, reporters: [1e6, 1, 1, 1], purity: 1 }, // a contaminant: not in the normalization
]

function model(channels: ChannelDesign | null, psms = PSMS) {
  const t = tables(psms)
  return buildModel(t, resolveDesign([input('plex.mzML')]), { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1, channels })
}

const near = (a: ArrayLike<number>, b: number[]) => {
  expect(a.length).toBe(b.length)
  b.forEach((v, i) => (v !== v ? expect(a[i]).toBeNaN() : expect(a[i]).toBeCloseTo(v, 9)))
}

describe('the roll-up of the reporter ions', () => {
  it('quantifies the targets within the cutoffs with a signal and enough purity', () => {
    const q = quantOf(model({ channels: [], normalize: false }))!
    expect(Array.from(q.status)).toEqual([QUANTIFIED, QUANTIFIED, QUANTIFIED, QUANTIFIED, NO_SIGNAL, LOW_PURITY, NOT_COUNTED, QUANTIFIED, QUANTIFIED])
    expect(q.quantified).toBe(6)
    expect(q.minPurity).toBe(0.5)
    expect(statusText(q, 5)).toBe('Not quantified: its precursor purity is below 0.5.')
    expect(statusText(q, 0)).toBeNull()
    // a lower minimum takes the PSM in
    expect(quantOf(model({ channels: [], normalize: false, minPurity: 0.2 }))!.status[5]).toBe(QUANTIFIED)
  })

  it('sums the PSMs per peptide, a cross-linked peptide on its own row', () => {
    const q = quantOf(model({ channels: [], normalize: false }))!
    expect(q.columns.map((c) => c.key)).toEqual(CHANNELS)
    expect(Array.from(q.peptide.psms)).toEqual([2, 1, 1, 1, 1])
    near(q.peptide.sum.subarray(0, 4), [200, 400, 600, 800])
    near(q.peptide.sum.subarray(8, 12), [10, 10, 10, 70])
    // relative: to the mean of the channels (500)
    near(q.peptide.relative.subarray(0, 4), [0.4, 0.8, 1.2, 1.6])
  })

  it('sums a protein over its peptides without cross-link', () => {
    const q = quantOf(model({ channels: [], normalize: false }))!
    expect(Array.from(q.protein.psms)).toEqual([3, 1, 1])
    near(q.protein.sum.subarray(0, 4), [600, 700, 800, 900])
  })

  it('relates to the reference channels when there are any', () => {
    const q = quantOf(model({ channels: [{ channel: '128N', condition: 'Pool', reference: true }], normalize: false }))!
    near(q.protein.relative.subarray(0, 4), [600 / 900, 700 / 900, 800 / 900, 1])
    expect(q.columns[3]).toMatchObject({ label: 'Pool 1', reference: true, condition: 'Pool' })
    expect(q.columns[0]).toMatchObject({ label: '126', reference: false, condition: null })
  })

  it('a cross-linked site sums its localized, quantified PSMs', () => {
    const m = model({ channels: [], normalize: false })
    const q = quantOf(m)!
    const [site] = crossLinkedSites(m, 0)
    expect(site.position).toBe(7)
    expect(site.rows).toEqual([3, 4])
    const r = rollupOf(m, q, site.rows)
    expect(r.psms).toBe(1)
    near(r.sum, [10, 10, 10, 70])
    near(r.relative, [0.4, 0.4, 0.4, 2.8])
  })

  it('normalizes the channels by the median of the peptide PSMs, without cross-links and contaminants', () => {
    const m = model({ channels: [] })
    const q = quantOf(m)!
    expect(q.normalized).toBe(true)
    expect(q.normalizedBy[0]).toBe(4) // PSMs 0, 1, 2 and 7
    // after it, the median of each channel over those PSMs is the same
    const medians = CHANNELS.map((_, c) => {
      const logs = [0, 1, 2, 7].map((i) => Math.log2(normalizedIntensity(m, q, i, c))).sort((a, b) => a - b)
      return (logs[1] + logs[2]) / 2
    })
    for (const v of medians) expect(v).toBeCloseTo(medians[0], 9)
    // and their mean is that of the raw medians: log2 of 100, 200, √60000, 200
    const target = (Math.log2(100) + Math.log2(200) + Math.log2(Math.sqrt(60000)) + Math.log2(200)) / 4
    expect(medians[0]).toBeCloseTo(target, 9)
    expect(q.factors[0]).toBeCloseTo(2 ** (target - Math.log2(100)), 9)
    // a PSM's relative values are of its normalized intensities
    const rel = psmRelative(m, q, 3)
    const values = CHANNELS.map((_, c) => normalizedIntensity(m, q, 3, c))
    const mean = values.reduce((a, b) => a + b, 0) / 4
    near(rel, values.map((v) => v / mean))
  })

  it('each plex is a column group of its own; a row without PSMs in a plex has none there', () => {
    const t = tables(
      [
        { peptide: 0, file: 0, reporters: [1, 2, 3, 4], purity: 1 },
        { peptide: 0, file: 1, reporters: [4, 3, 2, 1], purity: 1 },
        { peptide: 1, file: 1, reporters: [5, 5, 5, 5], purity: 1 },
      ],
      ['plex1.mzML', 'plex2.mzML'],
    )
    const design = resolveDesign([input('plex1.mzML', { condition: 'TMT', replicate: 1 }), input('plex2.mzML', { condition: 'TMT', replicate: 2 })])
    const m = buildModel(t, design, { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1, channels: { channels: [{ channel: '126', condition: 'EGF' }], normalize: false } })
    const q = quantOf(m)!
    expect(q.plexes.map((p) => p.label)).toEqual(['TMT 1', 'TMT 2'])
    expect(q.columns.map((c) => c.key)).toEqual(['1/126', '1/127N', '1/127C', '1/128N', '2/126', '2/127N', '2/127C', '2/128N'])
    expect(q.columns[4].label).toBe('EGF 1 · TMT 2')
    // in the table the plex is the group, the header the channel's sample
    const spec = columnSpecs(m, 'peptides').find((c) => c.id === 'reporter:2/126')!
    expect([spec.header, spec.group, spec.ariaLabel]).toEqual(['EGF 1', 'Reporter ions · TMT 2', 'Reporter EGF 1 · TMT 2'])
    near(q.peptide.sum.subarray(0, 8), [1, 2, 3, 4, 4, 3, 2, 1])
    near(q.peptide.sum.subarray(8, 16), [NaN, NaN, NaN, NaN, 5, 5, 5, 5])
    near(q.peptide.relative.subarray(8, 16), [NaN, NaN, NaN, NaN, 1, 1, 1, 1])
    // the fractions of a plex are one plex
    const fractions = resolveDesign([input('a.mzML', { condition: 'TMT', fraction: 1 }), input('b.mzML', { condition: 'TMT', fraction: 2 })])
    const one = buildModel(tables([{ peptide: 0, file: 0, reporters: [1, 1, 1, 1] }, { peptide: 0, file: 1, reporters: [1, 1, 1, 1] }], ['a.mzML', 'b.mzML']), fractions, {
      showTechReplicates: false,
      psmFdr: 0.01,
      proteinFdr: 1,
    })
    expect(quantOf(one)!.plexes).toHaveLength(1)
    near(quantOf(one)!.peptide.sum.subarray(0, 4), [2, 2, 2, 2].map((v) => v))
  })

  it('sums the intensities by default; the S/N only when asked and every quantified PSM has one', () => {
    // every PSM with a reporter signal has an S/N (an S/N of 0 in a channel is a value; the PSM without signal has none)
    const withSN = PSMS.map((p) => (p.reporters ? { ...p, sn: p.reporters.map((v) => v / 10) } : p))
    const intensities = quantOf(model({ channels: [], normalize: false }, withSN))!
    expect([intensities.quantity, intensities.snAvailable, intensities.snMissing]).toEqual(['intensity', true, 0])
    near(intensities.peptide.sum.subarray(0, 4), [200, 400, 600, 800])
    expect(snUnavailable(intensities)).toBeNull()
    const m = model({ channels: [], normalize: false, quantity: 'sn' }, withSN)
    const q = quantOf(m)!
    expect([q.quantity, quantityName(q), quantityName(intensities, true)]).toEqual(['sn', 'S/N', 'intensities'])
    expect(Array.from(q.status)).toEqual(Array.from(intensities.status))
    near(q.peptide.sum.subarray(0, 4), [20, 40, 60, 80])
    near(q.peptide.relative.subarray(0, 4), [0.4, 0.8, 1.2, 1.6])
    near(q.protein.sum.subarray(0, 4), [60, 70, 80, 90])
    expect(normalizedIntensity(m, q, 3, 3)).toBe(7)
    // normalized by the medians of the S/N: here a tenth of the intensities, so the same factors
    const normalized = quantOf(model({ channels: [], quantity: 'sn' }, withSN))!
    expect(normalized.factors[0]).not.toBe(1)
    near(normalized.factors, Array.from(quantOf(model({ channels: [] }, withSN))!.factors))
    // an S/N that is 0 or below in every channel (the baseline subtracted): no signal
    const low = withSN.map((p, i) => (i === 7 ? { ...p, sn: [0, -1, 0, 0] } : p))
    const lq = quantOf(model({ channels: [], normalize: false, quantity: 'sn' }, low))!
    expect(lq.status[7]).toBe(NO_SIGNAL)
    expect(statusText(lq, 7)).toBe('Not quantified: the spectrum has no reporter ion S/N above 0.')
  })

  it('sums the S/N also when some PSMs have none: those are not quantified; the intensities when the search has none', () => {
    // PSM 0 (quantified by its intensities) without S/N; PSM 6 (beyond the cutoff) without one does not count
    const someSN = PSMS.map((p, i) => (p.reporters && i !== 0 && i !== 6 ? { ...p, sn: p.reporters.map((v) => v / 10) } : p))
    const byIntensity = quantOf(model({ channels: [], normalize: false }, someSN))!
    expect([byIntensity.quantity, byIntensity.snAvailable, byIntensity.snMissing]).toEqual(['intensity', true, 1])
    expect(byIntensity.status[0]).toBe(QUANTIFIED) // summing the intensities, the S/N does not matter
    near(byIntensity.peptide.sum.subarray(0, 4), [200, 400, 600, 800])
    expect(snMissingText(byIntensity)).toMatch(/^One PSM has a reporter signal but no S\/N .*summing the S\/N or a minimum mean S\/N leaves them out\.$/)
    const q = quantOf(model({ channels: [], normalize: false, quantity: 'sn' }, someSN))!
    expect([q.quantity, q.snAvailable, q.snMissing]).toEqual(['sn', true, 1])
    expect(q.status[0]).toBe(NO_SN)
    expect([statusWord(q, 0), statusText(q, 0)]).toEqual(['no S/N', 'Not quantified: the spectrum has no reporter ion S/N (no noise sampled by the instrument).'])
    expect(q.quantified).toBe(byIntensity.quantified - 1)
    near(q.peptide.sum.subarray(0, 4), [10, 20, 30, 40]) // PSM 1 alone
    expect(snUnavailable(q)).toBeNull()
    expect(snMissingText(q)).toMatch(/: they are not quantified\.$/)
    // a search without S/N
    const none = quantOf(model({ channels: [], normalize: false, quantity: 'sn' }))!
    expect([none.quantity, none.snAvailable, none.snMissing]).toEqual(['intensity', false, 0])
    expect(snUnavailable(none)).toMatch(/^The search has no reporter ion S\/N/)
    expect(snMissingText(none)).toBeNull()
  })

  it('a minimum of reporter ions and of the mean S/N', () => {
    // PSM 9: one reporter ion of four; PSM 10: two, with a low S/N; PSM 0 without S/N
    const psms: PsmSpec[] = [
      ...PSMS.map((p, i) => (p.reporters && i !== 0 ? { ...p, sn: p.reporters.map((v) => v / 10) } : p)),
      { peptide: 3, reporters: [500, 0, 0, 0], sn: [50, 0, 0, 0], purity: 1 },
      { peptide: 3, reporters: [30, 30, 0, 0], sn: [3, 3, 0, 0], purity: 1 },
    ]
    expect([reporterCount(model({ channels: [] }, psms), 9), reporterCount(model({ channels: [] }, psms), 10)]).toEqual([1, 2])
    // mean over all four channels, 0 for those without a reporter ion; NaN without S/N
    const m = model({ channels: [] }, psms)
    expect([meanReporterSN(m, 9), meanReporterSN(m, 10), meanReporterSN(m, 0)]).toEqual([12.5, 1.5, NaN])
    const plain = quantOf(model({ channels: [], normalize: false }, psms))!
    expect([plain.status[9], plain.status[10], plain.status[0]]).toEqual([QUANTIFIED, QUANTIFIED, QUANTIFIED])
    const two = quantOf(model({ channels: [], normalize: false, minReporters: 2 }, psms))!
    expect([two.status[9], two.status[10], two.minReporters]).toEqual([FEW_REPORTERS, QUANTIFIED, 2])
    expect([statusWord(two, 9), statusText(two, 9)]).toEqual(['few reporters', 'Not quantified: fewer than 2 reporter ions.'])
    // a minimum mean S/N: below it, or without an S/N, not quantified (the intensities are still what is summed)
    const sn = quantOf(model({ channels: [], normalize: false, minMeanSN: 2 }, psms))!
    expect([sn.quantity, sn.status[9], sn.status[10], sn.status[0], sn.minMeanSN]).toEqual(['intensity', QUANTIFIED, LOW_SN, NO_SN, 2])
    expect([statusWord(sn, 10), statusText(sn, 10)]).toEqual(['low S/N', 'Not quantified: its mean reporter ion S/N is below 2.'])
    near(sn.peptide.sum.subarray(0, 4), [100, 200, 300, 400]) // PSM 1 alone
    // a search without S/N has no S/N minimum
    expect(quantOf(model({ channels: [], normalize: false, minMeanSN: 2 }))!.minMeanSN).toBe(0)
    expect(quantOf(model({ channels: [], normalize: false, minMeanSN: 2 }))!.status[0]).toBe(QUANTIFIED)
  })

  it('a search without reporter ions has no roll-up', () => {
    const t = makeTables({ files: ['x.mzML'], proteins: [{ accession: 'P1', sequence: 'AAAAAK' }], peptides: [{ sequence: 'AAAAAK', proteins: [0] }], psms: [{ peptide: 0 }] })
    expect(quantOf(buildModel(t, resolveDesign([input('x.mzML')]), { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1 }))).toBeNull()
  })
})
