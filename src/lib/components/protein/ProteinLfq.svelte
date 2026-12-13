<script lang="ts">
  // The roll-up of a label-free quantification for one protein (results/lfq.ts), in the protein panel's Coverage tab:
  // the protein (its peptides without cross-link: its amount) and each cross-linked site (the precursor ions of its
  // localized cross-link PSMs), the normalized MS1 intensity per sample. A site that changes across the samples unlike
  // the protein changes its binding beyond the protein's amount. Hovering a value gives the sample's name.
  import { formatCount, formatIntensity, sampleHeader } from '$lib/results/display'
  import { lfqOf, lfqRollupOf } from '$lib/results/lfq'
  import type { ResultModel } from '$lib/results/model'
  import { siteLabel, type CrossLinkedSite } from '$lib/results/protein'
  import { cn } from '$lib/utils'

  let { model, protein, sites }: { model: ResultModel; protein: number; sites: CrossLinkedSite[] } = $props()

  const q = $derived(lfqOf(model))
  const nS = $derived(model.samples.length)
  const rows = $derived.by(() => {
    if (!q) return []
    const p = protein
    const own = {
      label: 'Protein',
      title: 'Its peptides without cross-link: the protein’s amount',
      ions: q.protein.ions[p],
      intensity: q.protein.intensity.subarray(p * nS, (p + 1) * nS),
    }
    return [
      own,
      ...sites.map((s) => {
        const r = lfqRollupOf(model, q, s.rows)
        return { label: siteLabel(s), title: `Its localized cross-link PSMs (${s.psms}); quantified precursor ions: ${r.ions}`, ions: r.ions, intensity: r.intensity }
      }),
    ]
  })
  /** The conditions over the sample columns (adjacent columns of one condition are one group); none without any. */
  const groups = $derived.by(() => {
    const list: { name: string; span: number; first: number }[] = []
    model.samples.forEach((s, i) => {
      const name = s.condition ?? ''
      const last = list.at(-1)
      if (last && last.name === name) last.span++
      else list.push({ name, span: 1, first: i })
    })
    return list.some((g) => g.name !== '') ? list : []
  })
  const firstOfGroup = $derived(new Set(groups.slice(1).map((g) => g.first)))
  const normalized = $derived(q !== null && nS > 1 && q.normalizedBy > 0)
  const th = 'bg-background px-2 py-1 text-right font-medium text-muted-foreground'
</script>

{#if q && rows.length > 0}
  <div class="mt-3 flex flex-col gap-1.5" data-testid="protein-lfq">
    <p class="text-xs">
      <span class="font-medium">MS1 intensity:</span>
      <span class="text-muted-foreground"
        >label-free, per sample{normalized ? ', median-normalized' : ''}. Compare a site with the protein: a different change across the samples is a
        change of the binding beyond the protein’s amount.</span>
    </p>
    <div class="max-w-full overflow-x-auto rounded-md border">
      <table class="border-collapse text-xs tabular-nums" aria-label="MS1 intensity of the protein and its cross-linked sites">
        <thead>
          {#if groups.length > 0}
            <tr>
              <th class={th}></th>
              <th class={th}></th>
              {#each groups as g (g.first)}
                <th colspan={g.span} scope="colgroup" class={cn(th, 'text-left', g.first > 0 && 'border-l')}>{g.name}</th>
              {/each}
            </tr>
          {/if}
          <tr>
            <th scope="col" class={cn(th, 'text-left')}>Row</th>
            <th scope="col" class={th} title="Quantified precursor ions (peptide, charge and file)">Ions</th>
            {#each model.samples as s (s.index)}
              <th scope="col" class={cn(th, 'whitespace-nowrap', firstOfGroup.has(s.index) && 'border-l')} title={s.label}>{sampleHeader(s)}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as r, i (r.label)}
            <tr class={cn('border-t', i === 0 && 'bg-muted/40')} data-testid={i === 0 ? 'protein-lfq-protein' : 'protein-lfq-site'}>
              <th scope="row" class="px-2 py-1 text-left font-mono font-medium {i > 0 ? 'text-violet-800 dark:text-violet-300' : 'font-sans'}" title={r.title}
                >{r.label}</th>
              <td class="px-2 py-1 text-right">{formatCount(r.ions)}</td>
              {#each model.samples as s (s.index)}
                {@const v = r.intensity[s.index]}
                <td
                  class={cn('px-2 py-1 text-right', v !== v && 'text-muted-foreground', firstOfGroup.has(s.index) && 'border-l')}
                  title={v === v ? `${s.label}: ${formatIntensity(v)}` : `${s.label}: no quantified precursor ion`}>{formatIntensity(v)}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
