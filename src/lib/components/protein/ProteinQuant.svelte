<script lang="ts">
  // The roll-up of an isobaric quantification for one protein (results/quant.ts), in the protein panel's Coverage tab:
  // the protein (its peptides without cross-link: its amount) and each cross-linked site (its localized, quantified
  // cross-link PSMs), per channel of each plex relative to the plex's reference channels (else their mean). A site whose
  // pattern differs from the protein's changes its binding beyond the protein's amount. Hovering a value gives the
  // summed intensity (or S/N, the roll-up's quantity).
  import { formatCount, formatQuantity, formatRelative } from '$lib/results/display'
  import type { ResultModel } from '$lib/results/model'
  import { siteLabel, type CrossLinkedSite } from '$lib/results/protein'
  import { quantityName, quantOf, rollupOf } from '$lib/results/quant'
  import { cn } from '$lib/utils'

  let { model, protein, sites }: { model: ResultModel; protein: number; sites: CrossLinkedSite[] } = $props()

  const q = $derived(quantOf(model))
  const rows = $derived.by(() => {
    if (!q) return []
    const n = q.columns.length
    const p = protein
    const own = {
      label: 'Protein',
      title: 'Its peptides without cross-link: the protein’s amount',
      psms: q.protein.psms[p],
      sum: q.protein.sum.subarray(p * n, (p + 1) * n),
      relative: q.protein.relative.subarray(p * n, (p + 1) * n),
    }
    return [
      own,
      ...sites.map((s) => {
        const r = rollupOf(model, q, s.rows)
        return { label: siteLabel(s), title: `Its localized cross-link PSMs (${s.psms}; quantified ${r.psms})`, psms: r.psms, sum: r.sum, relative: r.relative }
      }),
    ]
  })
  const th = 'bg-background px-2 py-1 text-right font-medium text-muted-foreground'
</script>

{#if q && rows.length > 0}
  <div class="mt-3 flex flex-col gap-1.5" data-testid="protein-quant">
    <p class="text-xs">
      <span class="font-medium">Reporter ions:</span>
      <span class="text-muted-foreground"
        >relative to {q.channels.some((c) => c.reference) ? 'the reference channels' : 'the mean of the channels'} of each plex{q.normalized
          ? ', normalized'
          : ''}{q.quantity === 'sn' ? ' (summed S/N)' : ''}. Compare a site with the protein: a different pattern is a change of the binding beyond the protein’s amount.</span>
    </p>
    <div class="max-w-full overflow-x-auto rounded-md border">
      <table class="border-collapse text-xs tabular-nums" aria-label="Reporter ions of the protein and its cross-linked sites">
        <thead>
          {#if q.plexes.length > 1}
            <tr>
              <th class={th}></th>
              <th class={th}></th>
              {#each q.plexes as plex (plex.label)}
                <th colspan={q.channels.length} scope="colgroup" class={cn(th, 'border-l text-left')}>{plex.label}</th>
              {/each}
            </tr>
          {/if}
          <tr>
            <th scope="col" class={cn(th, 'text-left')}>Row</th>
            <th scope="col" class={th} title="Quantified PSMs">PSMs</th>
            {#each q.columns as c (c.key)}
              <th scope="col" class={cn(th, 'whitespace-nowrap', c.channel === 0 && q.plexes.length > 1 && 'border-l')} title="Channel {q.channels[c.channel].channel}{c.reference ? ' (reference)' : ''}"
                >{q.channels[c.channel].condition === null ? q.channels[c.channel].channel : q.channels[c.channel].label}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as r, i (r.label)}
            <tr class={cn('border-t', i === 0 && 'bg-muted/40')} data-testid={i === 0 ? 'protein-quant-protein' : 'protein-quant-site'}>
              <th scope="row" class="px-2 py-1 text-left font-mono font-medium {i > 0 ? 'text-violet-800 dark:text-violet-300' : 'font-sans'}" title={r.title}
                >{r.label}</th>
              <td class="px-2 py-1 text-right">{formatCount(r.psms)}</td>
              {#each q.columns as c, col (c.key)}
                {@const v = r.relative[col]}
                <td
                  class={cn('px-2 py-1 text-right', v !== v && 'text-muted-foreground', c.channel === 0 && q.plexes.length > 1 && 'border-l')}
                  title={r.sum[col] === r.sum[col] ? `${formatQuantity(r.sum[col], q.quantity)}, the summed ${quantityName(q)}` : 'No quantified PSM in this plex'}
                  >{formatRelative(v)}</td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
{/if}
