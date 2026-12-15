import { describe, expect, it } from 'vitest'
import type { ChannelDesign } from '../design/channels'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { buildModel } from './model'
import { crossLinkedSites } from './protein'
import { LOW_PURITY, NO_SIGNAL, NOT_COUNTED, normalizedIntensity, psmRelative, QUANTIFIED, quantityName, quantOf, rollupOf, snUnavailable, statusText } from './quant'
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

  it('no S/N for the roll-up when a quantified PSM has none, or the search has none: the intensities, and why', () => {
    // PSM 0 (quantified) without S/N; PSM 6 (beyond the cutoff) without one does not count
    const someSN = PSMS.map((p, i) => (p.reporters && i !== 0 && i !== 6 ? { ...p, sn: p.reporters.map((v) => v / 10) } : p))
    const q = quantOf(model({ channels: [], normalize: false, quantity: 'sn' }, someSN))!
    expect([q.quantity, q.snAvailable, q.snMissing]).toEqual(['intensity', false, 1])
    near(q.peptide.sum.subarray(0, 4), [200, 400, 600, 800])
    expect(snUnavailable(q)).toMatch(/^One quantified PSM has no S\/N/)
    // without PSM 0 every quantified PSM has one
    expect(quantOf(model({ channels: [], normalize: false, quantity: 'sn' }, someSN.slice(1)))!.quantity).toBe('sn')
    // a search without S/N
    const none = quantOf(model({ channels: [], normalize: false, quantity: 'sn' }))!
    expect([none.quantity, none.snAvailable, none.snMissing]).toEqual(['intensity', false, 0])
    expect(snUnavailable(none)).toMatch(/^The search has no reporter ion S\/N/)
  })

  it('a search without reporter ions has no roll-up', () => {
    const t = makeTables({ files: ['x.mzML'], proteins: [{ accession: 'P1', sequence: 'AAAAAK' }], peptides: [{ sequence: 'AAAAAK', proteins: [0] }], psms: [{ peptide: 0 }] })
    expect(quantOf(buildModel(t, resolveDesign([input('x.mzML')]), { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1 }))).toBeNull()
  })
})
