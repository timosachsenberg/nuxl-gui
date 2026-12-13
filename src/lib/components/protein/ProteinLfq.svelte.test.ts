// @vitest-environment happy-dom
// The MS1 intensities of a protein and its cross-linked sites per sample, in the protein panel.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, describe, expect, it } from 'vitest'
import { input } from '$lib/design/fixtures'
import { resolveDesign } from '$lib/design/model'
import { buildModel } from '$lib/results/model'
import { crossLinkedSites } from '$lib/results/protein'
import { makeTables } from '$lib/results/synthetic'
import ProteinLfq from './ProteinLfq.svelte'

let shown: Record<string, unknown> | null = null
afterEach(() => {
  if (shown) unmount(shown)
  shown = null
  document.body.innerHTML = ''
})

function model(lfq: boolean) {
  const files = ['a.mzML', 'b.mzML']
  const tables = makeTables({
    files,
    proteins: [{ accession: 'P1', sequence: 'AAAAAKCCCCCK' }],
    peptides: [
      { sequence: 'AAAAAK', proteins: [0] },
      { sequence: 'CCCCCK', adduct: 'U-H2O', proteins: [0] },
    ],
    psms: [
      { peptide: 0, file: 0, lfq: lfq ? 1000 : undefined },
      { peptide: 0, file: 1, lfq: lfq ? 1000 : undefined },
      { peptide: 1, file: 0, site: 1, lfq: lfq ? 200 : undefined },
    ],
  })
  const design = resolveDesign([input('a.mzML', { condition: 'control', replicate: 1 }), input('b.mzML', { condition: 'treated', replicate: 1 })])
  return buildModel(tables, design, { showTechReplicates: false, psmFdr: 0.01, proteinFdr: 1, channels: null })
}

describe('ProteinLfq', () => {
  it('shows the protein and each site per sample, grouped by condition', () => {
    const m = model(true)
    shown = mount(ProteinLfq, { target: document.body, props: { model: m, protein: 0, sites: crossLinkedSites(m, 0) } })
    flushSync()
    const table = document.querySelector('[data-testid="protein-lfq"] table')!
    const heads = [...table.querySelectorAll('thead tr:first-child th')].map((th) => th.textContent?.trim())
    expect(heads).toEqual(['', '', 'control', 'treated'])
    const protein = [...document.querySelectorAll('[data-testid="protein-lfq-protein"] > *')].map((c) => c.textContent?.trim())
    expect(protein).toEqual(['Protein', '2', '1,000', '1,000'])
    const site = [...document.querySelectorAll('[data-testid="protein-lfq-site"] > *')].map((c) => c.textContent?.trim())
    expect(site).toEqual(['C8', '1', '200', '–'])
  })

  it('is not there without label-free quantification', () => {
    const m = model(false)
    shown = mount(ProteinLfq, { target: document.body, props: { model: m, protein: 0, sites: [] } })
    flushSync()
    expect(document.querySelector('[data-testid="protein-lfq"]')).toBeNull()
  })
})
