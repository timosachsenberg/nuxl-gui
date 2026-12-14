import { describe, expect, it } from 'vitest'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { columnDef, expandColumns } from './columns'
import { lfqColumn, lfqColumnOf, lfqId, lfqOf, lfqRollupOf } from './lfq'
import { displaySettings } from '../format/settings.svelte'
import { buildModel, peptideCounts } from './model'
import { crossLinkedSites } from './protein'
import { makeTables, type PsmSpec } from './synthetic'
import { columnSpecs, visibleSpecs } from './table-columns'

// P1: AAAAAK and CCCCCK (peptides), CCCCCK with U-H2O (a cross-link at C8); P2: DDDDDK; a contaminant: EEEEEK.
const PROTEINS = [
  { accession: 'P1', sequence: 'AAAAAKCCCCCK' },
  { accession: 'P2', sequence: 'DDDDDK' },
  { accession: 'CON__P3', sequence: 'EEEEEK' },
]
const PEPTIDES = [
  { sequence: 'AAAAAK', proteins: [0] },
  { sequence: 'CCCCCK', proteins: [0] },
  { sequence: 'CCCCCK', adduct: 'U-H2O', proteins: [0] },
  { sequence: 'DDDDDK', proteins: [1] },
  { sequence: 'EEEEEK', proteins: [2] },
]

// two samples (control 1, treated 1) of two fractions each
const FRACTIONED = ['a_F1.mzML', 'a_F2.mzML', 'b_F1.mzML', 'b_F2.mzML']
const fractionedDesign = () =>
  resolveDesign([
    input('a_F1.mzML', { condition: 'control', replicate: 1, fraction: 1 }),
    input('a_F2.mzML', { condition: 'control', replicate: 1, fraction: 2 }),
    input('b_F1.mzML', { condition: 'treated', replicate: 1, fraction: 1 }),
    input('b_F2.mzML', { condition: 'treated', replicate: 1, fraction: 2 }),
  ])

const PSMS: PsmSpec[] = [
  { peptide: 0, file: 0, charge: 2, lfq: 100 },
  { peptide: 0, file: 0, charge: 2, lfq: 120 }, // the same precursor ion: counted once, its largest value
  { peptide: 0, file: 0, charge: 3, lfq: 30 }, // another charge: another ion
  { peptide: 0, file: 1, charge: 2, lfq: 50 }, // the other fraction: summed
  { peptide: 0, file: 2, charge: 2, lfq: 400 },
  { peptide: 1, file: 0, charge: 2, lfq: 100 },
  { peptide: 1, file: 3, charge: 2, lfq: 200 },
  { peptide: 2, file: 0, charge: 3, site: 1, lfq: 50 }, // a cross-link at C8 of P1
  { peptide: 2, file: 2, charge: 3, site: 1, lfq: 500 },
  { peptide: 3, file: 1, charge: 2, lfq: 800 },
  { peptide: 3, file: 2, charge: 2, lfq: 1600 },
  { peptide: 4, file: 0, charge: 2, lfq: 1e9 }, // a contaminant: not in the normalization
  { peptide: 4, file: 2, charge: 2, lfq: 1 },
  { peptide: 1, file: 0, charge: 2, lfq: 1e6, qValue: 0.5 }, // beyond the cutoff
  { peptide: 1, file: 0, charge: 2, lfq: 1e6, decoy: true }, // a decoy
  { peptide: 3, file: 3, charge: 2 }, // not quantified
]

function fractioned(psms = PSMS) {
  const t = makeTables({ files: FRACTIONED, proteins: PROTEINS, peptides: PEPTIDES, psms })
  return buildModel(t, fractionedDesign(), { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1, channels: null })
}

const near = (a: ArrayLike<number>, b: number[]) => {
  expect(a.length).toBe(b.length)
  b.forEach((v, i) => (v !== v ? expect(a[i]).toBeNaN() : expect(a[i]).toBeCloseTo(v, 6)))
}

describe('the label-free roll-up', () => {
  it('needs a search that quantified', () => {
    const t = makeTables({ files: FRACTIONED, proteins: PROTEINS, peptides: PEPTIDES, psms: PSMS.map(({ lfq: _, ...p }) => p) })
    const m = buildModel(t, fractionedDesign(), { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1, channels: null })
    expect(lfqOf(m)).toBeNull()
    expect(columnSpecs(m, 'peptides').some((s) => lfqColumnOf(s.id) >= 0)).toBe(false)
    expect(columnSpecs(m, 'psms').some((s) => s.id === 'lfqIntensity')).toBe(false)
  })

  it('counts the targets within the cutoffs with an intensity', () => {
    const q = lfqOf(fractioned())!
    expect(q.quantified).toBe(13)
    expect(Array.from(q.counted.subarray(13))).toEqual([0, 0, 0])
  })

  it('takes each precursor ion once and sums the fractions of a sample', () => {
    const m = fractioned()
    const q = lfqOf(m)!
    expect(m.samples.map((s) => s.label)).toEqual(['control 1', 'treated 1'])
    // AAAAAK: control 120 + 30 + 50, treated 400; ions: (z2, a_F1), (z3, a_F1), (z2, a_F2), (z2, b_F1)
    expect(Array.from(q.peptide.ions)).toEqual([4, 2, 2, 2, 2])
    // the medians (control 200 of 200, 100, 800; treated 400 of 400, 200, 1600) meet at their mean: ×√2 and ×1/√2
    near(q.factors, [Math.SQRT2, Math.SQRT1_2])
    expect(q.normalizedBy).toBe(3)
    near(q.peptide.intensity.subarray(0, 2), [200 * Math.SQRT2, 400 * Math.SQRT1_2])
    near(q.peptide.intensity.subarray(4, 6), [50 * Math.SQRT2, 500 * Math.SQRT1_2])
    // DDDDDK has none in treated's second fraction: its PSM there is not quantified
    near(q.peptide.intensity.subarray(6, 8), [800 * Math.SQRT2, 1600 * Math.SQRT1_2])
  })

  it('sums a protein over its peptides without cross-link', () => {
    const q = lfqOf(fractioned())!
    expect(Array.from(q.protein.ions)).toEqual([6, 2, 2])
    near(q.protein.intensity.subarray(0, 2), [300 * Math.SQRT2, 600 * Math.SQRT1_2])
    near(q.protein.intensity.subarray(2, 4), [800 * Math.SQRT2, 1600 * Math.SQRT1_2])
  })

  it('rolls a cross-linked site up from its PSMs', () => {
    const m = fractioned()
    const q = lfqOf(m)!
    const sites = crossLinkedSites(m, 0)
    expect(sites.map((s) => s.position)).toEqual([7])
    const r = lfqRollupOf(m, q, sites[0].rows)
    expect(r.ions).toBe(2)
    near(r.intensity, [50 * Math.SQRT2, 500 * Math.SQRT1_2])
  })

  it("counts each feature once (OpenNuXL's lfq_feature): two adducts of one sum formula share one", () => {
    // CCCCCK with U-H2O and with C-NH3: two peptide rows, one precursor ion (one feature) at C8, in sample a and b
    const peptides = [...PEPTIDES, { sequence: 'CCCCCK', adduct: 'C-NH3', proteins: [0] }]
    const psms: PsmSpec[] = [
      { peptide: 0, file: 0, charge: 2, lfq: 100, lfqFeature: 0 },
      { peptide: 0, file: 2, charge: 2, lfq: 100, lfqFeature: 0 },
      { peptide: 2, file: 0, charge: 3, site: 1, lfq: 100, lfqFeature: 1 },
      { peptide: 5, file: 0, charge: 3, site: 1, lfq: 100, lfqFeature: 1 },
      { peptide: 2, file: 2, charge: 3, site: 1, lfq: 300, lfqFeature: 1 }, // (another run: its own numbers)
      { peptide: 5, file: 2, charge: 3, site: 1, lfq: 300, lfqFeature: 1 },
    ]
    const build = (specs: PsmSpec[]) =>
      buildModel(makeTables({ files: FRACTIONED, proteins: PROTEINS, peptides, psms: specs }), fractionedDesign(), {
        showTechReplicates: false,
        psmFdr: 0.01,
        proteinFdr: 1,
        channels: null,
      })
    const m = build(psms)
    const q = lfqOf(m)!
    const sites = crossLinkedSites(m, 0)
    expect(sites.map((s) => s.position)).toEqual([7])
    const r = lfqRollupOf(m, q, sites[0].rows)
    expect(r.ions).toBe(2) // one per run, not one per adduct
    near(r.intensity, [100, 300])
    // each peptide row shows its precursor's feature
    near(q.peptide.intensity.subarray(2 * 2, 2 * 2 + 2), [100, 300])
    near(q.peptide.intensity.subarray(5 * 2, 5 * 2 + 2), [100, 300])
    // without lfq_feature (an older OpenNuXL): one per peptide row and charge
    const old = build(psms.map(({ lfqFeature: _, ...p }) => p))
    const r2 = lfqRollupOf(old, lfqOf(old)!, crossLinkedSites(old, 0)[0].rows)
    expect(r2.ions).toBe(4)
    near(r2.intensity, [200, 600])

    // one precursor ion with two features in a run (e.g. FAIMS CV groups, isomers eluting apart): both count
    const apart = build([
      ...psms.slice(0, 2),
      { peptide: 2, file: 0, charge: 3, site: 1, lfq: 100, lfqFeature: 1 },
      { peptide: 2, file: 0, charge: 3, site: 1, lfq: 200, lfqFeature: 2 },
      { peptide: 2, file: 2, charge: 3, site: 1, lfq: 300, lfqFeature: 1 },
    ])
    const qa = lfqOf(apart)!
    const r3 = lfqRollupOf(apart, qa, crossLinkedSites(apart, 0)[0].rows)
    expect(r3.ions).toBe(3)
    near(r3.intensity, [300, 300])
    near(qa.peptide.intensity.subarray(2 * 2, 2 * 2 + 2), [300, 300])
  })

  it('leaves one sample as it is, and a sample without an ion empty', () => {
    const psms: PsmSpec[] = [
      { peptide: 0, file: 0, lfq: 100 },
      { peptide: 1, file: 0, lfq: 300 },
    ]
    const q = lfqOf(fractioned(psms))!
    near(q.factors, [1, 1]) // only one sample has peptides
    near(q.peptide.intensity.subarray(0, 4), [100, NaN, 300, NaN])
  })

  it('averages the technical replicates of a sample, unless shown separately', () => {
    const design = resolveDesign([
      input('x1a.mzML', { condition: 'X', replicate: 1 }),
      input('x1b.mzML', { condition: 'X', replicate: 1 }),
      input('x2.mzML', { condition: 'X', replicate: 2 }),
    ])
    const t = makeTables({
      files: ['x1a.mzML', 'x1b.mzML', 'x2.mzML'],
      proteins: PROTEINS,
      peptides: PEPTIDES,
      psms: [
        { peptide: 0, file: 0, lfq: 100 },
        { peptide: 0, file: 1, lfq: 300 },
        { peptide: 0, file: 2, lfq: 200 },
        { peptide: 1, file: 0, lfq: 100 }, // one replicate only: its value
        { peptide: 1, file: 2, lfq: 100 },
      ],
    })
    const opts = { psmFdr: 0.01, proteinFdr: 1, channels: null }
    const merged = lfqOf(buildModel(t, design, { showTechReplicates: false, ...opts }))!
    near(merged.factors, [1, 1]) // medians 150 and 150
    near(merged.peptide.intensity.subarray(0, 4), [200, 200, 100, 100])
    const split = buildModel(t, design, { showTechReplicates: true, ...opts })
    expect(split.samples.map((s) => s.label)).toEqual(['X 1 · TR1', 'X 1 · TR2', 'X 2'])
    const q = lfqOf(split)!
    // each measurement is a column of its own (normalized each: compare the raw values)
    const pep0 = Array.from(q.peptide.intensity.subarray(0, 3)).map((v, s) => v / q.factors[s])
    near(pep0, [100, 300, 200])
  })

  it('has its columns in the tables and the CSV', () => {
    const m = fractioned()
    const specs = columnSpecs(m, 'peptides')
    const ids = specs.map((s) => s.id)
    expect(ids).toContain('lfqIons')
    expect(ids.filter((id) => lfqColumnOf(id) >= 0)).toEqual([lfqId(0), lfqId(1)])
    const spec = specs.find((s) => s.id === lfqId(1))!
    expect([spec.header, spec.group, spec.ariaLabel]).toEqual(['1', 'MS1 intensity · treated', 'MS1 intensity treated 1'])
    expect(visibleSpecs(specs, [lfqColumn]).some((s) => lfqColumnOf(s.id) >= 0)).toBe(false)
    expect(columnDef(m, 'proteins', lfqId(0))!.header).toBe('control 1 MS1 intensity')
    expect(columnDef(m, 'peptides', lfqId(2))).toBeUndefined()
    expect(expandColumns(m, 'proteins', ['accession', lfqColumn])).toEqual(['accession', lfqId(0), lfqId(1)])
    const psm = columnSpecs(m, 'psms').find((s) => s.id === 'lfqIntensity')!
    expect(psm.header).toBe('MS1 intensity')
    expect(columnDef(m, 'psms', 'lfqIntensity')!.header).toBe('MS1 intensity')
  })

  it('shows and sorts the raw intensities when the display setting asks for them', () => {
    const m = fractioned()
    const before = displaySettings.quantValues
    try {
      displaySettings.quantValues = 'raw'
      const spec = columnSpecs(m, 'peptides').find((s) => s.id === lfqId(1))!
      expect([spec.group, spec.sortKey]).toEqual(['Raw MS1 intensity · treated', 'lfqRaw:1'])
      // peptide 0: 120 + 30 + 50 in control 1, 400 in treated 1, before the normalization
      const raw = (s: number) => columnDef(m, 'peptides', `lfqRaw:${s}`)!.number!(m, 0, peptideCounts(m, NaN))
      near([raw(0), raw(1)], [200, 400])
      expect(columnDef(m, 'peptides', 'lfqRaw:0')!.header).toBe('control 1 raw MS1 intensity')
      displaySettings.quantValues = 'relative'
      expect(columnSpecs(m, 'peptides').find((s) => s.id === lfqId(1))!.sortKey).toBe(lfqId(1))
    } finally {
      displaySettings.quantValues = before
    }
  })

  it('has narrow columns with a short group when it shows only the bars', () => {
    const m = fractioned()
    const before = [displaySettings.quantBars, displaySettings.quantNumbers]
    try {
      displaySettings.quantBars = true
      displaySettings.quantNumbers = false
      const spec = columnSpecs(m, 'peptides').find((s) => s.id === lfqId(1))!
      expect([spec.width, spec.group]).toEqual([34, 'MS1 · treated'])
      displaySettings.quantBars = false // without bars, the numbers show
      expect(columnSpecs(m, 'peptides').find((s) => s.id === lfqId(1))!.group).toBe('MS1 intensity · treated')
    } finally {
      ;[displaySettings.quantBars, displaySettings.quantNumbers] = before
    }
  })
})
