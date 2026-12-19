<script lang="ts">
  // Quantification: isobaric labels (OpenNuXL's `isobaric:type`, TMT or iTRAQ) and the isotope correction
  // (`isobaric:isotope_correction`) with its matrix (`isobaric:correction_matrix`, IsotopeMatrix: the method's default
  // or the lot's; emptied when the method changes) and, for TMT 6-plex, resolved reporter ions
  // (`isobaric:reporter_resolution` "resolved": the ±1 impurities lost to unmeasured C/N partners; back to "nominal"
  // when the method changes to another; needs a reporter m/z tolerance of at most 0.003 Th). OpenNuXL annotates each PSM with the reporter ion intensities of its spectrum
  // (of its MS3 spectrum for SPS-MS3 data), which the PSM table shows per channel. Choosing a method sets only that:
  // the label's modifications are the user's search settings. The card shows how each is in the search (fixed or
  // variable) and adds those in neither list as fixed, never a fixed copy of a variable one (a label on lysine is
  // variable where a cross-link can occupy the lysine). The reporter m/z tolerance, the intensity threshold and the S/N's
  // baseline subtraction (`isobaric:sn_subtract_baseline`) are in the "All parameters" dialog (advanced). With a method, the channel table says which sample each channel holds
  // (ChannelTable; kept with the search, changeable in the results' Samples tab), for the roll-up to peptides,
  // proteins and cross-linked sites. Label-free (`lfq:enabled`): OpenNuXL quantifies the precursor of each PSM in the
  // MS1 spectra (FeatureFinderIdentification), which the results roll up per sample; its settings are in "All
  // parameters" (advanced).
  import { Button } from '$lib/components/ui/button'
  import * as Card from '$lib/components/ui/card'
  import { Label } from '$lib/components/ui/label'
  import { Switch } from '$lib/components/ui/switch'
  import { searchForm as form } from '$lib/search/form.svelte'
  import { isobaricChannels, labelUses } from '$lib/settings/isobaric'
  import { CORRECTION_MATRIX, defaultMatrix } from '$lib/settings/isobaric-matrix'
  import { choiceLabel } from '$lib/settings/labels'
  import ChannelTable from './ChannelTable.svelte'
  import ChoiceSelect from './ChoiceSelect.svelte'
  import IsotopeMatrix from './IsotopeMatrix.svelte'

  const TYPE = 'isobaric:type'
  const CORRECTION = 'isobaric:isotope_correction'
  const RESOLVED = 'isobaric:reporter_resolution'
  const MASS_SHIFT = 'isobaric:reporter_mass_shift'
  /** The widest reporter m/z tolerance with resolved reporter ions (OpenNuXL refuses a wider one: C/N partners). */
  const RESOLVED_MAX_SHIFT = 0.003
  const LFQ = 'lfq:enabled'

  const type = $derived(String(form.value(TYPE)))
  const options = $derived((form.entry(TYPE)?.validStrings ?? [type]).map((v) => ({ value: v, label: choiceLabel(TYPE, v) })))
  const correction = $derived(String(form.value(CORRECTION)) === 'true')
  const fixed = $derived(form.value<string[]>('modifications:fixed') ?? [])
  const variable = $derived(form.value<string[]>('modifications:variable') ?? [])
  const uses = $derived(labelUses(type, fixed, variable))
  const present = $derived(uses.filter((u) => u.use !== 'missing'))
  const missing = $derived(uses.filter((u) => u.use === 'missing').map((u) => u.modification))
  const channels = $derived(isobaricChannels(type))
  const lfq = $derived(String(form.value(LFQ)) === 'true')
  const matrix = $derived(form.value<string[]>(CORRECTION_MATRIX) ?? [])
  /** Resolved reporter ions can be chosen: TMT 6-plex, and the pinned OpenNuXL has the option. */
  const resolvedOffered = $derived(type === 'tmt6plex' && form.entry(RESOLVED) !== undefined)
  const resolved = $derived(String(form.value(RESOLVED)) === 'resolved')
  const massShift = $derived(Number(form.value(MASS_SHIFT)))
  const shiftTooWide = $derived(resolved && massShift > RESOLVED_MAX_SHIFT + 1e-12)
  /** The matrix can be edited: the pinned OpenNuXL has the option, and the app has the method's default. */
  const matrixOffered = $derived(form.entry(CORRECTION_MATRIX) !== undefined && defaultMatrix(type) !== null)
  let editMatrix = $state(false)

  function setType(v: string) {
    form.setParam(TYPE, v)
    // a matrix is the reagents' of one method
    if (form.entry(CORRECTION_MATRIX) && matrix.length > 0) form.setParam(CORRECTION_MATRIX, [])
    // OpenNuXL takes resolved reporter ions for TMT 6-plex only
    if (v !== 'tmt6plex' && form.entry(RESOLVED) && resolved) form.setParam(RESOLVED, 'nominal')
  }

  function addLabels() {
    form.setParam('modifications:fixed', [...fixed, ...missing])
  }
</script>

<Card.Root size="sm" class="gap-1 rounded-lg shadow-none">
  <Card.Header class="flex items-center">
    <Card.Title class="text-[14px] font-semibold">Quantification</Card.Title>
  </Card.Header>
  <Card.Content>
    <div class="grid grid-cols-1 gap-x-6 gap-y-3 py-2.5 md:grid-cols-2">
      <div class="min-w-0">
        <Label for="isobaric-type" class="text-[13px] font-semibold">Isobaric labels</Label>
        <ChoiceSelect id="isobaric-type" class="mt-1.5" value={type} {options} onChange={setType} />
        <p id="isobaric-hint" class="mt-1 text-xs text-muted-foreground">
          {#if type === 'none'}
            For TMT or iTRAQ labelled samples: the reporter ion intensities of each PSM, in the PSM table.
          {:else}
            The reporter ion intensities of each PSM (from the MS3 spectra for SPS-MS3 data; with the instrument's noise data,
            e.g. Thermo Orbitrap .raw, also their S/N), one column per channel in the PSM table, rolled up to peptides,
            proteins and cross-linked sites by the channels below.
          {/if}
        </p>
      </div>
      {#if type !== 'none'}
        <div class="flex items-start gap-3 md:pt-6">
          <Switch
            id="isotope-correction"
            class="mt-0.5"
            checked={correction}
            onCheckedChange={(on) => form.setParam(CORRECTION, on ? 'true' : 'false')}
            aria-describedby="isotope-correction-hint" />
          <div class="min-w-0">
            <Label for="isotope-correction" class="text-[13px] font-semibold">Isotope correction</Label>
            <p id="isotope-correction-hint" class="mt-0.5 text-xs text-muted-foreground">
              Corrects the intensities for the isotopic impurities of the labels, with {matrix.length > 0
                ? 'your correction matrix'
                : "the method's default correction matrix"}.
            </p>
            {#if resolvedOffered && correction}
              <div class="mt-2 flex items-start gap-2">
                <Switch
                  id="resolved-reporters"
                  size="sm"
                  class="mt-0.5"
                  checked={resolved}
                  onCheckedChange={(on) => form.setParam(RESOLVED, on ? 'resolved' : 'nominal')}
                  aria-describedby="resolved-reporters-hint" />
                <div class="min-w-0">
                  <Label for="resolved-reporters" class="text-xs font-semibold">Resolved reporter ions</Label>
                  <p id="resolved-reporters-hint" class="text-xs text-muted-foreground">
                    For Orbitrap reporter scans from about 10k at m/z 200 (7,500 at m/z 400 is 10.6k at m/z 200; also SPS-MS3,
                    TurboTMT): the ±1 impurities (mostly one 13C) of a label land on C/N partners the 6-plex does not measure. They
                    still come off the label's own channel, but not off the next channels. Leave it off for ion trap reporter scans
                    or below about 8k.
                  </p>
                  {#if shiftTooWide}
                    <p id="resolved-reporters-shift" class="text-xs text-destructive">
                      The reporter m/z tolerance ({massShift} Th, "All parameters") reaches the C/N partners: at most
                      {RESOLVED_MAX_SHIFT} Th with resolved reporter ions, or OpenNuXL stops at the start.
                    </p>
                  {/if}
                </div>
              </div>
            {/if}
            {#if matrixOffered && correction}
              <Button
                variant="outline"
                size="sm"
                class="mt-1.5 h-7 px-2.5 text-xs"
                aria-expanded={editMatrix}
                data-testid="isotope-matrix-toggle"
                onclick={() => (editMatrix = !editMatrix)}>{editMatrix ? 'Hide the matrix' : 'Correction matrix (your lot)'}</Button>
            {/if}
          </div>
        </div>
      {/if}
      {#if type !== 'none' && matrixOffered && correction && editMatrix}
        <div class="md:col-span-2">
          <IsotopeMatrix {type} {channels} value={matrix} onChange={(rows) => form.setParam(CORRECTION_MATRIX, rows)} />
        </div>
      {/if}
      {#if form.entry(LFQ)}
        <div class="flex items-start gap-3 md:col-span-2">
          <Switch id="lfq-enabled" class="mt-0.5" checked={lfq} onCheckedChange={(on) => form.setParam(LFQ, on ? 'true' : 'false')} aria-describedby="lfq-hint" />
          <div class="min-w-0">
            <Label for="lfq-enabled" class="text-[13px] font-semibold">Label-free (MS1 intensity)</Label>
            <p id="lfq-hint" class="mt-0.5 text-xs text-muted-foreground">
              Quantifies the precursor of each PSM in the MS1 spectra (FeatureFinderIdentification): its intensity in the PSM table,
              summed per sample for peptides, proteins and cross-linked sites. Use it when the samples are measured in separate runs.
              Not for Bruker timsTOF data (.d).
            </p>
          </div>
        </div>
      {/if}
    </div>
    {#if channels.length > 0}
      <div class="flex flex-col gap-1.5 border-t pt-2.5 pb-2.5">
        <span class="text-[13px] font-semibold">Channels</span>
        <ChannelTable
          {channels}
          id="search-channels"
          design={form.channelDesign}
          onField={(channel, field, value) => form.setChannelField(channel, field, value)}
          onOption={(option, value) => form.setChannelOption(option, value)} />
      </div>
    {/if}
    {#if uses.length > 0}
      <div class="flex flex-col gap-1.5 border-t pt-2.5 pb-1 text-xs" data-testid="isobaric-labels">
        {#if present.length > 0}
          <span data-testid="isobaric-label-uses">
            Labels in the search: {present.map((u) => `${u.modification} ${u.use}`).join(', ')}.
          </span>
        {/if}
        {#if missing.length > 0}
          <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-testid="isobaric-label-hint">
            <span>Not in the search: {missing.join(', ')}. The PSMs need the labels as fixed or variable modifications.</span>
            <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" onclick={addLabels}>Add as fixed</Button>
          </div>
        {/if}
      </div>
    {/if}
  </Card.Content>
</Card.Root>
