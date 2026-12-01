/// <reference types="node" />
// The reader with the FDR over all files (read.ts `pooledFdr`, pooled.ts) on the fixture of three inputs (fixtures/runs:
// two finished runs, one without decoys, and one that did not finish). Every PSM of a run (its `all`, OpenNuXL's -out)
// is made here from the run's filtered files, its targets, with copies of some cross-links as decoys.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { pooledQValues, isShortXL, type PooledHit } from './pooled'
import { countTargetPsms, FileNotFound, readOptionsOf, readSearch, type SearchFiles } from './read'
import { withinCutoffs } from './model'

const runs = join(__dirname, 'fixtures/runs')
const text = (name: string) => readFileSync(join(runs, name), 'utf8')
const STEMS = ['1__OpenNuXL_1_input', '2__no_decoys']
const identifications = (idxml: string) => idxml.match(/<PeptideIdentification[\s\S]*?<\/PeptideIdentification>/g) ?? []

/** The decoys added to run `k`: copies of its first cross-links, under new spectra. */
const DECOYS = [3, 2]

/** Every PSM of run `stem` as OpenNuXL's -out would have them: its cross-links and peptides, and the decoys. */
function allPsms(stem: string, decoys: number): string {
  const xls = text(`nuxl/${stem}_1.0000_XLs.idXML`)
  const peptides = identifications(text(`nuxl/${stem}_0.0000_peptides.idXML`))
  const copies = identifications(xls)
    .slice(0, decoys)
    .map((block, j) =>
      block
        .replace(/spectrum_reference="[^"]*"/, `spectrum_reference="decoy=${j}"`)
        .replaceAll('name="target_decoy" value="target"', 'name="target_decoy" value="decoy"'),
    )
  return xls.replace('</IdentificationRun>', `${[...peptides, ...copies].join('\n')}\n</IdentificationRun>`)
}

/** The fixture's folder, every PSM of each run at `all`, with `outputs` changed as given. */
function folder(outputs: (k: number, record: Record<string, unknown>) => Record<string, unknown> = (_, r) => r): SearchFiles {
  const served = new Map<string, string>()
  STEMS.forEach((stem, k) => {
    served.set(`nuxl/${stem}.idXML`, allPsms(stem, DECOYS[k]))
    served.set(`nuxl/${stem}.outputs.json`, JSON.stringify(outputs(k, JSON.parse(text(`nuxl/${stem}.outputs.json`)))))
  })
  return async (name) => {
    const own = served.get(name)
    if (own !== undefined) return new TextEncoder().encode(own)
    if (name.startsWith('/')) throw new FileNotFound(name)
    try {
      return new Uint8Array(readFileSync(join(runs, name)))
    } catch {
      throw new FileNotFound(name)
    }
  }
}

const POOLED = { pooled: { xlGroups: 'auto' as const } }

describe('the FDR over all files', () => {
  test("gives every PSM the q-values of the search's top hits, targets and decoys of every run", async () => {
    const perFile = await readSearch(folder())
    const pooled = await readSearch(folder(), POOLED)
    expect(perFile.nuxl.pooled).toBeUndefined()
    expect(pooled.nuxl.pooled).toEqual({ runs: 2, score: 'nuxl', shortGroup: false })
    expect(pooled.warnings.filter((w) => /FDR/.test(w))).toEqual([])
    // the same rows
    const ps = pooled.tables.psms
    expect(ps.count).toBe(perFile.tables.psms.count)
    expect(Array.from(ps.nativeId)).toEqual(Array.from(perFile.tables.psms.nativeId))

    // the expected values: the targets as the tables have them, the decoys as copied (NuXL's score, one scale)
    const hits: PooledHit[] = []
    for (let i = 0; i < ps.count; i++) {
      const sequence = pooled.tables.peptides.sequence[ps.peptide[i]]
      const isXL = ps.xl.isXL[i] === 1
      hits.push({
        run: ps.file[i],
        spectrum: ps.nativeId[i],
        decoy: false,
        isXL,
        short: isShortXL(isXL, sequence.length, ps.xl.adductLength[i]),
        sequence,
        score: ps.xl.nuxlScore[i],
      })
    }
    const targets = hits.length
    DECOYS.forEach((n, k) => {
      // (the first cross-links of the run's filtered file, in its order: its first rows of cross-links)
      const xlRows = hits.filter((h) => h.run === k && h.isXL).slice(0, n)
      xlRows.forEach((h, j) => hits.push({ ...h, spectrum: `decoy=${j}`, decoy: true }))
    })
    const expected = pooledQValues(hits, 'auto')
    for (let i = 0; i < targets; i++) {
      expect(ps.qValue[i], ps.nativeId[i]).toBe(expected.q[i])
      expect(Object.is(ps.xl.peptideQValue[i], expected.peptideQ[i]) || ps.xl.peptideQValue[i] === expected.peptideQ[i]).toBe(true)
      expect(ps.xl.fdrGroup[i]).toBe(expected.group[i])
    }
    // the peptides have no decoys in any run: q-value 0, no peptide-level one; the cross-links have decoys of both runs
    for (let i = 0; i < targets; i++) {
      if (ps.xl.isXL[i]) continue
      expect(ps.qValue[i]).toBe(0)
      expect(ps.xl.peptideQValue[i]).toBeNaN()
    }
    expect(Array.from(ps.qValue).some((q, i) => ps.xl.isXL[i] && q > 0)).toBe(true)

    // the counts agree: the summary's, and History's before the results are read
    let within = 0
    for (let i = 0; i < ps.count; i++) if (withinCutoffs(ps, i, 0.01, 0.01)) within++
    expect(pooled.summary.files.reduce((n, f) => n + f.targetPSMs, 0)).toBe(within)
    expect(await countTargetPsms(folder(), POOLED)).toBe(within)
  })

  test('stays per file, saying why, when a rescored run has no record of every PSM (an app before 0.12)', async () => {
    const old = await readSearch(
      folder((k, r) => (k === 0 ? { ...r, percolator: true } : r)),
      POOLED,
    )
    expect(old.nuxl.pooled).toBeUndefined()
    expect(old.warnings.some((w) => /per file, not over all files.*after Percolator/.test(w))).toBe(true)
  })

  test('has nothing to pool in a search of one run', async () => {
    const one: SearchFiles = async (name) => {
      if (name === 'inputs.json') return new TextEncoder().encode(JSON.stringify(JSON.parse(text('inputs.json')).slice(0, 1)))
      return folder()(name)
    }
    const r = await readSearch(one, POOLED)
    expect(r.nuxl.pooled).toBeUndefined()
    expect(r.warnings.filter((w) => /FDR/.test(w))).toEqual([])
  })

  test("is the search's choice: its pooledFdr, with its report:xl_fdr_groups", () => {
    expect(readOptionsOf(undefined)).toEqual({})
    expect(readOptionsOf({ parameters: {} })).toEqual({})
    expect(readOptionsOf({ pooledFdr: true, parameters: {} })).toEqual({ pooled: { xlGroups: 'auto' } })
    expect(readOptionsOf({ pooledFdr: true, parameters: { 'report:xl_fdr_groups': 'off' } })).toEqual({ pooled: { xlGroups: 'off' } })
  })
})
