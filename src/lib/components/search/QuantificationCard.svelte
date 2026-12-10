<script lang="ts">
  // Quantification: isobaric labels (OpenNuXL's `isobaric:type`, TMT or iTRAQ) and the isotope correction
  // (`isobaric:isotope_correction`). OpenNuXL annotates each PSM with the reporter ion intensities of its spectrum
  // (of its MS3 spectrum for SPS-MS3 data), which the PSM table shows per channel. The label's fixed modifications are
  // the user's: the card says which are missing and adds them. The reporter m/z tolerance and the intensity threshold
  // are in the "All parameters" dialog (advanced).
  import { Button } from '$lib/components/ui/button'
  import * as Card from '$lib/components/ui/card'
  import { Label } from '$lib/components/ui/label'
  import { Switch } from '$lib/components/ui/switch'
  import { searchForm as form } from '$lib/search/form.svelte'
  import { missingLabelModifications } from '$lib/settings/isobaric'
  import { choiceLabel } from '$lib/settings/labels'
  import ChoiceSelect from './ChoiceSelect.svelte'

  const TYPE = 'isobaric:type'
  const CORRECTION = 'isobaric:isotope_correction'

  const type = $derived(String(form.value(TYPE)))
  const options = $derived((form.entry(TYPE)?.validStrings ?? [type]).map((v) => ({ value: v, label: choiceLabel(TYPE, v) })))
  const correction = $derived(String(form.value(CORRECTION)) === 'true')
  const fixed = $derived(form.value<string[]>('modifications:fixed') ?? [])
  const missing = $derived(missingLabelModifications(type, fixed))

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
        <ChoiceSelect id="isobaric-type" class="mt-1.5" value={type} {options} onChange={(v) => form.setParam(TYPE, v)} />
        <p id="isobaric-hint" class="mt-1 text-xs text-muted-foreground">
          {#if type === 'none'}
            For TMT or iTRAQ labelled samples: the reporter ion intensities of each PSM, in the PSM table.
          {:else}
            The reporter ion intensities of each PSM (from the MS3 spectra for SPS-MS3 data), one column per channel in the
            PSM table. They are not normalized.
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
              Corrects the intensities for the isotopic impurities of the labels (the method's default correction matrix).
            </p>
          </div>
        </div>
      {/if}
    </div>
    {#if missing.length > 0}
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t pt-2.5 pb-1 text-xs" data-testid="isobaric-label-hint">
        <span>The labels are not among the fixed modifications: {missing.join(', ')}.</span>
        <Button variant="outline" size="sm" class="h-7 px-2.5 text-xs" onclick={addLabels}>Add them</Button>
      </div>
    {/if}
  </Card.Content>
</Card.Root>
