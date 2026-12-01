// The FDR over all files (pooled.ts): OpenMS' estimator (FalseDiscoveryRate::calculateFDRs_), NuXLFDR's groups (its
// own test, NuXLFDR_test.cpp, ported), and what pooling does to the peptides of a single PSM.
import { describe, expect, it } from 'vitest'
import { isShortXL, pooledQValues, qValuesOfScores, rankScores, type PooledHit, type XLGroups } from './pooled'

/** calculateFDRs_ by its definition: D the decoys at least as good, T the targets from the i-th worst up. */
function bruteForce(targets: number[], decoys: number[]): Map<number, number> {
  const t = [...targets].sort((a, b) => a - b)
  const out = new Map<number, number>()
  let minimal = 1
  t.forEach((score, i) => {
    const d = decoys.filter((x) => x >= score).length
    const fdr = decoys.length === 0 ? 0 : d / (t.length - i)
    if (minimal >= fdr) minimal = fdr
    out.set(score, minimal)
  })
  for (const ds of decoys) {
    const better = t.findIndex((x) => x > ds)
    if (t.length === 0) out.set(ds, 1)
    else if (better === 0) out.set(ds, out.get(t[0])!)
    else if (better === -1) out.set(ds, out.get(t[t.length - 1])!)
    else out.set(ds, Math.abs(t[better] - ds) < Math.abs(t[better - 1] - ds) ? out.get(t[better])! : out.get(t[better - 1])!)
  }
  return out
}

/** A deterministic random sequence (mulberry32). */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe("OpenMS' q-values (FalseDiscoveryRate::calculateFDRs_)", () => {
  it('are the lowest D/T at the score or a worse one; a decoy gets the closest target’s', () => {
    // targets 7 8 9 10, decoys 6 8.5: at 7 one decoy of four targets, at 8 one of three, from 9 none
    const q = qValuesOfScores([10, 9, 8, 7], [8.5, 6])
    expect([7, 8, 9, 10].map((s) => q.get(s))).toEqual([0.25, 0.25, 0, 0])
    // 8.5 is as close to 8 as to 9: the worse target's; 6 is below all: the worst target's
    expect(q.get(8.5)).toBe(0.25)
    expect(q.get(6)).toBe(0.25)
    // without decoys: 0 for every target
    expect([...qValuesOfScores([3, 2, 1], []).values()]).toEqual([0, 0, 0])
  })

  it('agree with their definition, ties included', () => {
    const next = random(42)
    for (let trial = 0; trial < 300; trial++) {
      const nT = 1 + Math.floor(next() * 40)
      const nD = Math.floor(next() * 15)
      // whole numbers from a small range: many ties, between targets and between targets and decoys
      const draw = () => Math.floor(next() * 30)
      const targets = Array.from({ length: nT }, draw)
      const decoys = Array.from({ length: nD }, draw)
      expect(qValuesOfScores(targets, decoys), `${targets} / ${decoys}`).toEqual(bruteForce(targets, decoys))
    }
  })
})

describe("NuXLFDR's short cross-links", () => {
  it('are cross-links of at most 9 residues with an adduct of at least 2 nucleotides', () => {
    expect(isShortXL(true, 7, 2)).toBe(true)
    expect(isShortXL(true, 9, 3)).toBe(true)
    expect(isShortXL(true, 10, 2)).toBe(false)
    expect(isShortXL(true, 7, 1)).toBe(false)
    expect(isShortXL(false, 7, 0)).toBe(false)
  })
})

/**
 * NuXLFDR_test.cpp's `example`: cross-links, 300 long targets with the best scores, 100 short targets below them with
 * `shortDecoys` short decoys among them (one after every 8 short targets), 5 long decoys at the end; peptides, 50
 * targets and 2 decoys. One run.
 */
function example(shortDecoys: number): PooledHit[] {
  const hits: PooledHit[] = []
  const add = (sequence: string, score: number, decoy: boolean, isXL: boolean, adductLength: number) =>
    hits.push({ run: 0, spectrum: `scan=${hits.length}`, decoy, isXL, short: isShortXL(isXL, sequence.length, adductLength), sequence, score })
  for (let i = 0; i < 300; i++) add('PEPTIDEPEPTIDEK', 1000 - i, false, true, 2)
  for (let i = 0; i < 100; i++) add('PEPTIDK', 700 - 3 * i, false, true, 2)
  for (let k = 0; k < shortDecoys; k++) add('PEPTIDK', 700 - 3 * (8 * k) - 1, true, true, 2)
  for (let k = 0; k < 5; k++) add('PEPTIDEPEPTIDEK', 100 - k, true, true, 2)
  for (let i = 0; i < 50; i++) add('SAMPLER', 500 - i, false, false, 0)
  for (let k = 0; k < 2; k++) add('SAMPLER', 460.5 - 10 * k, true, false, 0)
  return hits
}

const crossLinks = (hits: PooledHit[], short?: boolean) => hits.filter((h) => h.isXL && (short === undefined || h.short === short))
const groupOf = (hits: PooledHit[], mode: XLGroups) => pooledQValues(hits, mode)

describe("NuXLFDR's FDR groups (NuXLFDR_test.cpp, useShortXLGroup)", () => {
  it('give the short cross-links a group of their own as report:xl_fdr_groups says', () => {
    const xl12 = crossLinks(example(12))
    const xl9 = crossLinks(example(9))
    expect(groupOf(xl12, 'off')).toMatchObject({ shortGroup: false, shortDecoys: 0 })
    expect(groupOf(xl9, 'on').shortGroup).toBe(true)
    expect(groupOf(crossLinks(example(9), false), 'on').shortGroup).toBe(false) // no short cross-links
    // a group without decoys would give all its targets q-value 0: one FDR
    expect(groupOf(crossLinks(example(0)), 'on').shortGroup).toBe(false) // no short decoys
    const noOtherDecoys = xl12.filter((h) => !h.decoy || h.short)
    expect(groupOf(noOtherDecoys, 'on').shortGroup).toBe(false)
    expect(groupOf(noOtherDecoys, 'auto').shortGroup).toBe(false)
    // auto: 12 short decoys pass 10 % FDR over all cross-links: a group of their own; with 9 not
    expect(groupOf(xl12, 'auto')).toMatchObject({ shortGroup: true, shortDecoys: 12 })
    expect(groupOf(xl9, 'auto')).toMatchObject({ shortGroup: false, shortDecoys: 9 })
    expect(groupOf([], 'auto').shortGroup).toBe(false)
  })

  it('compute each group as FalseDiscoveryRate does, and leave the peptides alone', () => {
    const hits = example(12)
    const q = (subset: PooledHit[]) => {
      const byScore = qValuesOfScores(
        subset.filter((h) => !h.decoy).map((h) => h.score),
        subset.filter((h) => h.decoy).map((h) => h.score),
      )
      return new Map(subset.map((h) => [h.spectrum, byScore.get(h.score)!]))
    }
    const peptides = q(hits.filter((h) => !h.isXL))
    const oneGroup = q(crossLinks(hits))
    const groups = new Map([...q(crossLinks(hits, true)), ...q(crossLinks(hits, false))])
    for (const mode of ['off', 'auto'] as const) {
      const pooled = pooledQValues(hits, mode)
      const expected = mode === 'auto' ? groups : oneGroup
      let differ = 0
      hits.forEach((h, i) => {
        if (!h.isXL) {
          expect(pooled.q[i]).toBe(peptides.get(h.spectrum))
          expect(pooled.group[i]).toBe('peptide')
          return
        }
        expect(pooled.q[i], h.spectrum).toBe(expected.get(h.spectrum))
        expect(pooled.group[i]).toBe(mode === 'auto' && h.short ? 'short_XL' : 'XL')
        if (pooled.q[i] !== oneGroup.get(h.spectrum)) differ++
      })
      expect(differ > 0).toBe(mode === 'auto')
    }
    // the short cross-links are worse than the others: in their own group, their q-values are higher (none lower)
    const on = pooledQValues(hits, 'on')
    let higher = 0
    hits.forEach((h, i) => {
      if (!h.short || h.decoy) return
      expect(on.q[i]).toBeGreaterThanOrEqual(oneGroup.get(h.spectrum)!)
      if (on.q[i] > oneGroup.get(h.spectrum)!) higher++
    })
    expect(higher).toBeGreaterThanOrEqual(95)
  })
})

describe('the FDR over all files', () => {
  /**
   * Two runs of the same 100 peptides (one PSM each, scores 200 down to 101), a decoy each just above 99 (99.7, 99.5),
   * and in run B one peptide more, X, of a single PSM at 99.
   */
  function twoRuns(): PooledHit[] {
    const hits: PooledHit[] = []
    const add = (run: number, sequence: string, score: number, decoy = false) =>
      hits.push({ run, spectrum: `scan=${hits.length}`, decoy, isXL: false, short: false, sequence, score })
    for (const run of [0, 1]) for (let i = 0; i < 100; i++) add(run, `PEPTIDE${String.fromCharCode(65 + (i % 26))}${i}K`, 200 - i)
    add(0, 'DECOYAK', 99.7, true)
    add(1, 'DECOYBK', 99.5, true)
    add(1, 'XPEPTIDEK', 99)
    return hits
  }
  const x = (hits: PooledHit[]) => hits.findIndex((h) => h.sequence === 'XPEPTIDEK')

  it("holds a peptide of a single PSM to the search's peptide FDR, not its file's", () => {
    const hits = twoRuns()
    // run B alone: X is one of 101 peptides with one decoy as good, 0.99 %: within 1 %
    const runB = hits.filter((h) => h.run === 1)
    expect(pooledQValues(runB, 'auto').peptideQ[x(runB)]).toBeCloseTo(1 / 101, 12)
    // over both runs: the same 101 peptides, but both decoys are as good, 1.98 %: not within 1 %
    const pooled = pooledQValues(hits, 'auto')
    expect(pooled.peptideQ[x(hits)]).toBeCloseTo(2 / 101, 12)
    // at the PSM level, both runs' PSMs count too: 2 decoys of 201 PSMs, still within 1 %
    expect(pooled.q[x(hits)]).toBeCloseTo(2 / 201, 12)
    // every PSM of a peptide has its peptide's value
    const first = hits.findIndex((h) => h.sequence === hits[0].sequence && h.run === 1)
    expect(pooled.peptideQ[first]).toBe(pooled.peptideQ[0])
  })

  it('without decoys in a group: q-value 0 for its targets and no peptide-level one, as FalseDiscoveryRate', () => {
    const hits = twoRuns().filter((h) => !h.decoy)
    const pooled = pooledQValues(hits, 'auto')
    expect([...pooled.q].every((q) => q === 0)).toBe(true)
    expect([...pooled.peptideQ].every((q) => Number.isNaN(q))).toBe(true)
  })
})

describe('the score of rescored runs', () => {
  it("ranks by PEP, ties by the run's svm score, equal pairs equal", () => {
    const pep = Float64Array.from([0.01, 0.001, 0.01, 0.001, 0.5])
    const svm = Float64Array.from([1, 3, 2, 3, -1])
    // order: (0.001, 3) twice, (0.01, 2), (0.01, 1), (0.5, -1)
    expect([...rankScores(pep, svm)]).toEqual([-3, -0, -2, -0, -4])
  })
})
