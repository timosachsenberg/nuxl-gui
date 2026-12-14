<script lang="ts">
  // The column settings of a level: the optional columns, technical replicates, and how peptides
  // show their modifications (marked residues or ProForma; a setting that persists), and whether the quantities of
  // the Peptides and Proteins tables have bars (a setting that persists).
  import { buttonVariants } from '$lib/components/ui/button'
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu'
  import { displaySettings, type ModMode } from '$lib/format/settings.svelte'
  import { lfqColumn } from '$lib/results/lfq'
  import { reportersColumn } from '$lib/results/reporters'
  import { samplesColumn } from '$lib/results/table-columns'
  import type { LevelState, ResultsView } from '$lib/results/view.svelte'
  import { cn } from '$lib/utils'

  let { view, level }: { view: ResultsView; level: LevelState } = $props()

  const optional = $derived(level.specs.filter((s) => s.optional !== undefined))
  const hasSamples = $derived(level.specs.some((s) => s.id.startsWith('sample:')))
  const hasReporters = $derived(level.specs.some((s) => s.id.startsWith('reporter:')))
  const hasLfq = $derived(level.specs.some((s) => s.id.startsWith('lfq:')))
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
          onCheckedChange={(on) => level.toggleColumn(reportersColumn, on)}>{level.level === 'psms' ? 'Reporter ion intensities' : 'Reporter ions (relative)'}</DropdownMenu.CheckboxItem>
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
      <DropdownMenu.CheckboxItem checked={displaySettings.quantBars} onCheckedChange={(on) => (displaySettings.quantBars = on)}
        >Bars under the quantities</DropdownMenu.CheckboxItem>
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
