import { describe, expect, it } from 'vitest'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { toCsv } from './csv'
import { applyFilters, defaultFilters, initialFilters, sourceChoices } from './filters'
import { buildModel, fractionRanges, fractionsOf, fractionsTitle, peptideCounts } from './model'
import { makeTables } from './synthetic'
import { columnSpecs, defaultHidden, visibleSpecs } from './table-columns'

// Two samples (A 1, A 2), each in three fractions: files a1-F1 … a2-F3.
function fractionated() {
  const design = resolveDesign([
    input('a1-F1.mzML', { condition: 'A', replicate: 1, fraction: 1 }),
    input('a1-F2.mzML', { condition: 'A', replicate: 1, fraction: 2 }),
    input('a1-F3.mzML', { condition: 'A', replicate: 1, fraction: 3 }),
    input('a2-F1.mzML', { condition: 'A', replicate: 2, fraction: 1 }),
    input('a2-F2.mzML', { condition: 'A', replicate: 2, fraction: 2 }),
    input('a2-F3.mzML', { condition: 'A', replicate: 2, fraction: 3 }),
  ])
  const tables = makeTables({
    files: design.rows.map((r) => r.fileName),
    proteins: [
      { accession: 'P1', sequence: 'AAAAAKCCCCCK' },
      { accession: 'P2', sequence: 'DDDDDK' },
    ],
    peptides: [
      { sequence: 'AAAAAK', proteins: [0] },
      { sequence: 'CCCCCK', proteins: [0] },
      { sequence: 'DDDDDK', proteins: [1] },
    ],
    psms: [
      { peptide: 0, file: 0, qValue: 0.001 }, // A 1, F1
      { peptide: 0, file: 4, qValue: 0.02 }, // A 2, F2: only at a cutoff of 0.02 or more
      { peptide: 1, file: 2, qValue: 0.001 }, // A 1, F3
      { peptide: 2, file: 3, qValue: 0.001 }, // A 2, F1
      { peptide: 2, file: 5, qValue: 0.5 }, // above the search's cutoff: no evidence
    ],
  })
  return buildModel(tables, design, { showTechReplicates: false, psmFdr: 0.05, proteinFdr: 1 })
}

describe('fractions', () => {
  it('each PSM has its file’s fraction', () => {
    const m = fractionated()
    expect(m.fractions).toEqual([1, 2, 3])
    expect(Array.from(m.psmFraction, (f) => m.fractions[f])).toEqual([1, 2, 3, 1, 3])
    expect(m.samples.map((s) => s.label)).toEqual(['A 1', 'A 2']) // the fractions of a sample still share its column
  })

  it('peptides and proteins count the fractions with a PSM within the cutoffs', () => {
    const m = fractionated()
    expect(Array.from(m.peptide.foundInFractions)).toEqual([2, 1, 1])
    expect(fractionsOf(m, m.peptide.inFraction, 0)).toEqual([1, 2])
    expect(fractionsOf(m, m.peptide.inFraction, 2)).toEqual([1]) // its F3 PSM is above the cutoff
    // P1: AAAAAK (F1, F2) and CCCCCK (F3); "found in" counts the samples, both of them
    expect(Array.from(m.protein.foundInFractions)).toEqual([3, 1])
    expect(fractionsOf(m, m.protein.inFraction, 0)).toEqual([1, 2, 3])
    expect(Array.from(m.protein.foundIn)).toEqual([2, 1])
  })

  it('the Peptides table counts them at its own cutoff', () => {
    const m = fractionated()
    const tight = peptideCounts(m, 0.01)
    expect(Array.from(tight.foundInFractions)).toEqual([1, 1, 1])
    expect(fractionsOf(m, tight.inFraction, 0)).toEqual([1])
    expect(peptideCounts(m, 0.05)).toBe(m.peptide)
  })

  it('a search without fractions has one, and no fraction columns', () => {
    const design = resolveDesign([input('x.mzML'), input('y.mzML')])
    const tables = makeTables({
      files: ['x.mzML', 'y.mzML'],
      proteins: [{ accession: 'P1', sequence: 'AAAAAK' }],
      peptides: [{ sequence: 'AAAAAK', proteins: [0] }],
      psms: [{ peptide: 0, file: 0 }, { peptide: 0, file: 1 }],
    })
    const m = buildModel(tables, design, { showTechReplicates: false, psmFdr: 0.05, proteinFdr: 1 })
    expect(m.fractions).toEqual([1])
    expect(Array.from(m.protein.foundInFractions)).toEqual([1])
    for (const level of ['proteins', 'peptides', 'psms'] as const) {
      const ids = columnSpecs(m, level).map((s) => s.id)
      expect(ids).not.toContain('fraction')
      expect(ids).not.toContain('foundInFractions')
    }
    // the File column is there, hidden until shown
    expect(defaultHidden(columnSpecs(m, 'psms'), m)).toContain('file')
    expect(sourceChoices(m).fractions).toHaveLength(1)
  })

  it('fractionated: the tables show Fraction, File and Fractions', () => {
    const m = fractionated()
    const shown = (level: 'proteins' | 'peptides' | 'psms') => {
      const specs = columnSpecs(m, level)
      return visibleSpecs(specs, defaultHidden(specs, m)).map((s) => s.id)
    }
    expect(shown('psms')).toEqual(expect.arrayContaining(['sample', 'fraction', 'file']))
    expect(shown('psms').indexOf('fraction')).toBe(shown('psms').indexOf('sample') + 1)
    expect(shown('peptides')).toContain('foundInFractions')
    expect(shown('proteins')).toContain('foundInFractions')
    expect(columnSpecs(m, 'proteins').find((s) => s.id === 'foundInFractions')?.csv).toEqual(['foundInFractions', 'fractionList'])
  })

  it('the PSM table filters by fraction and by file', () => {
    const m = fractionated()
    const all = { ...defaultFilters(), maxQ: 1, maxXlQ: 1 }
    expect(Array.from(applyFilters(m, 'psms', all))).toEqual([0, 1, 2, 3])
    expect(Array.from(applyFilters(m, 'psms', { ...all, fraction: 1 }))).toEqual([0, 3])
    expect(Array.from(applyFilters(m, 'psms', { ...all, fraction: 3 }))).toEqual([2])
    expect(Array.from(applyFilters(m, 'psms', { ...all, file: 4 }))).toEqual([1])
    expect(Array.from(applyFilters(m, 'psms', { ...all, fraction: 1, file: 4 }))).toEqual([])
    // the other levels ignore them
    expect(Array.from(applyFilters(m, 'peptides', { ...all, fraction: 3 }))).toEqual([0, 1, 2])
    expect(initialFilters(m, 'psms')).toMatchObject({ fraction: 0, file: -1 })
  })

  it('the filters offer every fraction and file with its target PSMs at the search’s cutoffs', () => {
    const m = fractionated()
    const { fractions, files } = sourceChoices(m)
    expect(fractions).toEqual([
      { value: 1, label: 'Fraction 1', psms: 2 },
      { value: 2, label: 'Fraction 2', psms: 1 },
      { value: 3, label: 'Fraction 3', psms: 1 },
    ])
    expect(files.map((f) => [f.label, f.psms])).toEqual([
      ['a1-F1.mzML', 1],
      ['a1-F2.mzML', 0],
      ['a1-F3.mzML', 1],
      ['a2-F1.mzML', 1],
      ['a2-F2.mzML', 1],
      ['a2-F3.mzML', 0],
    ])
  })

  it('the CSV has the fraction, the file and the fractions found', () => {
    const m = fractionated()
    const all = { ...defaultFilters(), maxQ: 1, maxXlQ: 1 }
    const psms = toCsv(m, 'psms', Uint32Array.of(0, 2), ['sequence', 'sample', 'fraction', 'file'], all)
    expect(psms).toBe('﻿Sequence,Sample,Fraction,File\nAAAAAK,A 1,1,a1-F1.mzML\nCCCCCK,A 1,3,a1-F3.mzML\n')
    const proteins = toCsv(m, 'proteins', Uint32Array.of(0, 1), ['accession', 'foundIn', 'foundInFractions', 'fractionList'], all)
    expect(proteins).toBe('﻿Accession,Found in,Found in fractions,Fractions\nP1,2,3,1;2;3\nP2,1,1,1\n')
    const tight = { ...all, maxQ: 0.01 }
    const peptides = toCsv(m, 'peptides', Uint32Array.of(0), ['sequence', 'foundInFractions', 'fractionList'], tight)
    expect(peptides).toBe('﻿Sequence,Found in fractions,Fractions\nAAAAAK,1,1\n')
  })

  it('names fraction ranges', () => {
    expect(fractionRanges([1, 2, 3, 5])).toBe('1–3, 5')
    expect(fractionRanges([1, 2, 7, 8])).toBe('1, 2, 7, 8')
    expect(fractionRanges([4])).toBe('4')
    expect(fractionRanges([])).toBe('')
    expect(fractionsTitle([2, 3, 4])).toBe('Fractions 2–4')
    expect(fractionsTitle([6])).toBe('Fraction 6')
    expect(fractionsTitle([])).toBe('No fraction')
  })
})
