<script lang="ts">
  // The proteins of the open result: accession, gene, description, coverage, counts (at the search's
  // cutoffs: peptide PSMs at the peptide FDR, cross-link PSMs at the cross-link FDR), the cross-linked residues
  // and the cross-link PSMs, counts per sample grouped by condition, "found in". OpenNuXL has no protein FDR
  // and no protein groups. A row opens the protein panel at the right of the table (`onOpen`), which takes
  // room: the Description is hidden while it is open.
  import { formatCount, formatScore, parseAccession, parseDescription } from '$lib/results/display'
  import { fractionsOf, fractionsTitle } from '$lib/results/model'
  import { proteinXlSites } from '$lib/results/protein'
  import type { LevelState, ResultsView } from '$lib/results/view.svelte'
  import { tableColumns, sampleIndex, type CellDef } from './cells'
  import { quantCells } from './quant-cells'
  import DataTable from './DataTable.svelte'
  import Marker from './Marker.svelte'

  let { view, level, onOpen }: { view: ResultsView; level: LevelState; onOpen: (protein: number) => void } = $props()

  const m = $derived(view.model)
  const pr = $derived(m.tables.proteins)
  const nS = $derived(m.samples.length)
  const nBio = $derived(new Set(m.columnSample).size)
  const xlSites = $derived(proteinXlSites(m))

  function cells(id: string): CellDef {
    const quant = quantCells(m, 'proteins', id)
    if (quant) return quant
    const s = sampleIndex(id)
    if (s >= 0) {
      const count = (p: number) => m.protein.perSample[p * nS + s]
      return { cell: (p) => (count(p) === 0 ? '–' : formatCount(count(p))), placeholder: (p) => count(p) === 0 }
    }
    switch (id) {
      case 'accession':
        return { cell: () => accessionCell, cellTitle: (p) => pr.accession[p] }
      case 'gene':
        return { cell: (p) => parseDescription(pr.description[p]).gene ?? '–', placeholder: (p) => parseDescription(pr.description[p]).gene === null }
      case 'description':
        return { cell: (p) => parseDescription(pr.description[p]).name, cellTitle: (p) => pr.description[p] }
      case 'coverage':
        return { cell: () => coverageCell }
      case 'peptides':
        return { cell: (p) => formatCount(m.protein.peptides[p]) }
      case 'psms':
        return { cell: (p) => formatCount(m.protein.psms[p]) }
      case 'xlSites':
        return { cell: (p) => (xlSites[p] === 0 ? '–' : formatCount(xlSites[p])), placeholder: (p) => xlSites[p] === 0 }
      case 'xlPsms':
        return { cell: (p) => (m.protein.xlPsms[p] === 0 ? '–' : formatCount(m.protein.xlPsms[p])), placeholder: (p) => m.protein.xlPsms[p] === 0 }
      case 'foundIn':
        return { cell: (p) => `${m.protein.foundIn[p]} / ${nBio}`, class: 'text-muted-foreground' }
      case 'foundInFractions':
        return {
          cell: (p) => `${m.protein.foundInFractions[p]} / ${m.fractions.length}`,
          cellTitle: (p) => fractionsTitle(fractionsOf(m, m.protein.inFraction, p)),
          class: 'text-muted-foreground',
        }
      case 'score':
        return { cell: (p) => formatScore(pr.score[p], 0) }
      case 'length':
        return { cell: (p) => formatCount(pr.sequence[p].length) }
      default:
        return { cell: () => '' }
    }
  }

  // with the panel open the table gives up its Description and narrows its count columns
  const narrow: Record<string, number> = { coverage: 112, peptides: 84, psms: 72, xlSites: 72, xlPsms: 72, foundIn: 78, foundInFractions: 84 }
  const columns = $derived.by(() => {
    const all = tableColumns(level.visible, cells)
    if (view.panel === null) return all
    return all
      .filter((c) => c.id !== 'description')
      .map((c) => {
        const width = narrow[c.id] ?? (sampleIndex(c.id) >= 0 ? 46 : undefined)
        return width !== undefined && typeof c.width === 'number' ? { ...c, width: Math.min(c.width, width) } : c
      })
  })

  let table = $state<DataTable | null>(null)
  /** Makes the protein's row the grid's active one and gives the grid the focus (the panel closed). */
  export function focusRow(protein: number | null): void {
    table?.focusRow(protein)
  }
</script>

{#snippet accessionCell(p: number)}
  {@const a = parseAccession(pr.accession[p])}
  <span class="font-mono text-[12.5px]">{a.id}</span>{#if a.contaminant}<Marker text="contaminant" />{/if}{#if pr.decoy[p]}<Marker
      text="decoy" />{/if}
{/snippet}

{#snippet coverageCell(p: number)}
  {@const c = m.protein.coverage[p]}
  <span class="inline-flex items-center gap-1.5">
    <span class="h-1.5 w-[54px] overflow-hidden rounded-full bg-muted"
      ><span class="block h-full rounded-full bg-ion-b" style:width="{(c * 100).toFixed(1)}%"></span></span
    ><span class="text-xs text-muted-foreground">{(c * 100).toFixed(0)} %</span>
  </span>
{/snippet}

<DataTable
  bind:this={table}
  label="Proteins"
  rows={level.rows}
  {columns}
  sort={level.effectiveSort}
  onSort={(key) => level.sortBy(key)}
  onRowClick={onOpen}
  selected={level.selected}
  empty={level.emptyText} />
