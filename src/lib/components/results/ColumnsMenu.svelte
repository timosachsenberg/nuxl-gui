<script lang="ts">
  // The column settings of a level: the optional columns, technical replicates, and how peptides
  // show their modifications (marked residues or ProForma; a setting that persists), and what the quantities of the
  // Peptides and Proteins tables show (relative, normalized or raw) and whether they have bars (settings that persist).
  import { buttonVariants } from '$lib/components/ui/button'
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu'
  import { displaySettings, type ModMode, type QuantValues } from '$lib/format/settings.svelte'
  import { lfqColumn } from '$lib/results/lfq'
  import { quantOf } from '$lib/results/quant'
  import { reportersColumn, reporterSNColumn } from '$lib/results/reporters'
  import { samplesColumn } from '$lib/results/table-columns'
  import type { LevelState, ResultsView } from '$lib/results/view.svelte'
  import { cn } from '$lib/utils'

  let { view, level }: { view: ResultsView; level: LevelState } = $props()

  const optional = $derived(level.specs.filter((s) => s.optional !== undefined))
  const hasSamples = $derived(level.specs.some((s) => s.id.startsWith('sample:')))
  const hasReporters = $derived(level.specs.some((s) => s.id.startsWith('reporter:')))
  const hasReporterSN = $derived(level.specs.some((s) => s.id.startsWith('reporterSN:')))
  const hasLfq = $derived(level.specs.some((s) => s.id.startsWith('lfq:')))
  /** What the quantities show; without reporter ions "relative" is the normalized MS1 intensities. */
  const quantMode = $derived(!hasReporters && displaySettings.quantValues === 'relative' ? 'normalized' : displaySettings.quantValues)
  /** The reporter ions' roll-up sums their S/N (else the intensities, as the MS1 quantities). */
  const sn = $derived(hasReporters && quantOf(view.model)?.quantity === 'sn')
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger class={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'h-7 px-2.5 text-xs')}>Columns</DropdownMenu.Trigger>
  <DropdownMenu.Content class="w-auto min-w-60" align="end">
    <DropdownMenu.Group>
      <DropdownMenu.Label class="text-xs text-muted-foreground">Columns</DropdownMenu.Label>
      {#if hasSamples}
        <DropdownMenu.CheckboxItem
          checked={!level.hidden.includes(samplesColumn)}
          onCheckedChange={(on) => level.toggleColumn(samplesColumn, on)}>Counts per sample</DropdownMenu.CheckboxItem>
      {/if}
      {#if hasReporters}
        <DropdownMenu.CheckboxItem
          checked={!level.hidden.includes(reportersColumn)}
          onCheckedChange={(on) => level.toggleColumn(reportersColumn, on)}>{level.level === 'psms' ? 'Reporter ion intensities' : 'Reporter ions per channel'}</DropdownMenu.CheckboxItem>
      {/if}
      {#if hasReporterSN}
        <DropdownMenu.CheckboxItem checked={!level.hidden.includes(reporterSNColumn)} onCheckedChange={(on) => level.toggleColumn(reporterSNColumn, on)}
          >Reporter ion S/N</DropdownMenu.CheckboxItem>
      {/if}
      {#if hasLfq}
        <DropdownMenu.CheckboxItem checked={!level.hidden.includes(lfqColumn)} onCheckedChange={(on) => level.toggleColumn(lfqColumn, on)}
          >MS1 intensity per sample</DropdownMenu.CheckboxItem>
      {/if}
      {#each optional as s (s.id)}
        <DropdownMenu.CheckboxItem checked={!level.hidden.includes(s.id)} onCheckedChange={(on) => level.toggleColumn(s.id, on)}
          >{s.header}</DropdownMenu.CheckboxItem>
      {/each}
    </DropdownMenu.Group>
    {#if level.level !== 'psms' && (hasReporters || hasLfq)}
      <DropdownMenu.Separator />
      <DropdownMenu.Group>
        <DropdownMenu.Label class="text-xs text-muted-foreground">Quantities</DropdownMenu.Label>
        <DropdownMenu.RadioGroup value={quantMode} onValueChange={(v) => (displaySettings.quantValues = v as QuantValues)}>
          {#if hasReporters}
            <DropdownMenu.RadioItem value="relative">Relative to the reference</DropdownMenu.RadioItem>
          {/if}
          <DropdownMenu.RadioItem value="normalized">{sn ? (hasLfq ? 'Normalized S/N and intensities' : 'Normalized S/N') : 'Normalized intensities'}</DropdownMenu.RadioItem>
          <DropdownMenu.RadioItem value="raw">{sn ? (hasLfq ? 'Raw S/N and intensities' : 'Raw S/N') : 'Raw intensities'}</DropdownMenu.RadioItem>
        </DropdownMenu.RadioGroup>
        <DropdownMenu.CheckboxItem checked={displaySettings.quantBars} onCheckedChange={(on) => (displaySettings.quantBars = on)}
          >Bars per row</DropdownMenu.CheckboxItem>
        <!-- without bars the numbers always show -->
        <DropdownMenu.CheckboxItem
          checked={displaySettings.quantNumbers || !displaySettings.quantBars}
          disabled={!displaySettings.quantBars}
          onCheckedChange={(on) => (displaySettings.quantNumbers = on)}>Numbers</DropdownMenu.CheckboxItem>
      </DropdownMenu.Group>
    {/if}
    {#if hasSamples && view.hasTechReplicates}
      <DropdownMenu.Separator />
      <DropdownMenu.CheckboxItem checked={view.showTechReplicates} onCheckedChange={(on) => view.setShowTechReplicates(on)}
        >Show technical replicates separately</DropdownMenu.CheckboxItem>
    {/if}
    <DropdownMenu.Separator />
    <DropdownMenu.Group>
      <DropdownMenu.Label class="text-xs text-muted-foreground">Modifications</DropdownMenu.Label>
      <DropdownMenu.RadioGroup
        value={displaySettings.modMode}
        onValueChange={(v) => (displaySettings.modMode = v as ModMode)}>
        <DropdownMenu.RadioItem value="marked">Marked residues</DropdownMenu.RadioItem>
        <DropdownMenu.RadioItem value="proforma">ProForma</DropdownMenu.RadioItem>
      </DropdownMenu.RadioGroup>
    </DropdownMenu.Group>
  </DropdownMenu.Content>
</DropdownMenu.Root>
