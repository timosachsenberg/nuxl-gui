<script lang="ts">
  // The Samples tab: for each sample of the design, grouped by condition, how many PSMs (and of them
  // cross-link PSMs), peptides and proteins the search found in it, counted as the tables count (see `sampleTable`). A condition's row
  // and the last row count each peptide and protein once, so they are not the sums of the rows above. With an isobaric
  // quantification, the channel table below it: which sample each reporter channel holds, and the roll-up's options
  // (results/quant.ts), changed here after the search (kept in the search folder's channels.json).
  import ChannelTable from '$lib/components/search/ChannelTable.svelte'
  import { Button } from '$lib/components/ui/button'
  import { Switch } from '$lib/components/ui/switch'
  import { lfqOf } from '$lib/results/lfq'
  import { FEW_REPORTERS, LOW_PURITY, LOW_SN, NO_SIGNAL, NO_SN, quantOf, snMissingText, snUnavailable } from '$lib/results/quant'
  import * as Table from '$lib/components/ui/table'
  import { formatCount } from '$lib/results/display'
  import { cutoffText } from '$lib/results/overview'
  import { sampleTable, type SampleCounts } from '$lib/results/samples'
  import type { ResultsView } from '$lib/results/view.svelte'

  let { view }: { view: ResultsView } = $props()

  const m = $derived(view.model)
  const table = $derived(sampleTable(m))
  const files = (samples: { files: number }[]) => samples.reduce((n, s) => n + s.files, 0)
  const allFiles = $derived(table.groups.reduce((n, g) => n + files(g.samples), 0))

  const cutoffs = $derived(`peptide PSMs at the peptide FDR, ${cutoffText(m.psmFdr)}, cross-link PSMs at the cross-link FDR, ${cutoffText(m.xlFdr)}`)
  const titles = $derived({
    psms: `Target PSMs at the search's cutoffs (${cutoffs}). Contaminants are included.`,
    xlPsms: `Of the PSMs, the cross-link PSMs (at the cross-link FDR, ${cutoffText(m.xlFdr)}).`,
    peptides:
      `Distinct peptide sequences with a target PSM at the search's cutoffs. A sequence and its modified and cross-linked forms count once, ` +
      `like the protein counts. The Peptides tab lists each form in its own row. Condition rows and the All samples row count each sequence once.`,
    proteins:
      'Proteins with a PSM in the sample (OpenNuXL estimates no protein FDR). Condition rows and the All samples row count each protein once.',
  })

  const quant = $derived(quantOf(m))
  const lfq = $derived(lfqOf(m))
  const lfqNormalized = $derived(lfq !== null && m.samples.length > 1 && lfq.normalizedBy > 0)
  const quantCounts = $derived.by(() => {
    if (!quant) return null
    let lowPurity = 0
    let noSignal = 0
    let fewReporters = 0
    let noSN = 0
    let lowSN = 0
    for (const s of quant.status) {
      if (s === LOW_PURITY) lowPurity++
      else if (s === NO_SIGNAL) noSignal++
      else if (s === FEW_REPORTERS) fewReporters++
      else if (s === NO_SN) noSN++
      else if (s === LOW_SN) lowSN++
    }
    return { lowPurity, noSignal, fewReporters, noSN, lowSN }
  })
  const changed = $derived(JSON.stringify(view.channelEdit) !== JSON.stringify(view.result.channels ?? { channels: [] }))

  const head = 'h-auto border-b px-2.5 py-1.5 text-right font-medium text-muted-foreground'
  const cell = 'border-b px-2.5 py-1.5 text-right'
  const foot = 'px-2.5 py-1.5 text-right font-medium'
</script>

{#snippet numbers(c: SampleCounts, style: string)}
  <Table.Cell data-column="psms" class={style}>{formatCount(c.psms)}</Table.Cell>
  <Table.Cell data-column="xl-psms" class={style}>{formatCount(c.xlPsms)}</Table.Cell>
  <Table.Cell data-column="peptides" class={style}>{formatCount(c.peptides)}</Table.Cell>
  <Table.Cell data-column="proteins" class={style}>{formatCount(c.proteins)}</Table.Cell>
{/snippet}

<div class="flex flex-col gap-3 pb-6">
  <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
    <p class="text-xs text-muted-foreground" data-testid="samples-note">
      Counts use target PSMs at the search's cutoffs ({cutoffs}). Peptides are distinct sequences. The key figures count
      peptide forms; the totals here count distinct sequences.
    </p>
    {#if view.hasTechReplicates}
      <!-- the same setting as the Columns menu of the Proteins and Peptides tabs -->
      <label class="flex items-center gap-2 text-xs">
        <Switch size="sm" checked={view.showTechReplicates} onCheckedChange={(on) => view.setShowTechReplicates(on)} />
        Show technical replicates separately
      </label>
    {/if}
  </div>
  <div class="rounded-lg border bg-background">
    <Table.Root class="text-xs tabular-nums" aria-label="Samples by condition">
      <Table.Header>
        <Table.Row class="hover:bg-transparent">
          <Table.Head scope="col" class="{head} text-left">Sample</Table.Head>
          <Table.Head scope="col" class={head} title="Searched files of this sample. These are its fractions, plus its repeats if technical replicates are merged.">Files</Table.Head>
          <Table.Head scope="col" class={head} title={titles.psms}>PSMs</Table.Head>
          <Table.Head scope="col" class={head} title={titles.xlPsms}>Cross-link PSMs</Table.Head>
          <Table.Head scope="col" class={head} title={titles.peptides}>Peptides</Table.Head>
          <Table.Head scope="col" class={head} title={titles.proteins}>Proteins</Table.Head>
        </Table.Row>
      </Table.Header>
      {#each table.groups as group (group.name ?? '')}
        <Table.Body>
          {#if group.name !== null}
            <Table.Row class="bg-muted/40 hover:bg-muted/40" data-testid="condition-row">
              <Table.Head scope="rowgroup" class="h-auto border-b px-2.5 py-1.5 text-left font-semibold"
                >{group.name}<span class="ml-1.5 font-normal text-muted-foreground">· {group.sampleCount} {group.sampleCount === 1 ? 'sample' : 'samples'}</span></Table.Head>
              <Table.Cell data-column="files" class="{cell} font-medium">{formatCount(files(group.samples))}</Table.Cell>
              {@render numbers(group.counts, `${cell} font-medium`)}
            </Table.Row>
          {/if}
          {#each group.samples as s (s.column)}
            <Table.Row data-testid="sample-row">
              <Table.Head scope="row" class="h-auto border-b py-1.5 text-left font-normal {group.name !== null ? 'pr-2.5 pl-6' : 'px-2.5'}">{s.label}</Table.Head>
              <Table.Cell data-column="files" class={cell}>{formatCount(s.files)}</Table.Cell>
              {@render numbers(s.counts, cell)}
            </Table.Row>
          {/each}
        </Table.Body>
      {/each}
      <Table.Footer>
        <Table.Row class="hover:bg-transparent">
          <Table.Head scope="row" class="h-auto px-2.5 py-1.5 text-left font-semibold">All samples</Table.Head>
          <Table.Cell data-column="files" class={foot}>{formatCount(allFiles)}</Table.Cell>
          {@render numbers(table.total, foot)}
        </Table.Row>
      </Table.Footer>
    </Table.Root>
  </div>

  {#if quant && quantCounts}
    <section class="flex max-w-3xl flex-col gap-2" data-testid="quant-channels" aria-labelledby="quant-channels-title">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 id="quant-channels-title" class="text-[13px] font-semibold">Reporter channels</h2>
        {#if changed}
          <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" onclick={() => view.resetChannels()}>Back to the search’s channels</Button>
        {/if}
      </div>
      <p class="text-xs text-muted-foreground" data-testid="quant-summary">
        {formatCount(quant.quantified)} target PSMs within the search’s cutoffs are quantified{quant.quantity === 'sn' ? ' (by the S/N of their reporter ions)' : ''}{#if quantCounts.lowPurity > 0}; {formatCount(
            quantCounts.lowPurity,
          )} have a precursor purity below {quant.minPurity}{/if}{#if quantCounts.noSignal > 0}; {formatCount(quantCounts.noSignal)} have no reporter
          ion signal{/if}{#if quantCounts.fewReporters > 0}; {formatCount(quantCounts.fewReporters)} have fewer than {quant.minReporters} reporter
          ions{/if}{#if quantCounts.noSN > 0}; {formatCount(quantCounts.noSN)} have no S/N{/if}{#if quantCounts.lowSN > 0}; {formatCount(
            quantCounts.lowSN,
          )} have a mean S/N below {quant.minMeanSN}{/if}. {quant.plexes.length === 1 ? 'One plex' : `${quant.plexes.length} plexes (${quant.plexes.map((p) => p.label).join(', ')})`}{quant.normalized
          ? `, normalized by the median of ${quant.plexes.length === 1 ? `${formatCount(quant.normalizedBy[0])} peptide PSMs` : 'their peptide PSMs'}`
          : ', not normalized'}. The Peptides and Proteins tables and the protein panel show the roll-up; changes apply there at once.
      </p>
      <ChannelTable
        channels={m.tables.psms.xl.reporterChannels}
        id="result-channels"
        design={view.channelEdit}
        onField={(channel, field, value) => view.setChannelField(channel, field, value)}
        onOption={(option, value) => view.setChannelOption(option, value)}
        sn={{ unavailable: snUnavailable(quant), missing: snMissingText(quant) }} />
      {#if view.channelsError}
        <p class="text-xs text-destructive" role="alert">{view.channelsError}</p>
      {/if}
    </section>
  {/if}

  {#if lfq}
    <section class="flex max-w-3xl flex-col gap-2" data-testid="lfq-summary" aria-labelledby="lfq-title">
      <h2 id="lfq-title" class="text-[13px] font-semibold">Label-free quantification</h2>
      <p class="text-xs text-muted-foreground">
        {formatCount(lfq.quantified)} target PSMs within the search’s cutoffs have an MS1 intensity (the feature of their precursor ion).
        {#if lfqNormalized}
          Each sample is normalized to the mean of the samples’ median log2 intensities of {formatCount(lfq.normalizedBy)} peptides without
          cross-link and contaminant:
          {#each m.samples as s, i (s.index)}<span class="whitespace-nowrap">{s.label} ×{lfq.factors[s.index].toFixed(2)}</span
            >{#if i < m.samples.length - 1}{', '}{/if}{/each}.
        {:else}
          The intensities are not normalized{m.samples.length > 1 ? ' (no peptide without cross-link has one)' : ' (one sample)'}.
        {/if}
        The Peptides and Proteins tables and the protein panel show the MS1 intensity per sample.
      </p>
    </section>
  {/if}
</div>
