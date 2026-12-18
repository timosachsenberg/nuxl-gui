import { describe, expect, it } from 'vitest'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { cutoffs, sampleDesign, sampleTables } from './fixtures'
import { buildModel } from './model'
import { makeTables } from './synthetic'
import { columnDef, expandColumns } from './columns'
import { columnSpecs, csvColumns, defaultHidden, visibleSpecs } from './table-columns'

const model = (opts: { rescored?: boolean; psmFdr?: number; xlFdr?: number } = {}) =>
  buildModel(sampleTables(), sampleDesign(), { showTechReplicates: false, ...cutoffs, ...opts })
const ids = (specs: { id: string }[]) => specs.map((s) => s.id)

describe('columnSpecs', () => {
  it('proteins: per-sample counts grouped by condition, then "Found in"', () => {
    const specs = columnSpecs(model(), 'proteins')
    expect(ids(specs)).toEqual([
      'accession', 'gene', 'description', 'coverage', 'peptides', 'psms', 'xlSites', 'xlPsms',
      'sample:0', 'sample:1', 'foundIn', 'score', 'length',
    ])
    const samples = specs.filter((s) => s.id.startsWith('sample:'))
    expect(samples.map((s) => [s.group, s.header, s.ariaLabel, s.sortKey, s.csv])).toEqual([
      ['control', '1', 'control 1', 'sample:0', ['sample:0']],
      ['EGF', '1', 'EGF 1', 'sample:1', ['sample:1']],
    ])
    // what shows is what the CSV writes: the gene too
    const gene = specs.find((s) => s.id === 'gene')!
    expect([gene.sortKey, gene.csv]).toEqual(['gene', ['gene']])
  })

  it('says that the protein counts are at the search PSM FDR, the cross-link ones at its cross-link FDR', () => {
    const specs = columnSpecs(model({ psmFdr: 0.01, xlFdr: 0.05 }), 'proteins')
    for (const id of ['peptides', 'psms']) {
      expect(specs.find((s) => s.id === id)!.title).toBe("Counted at the search's PSM FDR (1 %, q ≤ 0.01)")
    }
    expect(specs.find((s) => s.id === 'sample:0')!.title).toBe("control 1. Counted at the search's PSM FDR (1 %, q ≤ 0.01)")
    expect(specs.find((s) => s.id === 'xlPsms')!.title).toBe("Cross-link PSMs at the search's cross-link FDR (5 %, q ≤ 0.05)")
    expect(specs.find((s) => s.id === 'xlSites')!.title).toMatch(/cross-link FDR \(5 %, q ≤ 0\.05\)$/)
  })

  it('names the score after the rescoring', () => {
    const score = (rescored: boolean) => columnSpecs(model({ rescored }), 'psms').find((s) => s.id === 'score')!
    expect(score(true).header).toBe('Percolator score')
    expect(score(false).header).toBe('NuXL score')
  })

  it('peptides: the best PSM q-value, counts per sample; PSMs: no sample counts', () => {
    expect(ids(columnSpecs(model(), 'peptides'))).toEqual([
      'peptide', 'sequence', 'adduct', 'proteins', 'proteinStart', 'proteinEnd', 'proteinSite', 'psms', 'sample:0', 'sample:1',
      'foundIn', 'bestQ', 'curation', 'length',
    ])
    expect(ids(columnSpecs(model(), 'psms'))).toEqual([
      'peptide', 'sequence', 'adduct', 'site', 'proteins', 'proteinStart', 'proteinEnd', 'proteinSite', 'sample', 'scan', 'charge', 'mz', 'rt', 'precursorError', 'score', 'qValue',
      'curation', 'note', 'pep', 'fdrGroup', 'file', 'isotopeError',
    ])
  })

  it('NuXL: the adduct and the site export the cross-link columns', () => {
    const specs = columnSpecs(model(), 'psms')
    expect(specs.find((s) => s.id === 'adduct')!.csv).toEqual(['crossLink', 'adduct', 'adductMass', 'nucleotide'])
    expect(specs.find((s) => s.id === 'site')!.csv).toEqual(['site', 'siteScore'])
    expect(columnSpecs(model(), 'peptides').find((s) => s.id === 'adduct')!.csv).toEqual(['adduct', 'crossLink'])
  })

  it('samples without a condition have no group', () => {
    const design = resolveDesign([input('a.mzML'), input('b.mzML')])
    const tables = makeTables({ files: ['a.mzML', 'b.mzML'], proteins: [], peptides: [], psms: [] })
    const m = buildModel(tables, design, { showTechReplicates: false, ...cutoffs })
    const samples = columnSpecs(m, 'peptides').filter((s) => s.id.startsWith('sample:'))
    expect(samples.map((s) => [s.group, s.header])).toEqual([[undefined, 'a'], [undefined, 'b']])
  })
})

describe('defaultHidden', () => {
  it('hides the less common columns', () => {
    const m = model()
    expect(defaultHidden(columnSpecs(m, 'proteins'), m)).toEqual(['gene', 'score', 'length'])
    expect(defaultHidden(columnSpecs(m, 'psms'), m)).toEqual(['note', 'pep', 'fdrGroup', 'file', 'isotopeError'])
  })

  it('shows the gene when the descriptions name one', () => {
    const tables = sampleTables()
    tables.proteins.description[0] = 'Serum albumin OS=Homo sapiens GN=ALB'
    const m = buildModel(tables, sampleDesign(), { showTechReplicates: false, ...cutoffs })
    expect(defaultHidden(columnSpecs(m, 'proteins'), m)).toEqual(['score', 'length'])
  })

  it('hides the description when the FASTA has none', () => {
    const tables = sampleTables()
    tables.proteins.description.fill('')
    const m = buildModel(tables, sampleDesign(), { showTechReplicates: false, ...cutoffs })
    expect(defaultHidden(columnSpecs(m, 'proteins'), m)).toEqual(['gene', 'description', 'score', 'length'])
  })
})

describe('visibleSpecs and csvColumns', () => {
  it('leave out hidden columns; "samples" hides all per-sample columns', () => {
    const specs = columnSpecs(model(), 'proteins')
    expect(ids(visibleSpecs(specs, ['gene', 'samples', 'score', 'length']))).toEqual([
      'accession', 'description', 'coverage', 'peptides', 'psms', 'xlSites', 'xlPsms', 'foundIn',
    ])
    expect(csvColumns(visibleSpecs(specs, ['gene', 'score', 'length']))).toEqual([
      'accession', 'description', 'coverage', 'peptides', 'psms', 'xlSites', 'xlPsms', 'sample:0', 'sample:1', 'foundIn',
    ])
    // every visible column is exported
    expect(csvColumns(visibleSpecs(specs, []))).toEqual(ids(specs))
  })

  it('write what a PSM column shows: the scan as the native ID, RT in seconds, the file', () => {
    const specs = columnSpecs(model(), 'psms')
    expect(csvColumns(visibleSpecs(specs, []))).toEqual([
      'peptide', 'sequence', 'crossLink', 'adduct', 'adductMass', 'nucleotide', 'site', 'siteScore', 'proteins', 'proteinStart',
      'proteinEnd', 'proteinSite', 'sample', 'nativeId',
      'charge', 'mz', 'rt', 'precursorErrorPpm', 'score', 'qValue', 'curation', 'curationNote', 'pep', 'fdrGroup', 'file', 'isotopeError',
    ])
  })
})

describe('reporter ion columns (isobaric quantification)', () => {
  const withReporters = () => {
    const tables = sampleTables()
    const n = tables.psms.count
    tables.psms.xl.reporterChannels = ['126', '127N']
    tables.psms.xl.reporterIntensity = Float64Array.from({ length: n * 2 }, (_, k) => (k === 1 ? NaN : k * 10))
    tables.psms.xl.reporterPurity = new Float64Array(n).fill(0.9)
    return buildModel(tables, sampleDesign(), { showTechReplicates: false, ...cutoffs })
  }

  it('none without quantification', () => {
    expect(ids(columnSpecs(model(), 'psms')).filter((id) => id.startsWith('reporter') || id === 'reporterPurity')).toEqual([])
  })

  it('one column per channel after the q-value, grouped; the purity, reporter ions and quantification status shown at first', () => {
    const m = withReporters()
    const specs = columnSpecs(m, 'psms')
    const list = ids(specs)
    expect(list.slice(list.indexOf('qValue'), list.indexOf('qValue') + 4)).toEqual(['qValue', 'reporter:126', 'reporter:127N', 'reporterPurity'])
    const reporters = specs.filter((s) => s.id.startsWith('reporter:'))
    expect(reporters.map((s) => [s.header, s.group, s.sortKey, s.csv])).toEqual([
      ['126', 'Reporter ions', 'reporter:126', ['reporter:126']],
      ['127N', 'Reporter ions', 'reporter:127N', ['reporter:127N']],
    ])
    expect(list.slice(list.indexOf('reporterPurity'), list.indexOf('reporterPurity') + 3)).toEqual(['reporterPurity', 'reporterCount', 'quantStatus'])
    for (const id of ['reporterPurity', 'reporterCount', 'quantStatus', 'reporter:126']) expect(defaultHidden(specs, m)).not.toContain(id)
    expect(csvColumns(visibleSpecs(specs, []))).toEqual(expect.arrayContaining(['reporterPurity', 'reporterCount', 'quantStatus']))
    // the values: the channels with an intensity above 0; why the roll-up does (not) use the PSM
    expect(columnDef(m, 'psms', 'reporterCount')!.number!(m, 0, undefined as never)).toBe(0) // 0 and NaN
    expect(columnDef(m, 'psms', 'reporterCount')!.number!(m, 1, undefined as never)).toBe(2)
    expect(columnDef(m, 'psms', 'quantStatus')!.csv!(m, 0, undefined as never)).toBe('no signal')
    expect(columnDef(m, 'psms', 'quantStatus')!.csv!(m, 1, undefined as never)).toBe('yes')
    expect(list).not.toContain('reporterMeanSN') // without S/N
    // "reporters" hides all channels
    expect(ids(visibleSpecs(specs, ['reporters'])).some((id) => id.startsWith('reporter:'))).toBe(false)
    expect(csvColumns(visibleSpecs(specs, []))).toContain('reporter:127N')
  })

  it('the values of a channel, row-major by PSM', () => {
    const m = withReporters()
    const c126 = columnDef(m, 'psms', 'reporter:126')!
    const c127 = columnDef(m, 'psms', 'reporter:127N')!
    expect(c126.header).toBe('Reporter 126')
    expect([c126.number!(m, 0, undefined as never), c127.number!(m, 0, undefined as never)]).toEqual([0, NaN])
    expect([c126.number!(m, 1, undefined as never), c127.number!(m, 1, undefined as never)]).toEqual([20, 30])
    expect(columnDef(m, 'psms', 'reporter:128')).toBeUndefined()
    expect(columnDef(m, 'peptides', 'reporter:126')).toBeUndefined()
    expect(expandColumns(m, 'psms', ['qValue', 'reporters'])).toEqual(['qValue', 'reporter:126', 'reporter:127N'])
  })

  it('no S/N columns when no PSM has an S/N (spectra without noise data)', () => {
    const m = withReporters()
    expect(ids(columnSpecs(m, 'psms')).filter((id) => id.startsWith('reporterSN'))).toEqual([])
    expect(columnDef(m, 'psms', 'reporterSN:126')).toBeUndefined()
    expect(expandColumns(m, 'psms', ['reporterSN'])).toEqual([])
  })

  const withSN = () => {
    const tables = sampleTables()
    const n = tables.psms.count
    tables.psms.xl.reporterChannels = ['126', '127N']
    tables.psms.xl.reporterIntensity = Float64Array.from({ length: n * 2 }, (_, k) => k * 10)
    // PSM 0 without S/N (unknown), the others with
    tables.psms.xl.reporterSN = Float64Array.from({ length: n * 2 }, (_, k) => (k < 2 ? NaN : k / 2))
    tables.psms.xl.reporterPurity = new Float64Array(n).fill(0.9)
    return buildModel(tables, sampleDesign(), { showTechReplicates: false, ...cutoffs })
  }

  it('S/N: one column per channel after the intensities, grouped, shown at first, hidden together, in the CSV', () => {
    const m = withSN()
    const specs = columnSpecs(m, 'psms')
    const list = ids(specs)
    expect(list.slice(list.indexOf('qValue'), list.indexOf('qValue') + 6)).toEqual([
      'qValue', 'reporter:126', 'reporter:127N', 'reporterSN:126', 'reporterSN:127N', 'reporterPurity',
    ])
    expect(list.slice(list.indexOf('reporterPurity'), list.indexOf('reporterPurity') + 4)).toEqual(['reporterPurity', 'reporterCount', 'reporterMeanSN', 'quantStatus'])
    expect(columnDef(m, 'psms', 'reporterMeanSN')!.number!(m, 0, undefined as never)).toBeNaN() // unknown
    expect(columnDef(m, 'psms', 'reporterMeanSN')!.number!(m, 1, undefined as never)).toBe(1.25) // (1 + 1.5) / 2
    const sn = specs.filter((s) => s.id.startsWith('reporterSN:'))
    expect(sn.map((s) => [s.header, s.group, s.sortKey, s.csv, s.optional])).toEqual([
      ['126', 'Reporter S/N', 'reporterSN:126', ['reporterSN:126'], undefined],
      ['127N', 'Reporter S/N', 'reporterSN:127N', ['reporterSN:127N'], undefined],
    ])
    expect(defaultHidden(specs, m).some((id) => id.startsWith('reporterSN'))).toBe(false)
    // "reporterSN" hides the S/N columns, not the intensities; "reporters" the intensities, not the S/N
    expect(ids(visibleSpecs(specs, ['reporterSN'])).filter((id) => id.startsWith('reporter'))).toEqual([
      'reporter:126', 'reporter:127N', 'reporterPurity', 'reporterCount', 'reporterMeanSN',
    ])
    expect(ids(visibleSpecs(specs, ['reporters'])).filter((id) => id.startsWith('reporter'))).toEqual([
      'reporterSN:126', 'reporterSN:127N', 'reporterPurity', 'reporterCount', 'reporterMeanSN',
    ])
    expect(csvColumns(visibleSpecs(specs, []))).toEqual(expect.arrayContaining(['reporter:127N', 'reporterSN:126', 'reporterSN:127N']))
  })

  it('S/N: the values of a channel, NaN where unknown', () => {
    const m = withSN()
    const c126 = columnDef(m, 'psms', 'reporterSN:126')!
    const c127 = columnDef(m, 'psms', 'reporterSN:127N')!
    expect([c126.header, c127.header]).toEqual(['Reporter 126 S/N', 'Reporter 127N S/N'])
    expect([c126.number!(m, 0, undefined as never), c127.number!(m, 0, undefined as never)]).toEqual([NaN, NaN])
    expect([c126.number!(m, 1, undefined as never), c127.number!(m, 1, undefined as never)]).toEqual([1, 1.5])
    expect(columnDef(m, 'psms', 'reporterSN:128')).toBeUndefined()
    expect(columnDef(m, 'peptides', 'reporterSN:126')).toBeUndefined()
    expect(expandColumns(m, 'psms', ['reporters', 'reporterSN'])).toEqual(['reporter:126', 'reporter:127N', 'reporterSN:126', 'reporterSN:127N'])
  })
})
