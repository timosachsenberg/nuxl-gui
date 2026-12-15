<script lang="ts">
  // The reporter ions of the open PSM (isobaric quantification, results/quant.ts): one horizontal bar per channel, its
  // normalized intensity relative to the plex's reference channels (else to the mean of its channels), with a rule at 1.
  // The bars are coloured by the channel's condition (the series colours in the order the conditions first appear;
  // grey without one), named at the left ("127N · EGF 1") and valued at their end; a legend names the conditions.
  // Hovering a row gives the raw and normalized intensities (and S/N, where the spectrum has one; the bars are of the
  // roll-up's quantity, intensity or S/N). Below: whether the PSM counts for the roll-up, and why not.
  import { hBarPath, fitText } from '$lib/format/chart'
  import { formatIntensity, formatQuantity, formatRelative, formatSN } from '$lib/results/display'
  import type { ResultModel } from '$lib/results/model'
  import { normalizedIntensity, psmRelative, quantOf, statusText } from '$lib/results/quant'
  import { px, textWidth } from '$lib/psm/plot'
  import ChartTooltip from '$lib/components/charts/ChartTooltip.svelte'

  let { model, row }: { model: ResultModel; row: number } = $props()

  const uid = $props.id()
  const font = "'Inter Variable', ui-sans-serif, system-ui, sans-serif"
  const ink = 'var(--plot-ink)'
  const rowHeight = 20
  const barHeight = 12

  const q = $derived(quantOf(model))
  const xl = $derived(model.tables.psms.xl)
  const relative = $derived(q ? psmRelative(model, q, row) : new Float64Array(0))
  const conditions = $derived(q ? [...new Set(q.channels.map((c) => c.condition).filter((c): c is string => c !== null))] : [])
  const colorOf = (condition: string | null) => {
    const i = condition === null ? -1 : conditions.indexOf(condition)
    return i >= 0 && i < 8 ? `var(--series-${i + 1})` : 'var(--plot-neutral)'
  }
  const items = $derived(
    q
      ? q.channels.map((c, k) => ({
          name: c.condition === null ? c.channel : `${c.channel} · ${c.label}`,
          channel: c,
          value: relative[k],
          intensity: xl.reporterIntensity[row * q.channels.length + k],
          sn: xl.reporterSN.length > 0 ? xl.reporterSN[row * q.channels.length + k] : NaN,
          normalized: normalizedIntensity(model, q, row, k),
        }))
      : [],
  )
  const status = $derived(q ? statusText(q, row) : null)
  const purity = $derived(xl.reporterPurity[row])
  const hasSignal = $derived(items.some((i) => i.value > 0))

  let width = $state(420)
  const labelWidth = $derived(Math.min(170, Math.ceil(Math.max(0, ...items.map((i) => textWidth(i.name, 12))))))
  const max = $derived(Math.max(1.5, ...items.map((i) => (i.value === i.value ? i.value : 0))))
  const x0 = $derived(labelWidth + 10)
  const span = $derived(Math.max(40, width - x0 - 44))
  const height = $derived(items.length * rowHeight + 22)
  const xOf = (v: number) => x0 + (v / max) * span

  let hover = $state<number | null>(null)
  function onpointermove(event: PointerEvent) {
    const box = (event.currentTarget as SVGSVGElement).getBoundingClientRect()
    const i = Math.floor((event.clientY - box.top - 4) / rowHeight)
    hover = i >= 0 && i < items.length ? i : null
  }
  const tip = (i: number) => {
    const it = items[i]
    return [
      `${formatRelative(it.value)} relative`,
      `${it.channel.channel}${it.channel.condition === null ? '' : ` · ${it.channel.label}`}${it.channel.reference ? ' (reference)' : ''}`,
      `intensity ${formatIntensity(it.intensity)}${q?.normalized && q.quantity === 'intensity' ? `, normalized ${formatIntensity(it.normalized)}` : ''}`,
      ...(it.sn === it.sn ? [`S/N ${formatSN(it.sn)}${q?.normalized && q.quantity === 'sn' ? `, normalized ${formatQuantity(it.normalized, 'sn')}` : ''}`] : []),
    ]
  }
</script>

{#if q}
  <div class="flex flex-col gap-2" data-testid="psm-reporters">
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h3 class="text-[13px] font-semibold">Reporter ions</h3>
      <span class="text-xs text-muted-foreground tabular-nums">
        {q.quantity === 'sn' ? 'S/N, ' : ''}{q.normalized ? (q.quantity === 'sn' ? 'normalized, ' : 'Normalized, ') : ''}relative to {q.channels.some((c) => c.reference) ? 'the reference channels' : 'their mean'}{#if purity === purity}{` · purity ${purity.toFixed(2)}`}{/if}
      </span>
    </div>
    {#if conditions.length > 1}
      <ul class="flex flex-wrap gap-x-3 gap-y-1 text-xs" aria-label="Conditions" data-testid="reporter-legend">
        {#each conditions as condition (condition)}
          <li class="flex items-center gap-1.5">
            <span class="inline-block size-2.5 rounded-[3px]" style:background={colorOf(condition)}></span>{condition}
          </li>
        {/each}
      </ul>
    {/if}
    {#if !hasSignal}
      <p class="text-xs text-muted-foreground">The spectrum has no reporter ion signal.</p>
    {:else}
      <div class="relative" bind:clientWidth={width}>
        <svg
          role="img"
          aria-labelledby="{uid}-title"
          {width}
          {height}
          viewBox="0 0 {width} {height}"
          font-family={font}
          class="block"
          {onpointermove}
          onpointerleave={() => (hover = null)}>
          <title id="{uid}-title">Reporter ion {q.quantity === 'sn' ? 'S/N' : 'intensities'} of the PSM, relative, per channel</title>
          {#if hover !== null}<rect x="0" y={4 + hover * rowHeight} {width} height={rowHeight} fill="var(--plot-band)" />{/if}
          <line x1={x0} x2={x0} y1="4" y2={height - 18} stroke="var(--plot-axis)" stroke-width="1" />
          <line x1={px(xOf(1))} x2={px(xOf(1))} y1="4" y2={height - 18} stroke="var(--plot-zero)" stroke-width="1" stroke-dasharray="3 3" />
          <text x={px(xOf(1))} y={height - 5} text-anchor="middle" font-size="11" fill="var(--plot-muted)">1</text>
          {#each items as it, i (it.channel.channel)}
            {@const top = 4 + i * rowHeight + (rowHeight - barHeight) / 2}
            {@const length = it.value === it.value ? Math.max(0, xOf(it.value) - x0) : 0}
            <text x={labelWidth} y={px(top + barHeight / 2 + 4)} text-anchor="end" font-size="12" fill={ink} data-testid="reporter-name"
              >{fitText(it.name, 170, 12)}</text>
            {#if length > 0}
              <path
                d={hBarPath(x0, top, Math.max(2, length), barHeight, 4)}
                fill={colorOf(it.channel.condition)}
                fill-opacity={it.channel.reference ? 0.45 : 1}
                data-testid="reporter-bar" />
            {/if}
            <text x={px(x0 + Math.max(2, length) + 5)} y={px(top + barHeight / 2 + 4)} font-size="11.5" fill={ink} class="tabular-nums"
              >{formatRelative(it.value)}</text>
          {/each}
        </svg>
        {#if hover !== null}<ChartTooltip x={x0 + 20} y={4 + hover * rowHeight + rowHeight / 2} lines={tip(hover)} {width} />{/if}
      </div>
    {/if}
    <p class="text-xs {status ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}" data-testid="reporter-status">
      {status ?? 'Counts for the roll-up of its peptide and proteins.'}
    </p>
  </div>
{/if}
