<script lang="ts">
  // The isotope correction matrix of the Quantification card (OpenNuXL's `isobaric:correction_matrix`): per channel the
  // impurities of its reagent in percent at the method's offsets, as on the data sheet of the lot; starts from the
  // method's default (settings/isobaric-matrix.ts). A cell takes a number from 0 to 100; the method's impossible cells
  // ('NA', TMTpro) show "–". Pasting a block (the data sheet's rows, a spreadsheet) fills the cells to the right and
  // below. "Method default" empties the option; for TMT 6-plex, "Resolved reporters" keeps only the ±2 impurities
  // (the ±1 ones fall on N/C partners the 6-plex does not measure when 127N and 127C are resolved).
  import { Button } from '$lib/components/ui/button'
  import {
    defaultMatrix,
    isNA,
    matrixCells,
    matrixValue,
    parseCell,
    pasteCells,
    resolvedMatrix,
    type MatrixCells,
  } from '$lib/settings/isobaric-matrix'
  import { cn } from '$lib/utils'

  let {
    type,
    channels,
    value,
    onChange,
  }: {
    /** The method (`isobaric:type`). */
    type: string
    /** Its channel names, in the order of the rows. */
    channels: readonly string[]
    /** The option's value: [] for the default. */
    value: readonly string[]
    onChange: (rows: string[]) => void
  } = $props()

  const d = $derived(defaultMatrix(type))
  const read = $derived(matrixCells(type, value))
  const key = (rows: readonly string[]) => `${type}:${JSON.stringify(rows)}`
  /**
   * The cells as typed (also invalid ones, and '8.' on the way to '8.3'), for the value they gave (`key`): when the
   * value changes from outside (Method default, another method, a preset), the cells are the value's again.
   */
  let typed = $state<{ key: string; cells: MatrixCells } | null>(null)
  const cells = $derived<MatrixCells | null>(typed && typed.key === key(value) ? typed.cells : typeof read === 'string' ? null : read)
  const custom = $derived(value.length > 0)
  const invalid = $derived(cells !== null && cells.some((row) => row.some((c) => !isNA(c) && parseCell(c) === null)))

  /** Shows `next` and, when every cell is valid, makes it the option's value. */
  function set(next: MatrixCells) {
    const valid = next.every((row) => row.every((c) => isNA(c) || parseCell(c) !== null))
    const rows = valid ? matrixValue(type, next) : [...value]
    typed = { key: key(rows), cells: next }
    if (valid) onChange(rows)
  }

  function edit(r: number, c: number, text: string) {
    if (!cells) return
    set(cells.map((row, i) => (i === r ? row.map((v, j) => (j === c ? text : v)) : [...row])))
  }

  function paste(event: ClipboardEvent, r: number, c: number) {
    const text = event.clipboardData?.getData('text/plain') ?? ''
    if (!cells || !/[\t\n ]/.test(text.trim())) return // one value: the input takes it
    event.preventDefault()
    const next = pasteCells(cells, r, c, text)
    if (next !== cells) set(next)
  }

  const th = 'px-2 py-1.5 text-right font-medium'
</script>

{#if d}
  <div class="flex flex-col gap-2" data-testid="isotope-matrix">
    {#if cells}
      <div class="max-h-[50vh] overflow-auto rounded-md border">
        <table class="w-full border-collapse text-[13px] tabular-nums" aria-label="Isotope correction matrix (%)">
          <thead>
            <tr class="border-b text-xs text-muted-foreground">
              <th scope="col" class="px-2.5 py-1.5 text-left font-medium">Channel</th>
              {#each d.columns as column (column)}<th scope="col" class={th}>{column}</th>{/each}
            </tr>
          </thead>
          <tbody>
            {#each cells as row, r (r)}
              <tr class="border-b last:border-b-0">
                <th scope="row" class="px-2.5 py-0.5 text-left font-mono text-[12.5px] font-normal">{channels[r] ?? r + 1}</th>
                {#each row as cell, c (c)}
                  <td class="px-1 py-0.5 text-right">
                    {#if isNA(d.rows[r][c])}
                      <span class="px-2 text-muted-foreground" title="Not possible for this reagent">–</span>
                    {:else}
                      {@const invalid = !isNA(cell) && parseCell(cell) === null}
                      <input
                        type="text"
                        inputmode="decimal"
                        autocomplete="off"
                        aria-label="Channel {channels[r] ?? r + 1}, {d.columns[c]}"
                        aria-invalid={invalid}
                        title={invalid ? 'A percentage from 0 to 100' : undefined}
                        class={cn(
                          'h-7 w-16 rounded-[5px] border border-input bg-background px-2 text-right text-[13px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30',
                          invalid && 'border-destructive bg-destructive/5',
                        )}
                        value={cell}
                        oninput={(e) => edit(r, c, e.currentTarget.value)}
                        onpaste={(e) => paste(e, r, c)} />
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <p class="text-xs text-destructive" role="alert" data-testid="isotope-matrix-problem">{read}</p>
    {/if}
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <span class="text-muted-foreground" data-testid="isotope-matrix-state">
        {custom ? 'Your matrix (impurities in %).' : 'The method’s default matrix (impurities in %), as OpenMS has it.'}
        Paste the rows of your lot’s data sheet into the first cell.
      </span>
      <Button
        variant="outline"
        size="sm"
        class="h-7 px-2.5 text-xs"
        disabled={!custom && !invalid}
        onclick={() => {
          typed = null
          onChange([])
        }}>Method default</Button>
      {#if cells && type === 'tmt6plex'}
        <Button
          variant="outline"
          size="sm"
          class="h-7 px-2.5 text-xs"
          title="127N and 127C resolved (e.g. 2 mDa on an Orbitrap): the ±1 impurities (13C) of the TMT 6-plex reagents fall on N/C partners the 6-plex does not measure, so only the ±2 ones are corrected"
          onclick={() => cells && set(resolvedMatrix(type, cells)!)}>Resolved reporters (±1 to 0)</Button>
      {/if}
    </div>
    {#if invalid}
      <p class="text-xs text-destructive" role="alert" data-testid="isotope-matrix-invalid">
        A value is not a percentage from 0 to 100: the search uses {custom ? 'the last valid matrix' : 'the method’s default'}.
      </p>
    {/if}
  </div>
{/if}
