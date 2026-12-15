<script lang="ts">
  // The channel table of an isobaric quantification: per reporter channel its Condition, Replicate and whether it is a
  // reference channel (pool, bridge), and below it the roll-up's options (minimum precursor purity, median
  // normalization; in the Samples tab also the quantity, intensities or S/N, which only the search's results can tell
  // to be there). New search's Quantification card and the results' Samples tab show it; one assignment holds for
  // every plex. Empty replicates are numbered within their condition (grey); a channel without a condition is a sample
  // of its own. Pasting several lines into a Condition or Replicate cell fills the cells below, as from a spreadsheet
  // column.
  import { Checkbox } from '$lib/components/ui/checkbox'
  import { Label } from '$lib/components/ui/label'
  import { Switch } from '$lib/components/ui/switch'
  import {
    DEFAULT_MIN_PURITY,
    minPurityOf,
    normalizesChannels,
    parseMinPurity,
    quantityOf,
    resolveChannels,
    type ChannelDesign,
    type ChannelInput,
  } from '$lib/design/channels'
  import { parsePositiveInt } from '$lib/design/model'
  import { cn } from '$lib/utils'
  import DesignCell from './DesignCell.svelte'

  type ChannelOption = 'minPurity' | 'normalize' | 'quantity'

  let {
    channels,
    design,
    id = 'channels',
    onField,
    onOption,
    sn,
  }: {
    /** The channel names, in the order of the labels. */
    channels: readonly string[]
    design: ChannelDesign
    /** A prefix of the ids of the inputs (two tables can be on a page). */
    id?: string
    onField: <K extends 'condition' | 'replicate' | 'reference'>(channel: string, field: K, value: ChannelInput[K]) => void
    onOption: (option: ChannelOption, value: ChannelDesign[ChannelOption]) => void
    /**
     * The choice of the quantity (after the search): whether the roll-up can use the reporter ions' S/N, and why not
     * (`unavailable`); none: not offered (before the search).
     */
    sn?: { unavailable: string | null }
  } = $props()

  const resolved = $derived(resolveChannels(channels, design))
  const entered = $derived(new Map(design.channels.map((c) => [c.channel, c])))
  const conditions = $derived([...new Set(design.channels.map((c) => c.condition?.trim()).filter((c): c is string => !!c))])
  const purity = $derived(minPurityOf(design))
  const normalize = $derived(normalizesChannels(design))
  const useSN = $derived(sn !== undefined && sn.unavailable === null && quantityOf(design) === 'sn')
  let purityText = $state<string | null>(null)
  const purityInvalid = $derived(purityText !== null && parseMinPurity(purityText) === null)

  // several lines pasted into a cell: the cell and the ones below it, as a spreadsheet does
  function paste(event: ClipboardEvent) {
    const input = event.target as HTMLInputElement | null
    const column = input?.dataset.column
    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (!input || (column !== 'condition' && column !== 'replicate') || !/[\r\n]/.test(text.trim())) return
    event.preventDefault()
    const lines = text.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')
    const start = Number(input.dataset.row)
    lines.forEach((line, j) => {
      const channel = channels[start + j]
      if (channel === undefined) return
      const t = line.split('\t')[0].trim()
      if (column === 'condition') onField(channel, 'condition', t === '' ? undefined : t)
      else {
        const n = parsePositiveInt(t)
        if (n !== null) onField(channel, 'replicate', n)
      }
    })
  }

  const th = 'sticky top-0 z-10 bg-card px-2.5 py-2 align-bottom font-medium shadow-[inset_0_-1px_0_var(--border)]'
</script>

<div class="flex flex-col gap-2" data-testid="channel-table">
  <div class="relative max-h-[50vh] w-full overflow-auto rounded-md border">
    <table class="w-full min-w-[420px] table-fixed border-collapse text-[13px] tabular-nums" onpaste={paste} aria-label="Reporter channels">
      <thead>
        <tr class="text-left text-xs text-muted-foreground">
          <th scope="col" class="{th} w-[84px]">Channel</th>
          <th scope="col" class={th}>Condition</th>
          <th scope="col" class="{th} w-[96px]">Replicate</th>
          <th scope="col" class="{th} w-[84px] text-center" title="A pool or bridge channel: the relative values of a plex are to its reference channels"
            >Reference</th>
          <th scope="col" class="{th} w-[120px]">Sample</th>
        </tr>
      </thead>
      <tbody>
        {#each resolved as c, i (c.channel)}
          {@const input = entered.get(c.channel)}
          <tr class="border-b last:border-b-0">
            <th scope="row" class="px-2.5 py-1 text-left font-mono text-[12.5px] font-normal">{c.channel}</th>
            <td class="px-2.5 py-1">
              <DesignCell
                kind="text"
                column="condition"
                row={i}
                label="Condition of channel {c.channel}"
                list="{id}-conditions"
                value={input?.condition}
                onChange={(v) => onField(c.channel, 'condition', v as string | undefined)} />
            </td>
            <td class="px-2.5 py-1">
              <DesignCell
                kind="int"
                column="replicate"
                row={i}
                label="Replicate of channel {c.channel}"
                placeholder={c.condition !== null && c.assumed.replicate ? String(c.replicate) : ''}
                value={input?.replicate}
                onChange={(v) => onField(c.channel, 'replicate', v as number | undefined)} />
            </td>
            <td class="px-2.5 py-1 text-center">
              <Checkbox
                aria-label="Channel {c.channel} is a reference"
                checked={c.reference}
                onCheckedChange={(on) => onField(c.channel, 'reference', on === true ? true : undefined)} />
            </td>
            <td class={cn('truncate px-2.5 py-1 text-xs', c.condition === null && 'text-muted-foreground italic')} title={c.label}
              >{c.label}{#if c.reference}<span class="ml-1 text-muted-foreground">(ref.)</span>{/if}</td>
          </tr>
        {/each}
      </tbody>
    </table>
    <datalist id="{id}-conditions">
      {#each conditions as condition (condition)}<option value={condition}></option>{/each}
    </datalist>
  </div>
  <p class="text-xs text-muted-foreground">
    One assignment for every plex. A channel without a condition is a sample of its own; empty replicates are numbered
    within their condition (grey). Paste a column from a spreadsheet into a cell to fill the cells below.
  </p>
  <div class="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
    <div class="flex items-center gap-2">
      <Label for="{id}-purity" class="text-xs font-normal">Minimum precursor purity</Label>
      <input
        id="{id}-purity"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        aria-invalid={purityInvalid}
        title={purityInvalid ? 'A number from 0 to 1' : 'PSMs whose precursor purity is below are not quantified (0: all)'}
        class={cn(
          'h-7 w-16 rounded-[5px] border border-input bg-background px-2 text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30',
          purityInvalid && 'border-destructive bg-destructive/5',
        )}
        placeholder={String(DEFAULT_MIN_PURITY)}
        value={purityText ?? (design.minPurity === undefined ? '' : String(purity))}
        oninput={(e) => {
          purityText = e.currentTarget.value
          const p = parseMinPurity(purityText)
          if (p !== null) onOption('minPurity', p)
        }}
        onblur={() => {
          if (!purityInvalid) purityText = null
        }} />
    </div>
    <div class="flex items-center gap-2">
      <Switch id="{id}-normalize" size="sm" checked={normalize} onCheckedChange={(on) => onOption('normalize', on ? undefined : false)} />
      <Label for="{id}-normalize" class="text-xs font-normal" title="Scales each channel so that the medians of the peptide PSMs (no cross-links, no contaminants) are equal within a plex"
        >Normalize channels (median)</Label>
    </div>
    {#if sn}
      <div class="flex items-center gap-2">
        <Switch
          id="{id}-sn"
          size="sm"
          checked={useSN}
          disabled={sn.unavailable !== null}
          aria-describedby={sn.unavailable !== null ? `${id}-sn-hint` : undefined}
          onCheckedChange={(on) => onOption('quantity', on ? 'sn' : undefined)} />
        <Label
          for="{id}-sn"
          class="text-xs font-normal"
          title="Sums the reporter ions’ signal-to-noise ratios (to the noise the instrument sampled) instead of their intensities"
          >Sum the S/N, not the intensities</Label>
      </div>
    {/if}
  </div>
  {#if sn && sn.unavailable !== null}
    <p id="{id}-sn-hint" class="text-xs text-muted-foreground" data-testid="sn-unavailable">{sn.unavailable}</p>
  {/if}
</div>
