// @vitest-environment happy-dom
// The isobaric quantification of the search form: the method, the isotope correction once there is one, how the
// label modifications are in the search, and those that are neither fixed nor variable.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('$lib/desktop', () => ({
  cpuCount: vi.fn(async () => 8),
  toolInfo: vi.fn(async () => ({ version: '3.7.0', path: '/x/OpenNuXL' })),
  inspectFiles: vi.fn(async () => []),
  exampleFiles: vi.fn(),
  errorText: (e: unknown) => String(e),
}))
vi.mock('$lib/route.svelte', () => ({ navigate: vi.fn(), router: { route: { view: 'search' } } }))

const { default: QuantificationCard } = await import('./QuantificationCard.svelte')
const { searchForm: form } = await import('$lib/search/form.svelte')

let shown: Record<string, unknown> | null = null
afterEach(() => {
  if (shown) unmount(shown)
  shown = null
  document.body.innerHTML = ''
  form.choosePreset('nuxl-defaults')
  form.setParam('isobaric:type', 'none')
  form.setParam('isobaric:isotope_correction', 'true')
  form.channelDesign = { channels: [] }
  form.setParam('lfq:enabled', 'false')
})

function show() {
  shown = mount(QuantificationCard, { target: document.body })
  flushSync()
}

describe('QuantificationCard', () => {
  it('label-free: a switch for lfq:enabled, off by default', () => {
    show()
    const toggle = document.getElementById('lfq-enabled') as HTMLButtonElement
    expect(toggle.getAttribute('aria-checked')).toBe('false')
    expect(document.getElementById('lfq-hint')?.textContent).toContain('FeatureFinderIdentification')
    toggle.click()
    flushSync()
    expect(form.value('lfq:enabled')).toBe('true')
    expect(toggle.getAttribute('aria-checked')).toBe('true')
  })

  it('without labels: no isotope correction and no hint', () => {
    show()
    expect(document.getElementById('isobaric-type')?.textContent?.trim()).toBe('none')
    expect(document.getElementById('isotope-correction')).toBeNull()
    expect(document.querySelector('[data-testid="isobaric-labels"]')).toBeNull()
  })

  it('with TMT: the isotope correction (on), and the missing labels added as fixed modifications', () => {
    form.setParam('isobaric:type', 'tmt10plex')
    show()
    expect(document.getElementById('isobaric-type')?.textContent?.trim()).toBe('TMT 10-plex')
    const correction = document.getElementById('isotope-correction')!
    expect(correction.getAttribute('aria-checked')).toBe('true')
    correction.click()
    flushSync()
    expect(form.value('isobaric:isotope_correction')).toBe('false')

    const hint = document.querySelector('[data-testid="isobaric-label-hint"]')!
    expect(hint.textContent).toContain('Not in the search: TMT6plex (K), TMT6plex (N-term).')
    expect(document.querySelector('[data-testid="isobaric-label-uses"]')).toBeNull()
    const before = form.value<string[]>('modifications:fixed')
    const variable = form.value<string[]>('modifications:variable')
    ;[...hint.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Add as fixed')!.click()
    flushSync()
    expect(form.value<string[]>('modifications:fixed')).toEqual([...before, 'TMT6plex (K)', 'TMT6plex (N-term)'])
    expect(form.value<string[]>('modifications:variable')).toEqual(variable)
    expect(document.querySelector('[data-testid="isobaric-label-hint"]')).toBeNull()
    expect(document.querySelector('[data-testid="isobaric-label-uses"]')?.textContent).toContain(
      'Labels in the search: TMT6plex (K) fixed, TMT6plex (N-term) fixed.',
    )
  })

  it('a label on lysine that is variable (a cross-link can occupy the lysine): shown as variable, no fixed copy offered', () => {
    form.setParam('modifications:fixed', ['TMT6plex (N-term)'])
    form.setParam('modifications:variable', ['Oxidation (M)', 'TMT6plex (K)'])
    show()
    form.setParam('isobaric:type', 'tmt6plex') // chosen on the card: sets the reporter extraction only
    flushSync()
    expect(document.querySelector('[data-testid="isobaric-label-uses"]')?.textContent).toContain(
      'Labels in the search: TMT6plex (K) variable, TMT6plex (N-term) fixed.',
    )
    expect(document.querySelector('[data-testid="isobaric-label-hint"]')).toBeNull()
    expect(form.value<string[]>('modifications:fixed')).toEqual(['TMT6plex (N-term)'])
    expect(form.value<string[]>('modifications:variable')).toEqual(['Oxidation (M)', 'TMT6plex (K)'])
  })

  it('a label missing on lysine only: offers that one as fixed, keeps the rest', () => {
    form.setParam('modifications:fixed', ['TMT6plex (N-term)'])
    form.setParam('isobaric:type', 'tmt6plex')
    show()
    expect(document.querySelector('[data-testid="isobaric-label-uses"]')?.textContent).toContain('TMT6plex (N-term) fixed')
    const hint = document.querySelector('[data-testid="isobaric-label-hint"]')!
    expect(hint.textContent).toContain('Not in the search: TMT6plex (K).')
    ;[...hint.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Add as fixed')!.click()
    flushSync()
    expect(form.value<string[]>('modifications:fixed')).toEqual(['TMT6plex (N-term)', 'TMT6plex (K)'])
  })

  it('the channel table: one row per channel; a condition, a pasted column and the options go into the form', () => {
    expect(form.searchChannelDesign()).toBeUndefined()
    form.setParam('isobaric:type', 'tmt6plex')
    show()
    const table = document.querySelector('[data-testid="channel-table"]')!
    const rows = table.querySelectorAll('tbody tr')
    expect([...rows].map((r) => r.querySelector('th')?.textContent)).toEqual(['126', '127', '128', '129', '130', '131'])
    const condition = (i: number) => table.querySelector<HTMLInputElement>(`input[data-column="condition"][data-row="${i}"]`)!
    condition(0).value = 'ctrl'
    condition(0).dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(form.channelDesign.channels).toEqual([{ channel: '126', condition: 'ctrl' }])
    // a column pasted from a spreadsheet fills the cells below
    const paste = new Event('paste', { bubbles: true, cancelable: true }) as ClipboardEvent
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => 'EGF\nEGF\npool\n' } })
    condition(1).dispatchEvent(paste)
    flushSync()
    expect(paste.defaultPrevented).toBe(true)
    expect([...rows].map((r) => r.querySelector('td:last-child')?.textContent?.trim())).toEqual(['ctrl 1', 'EGF 1', 'EGF 2', 'pool 1', '130', '131'])
    // the reference, the minimum purity
    rows[3].querySelector<HTMLButtonElement>('button[role="checkbox"]')!.click()
    const purity = document.getElementById('search-channels-purity') as HTMLInputElement
    purity.value = '0.7'
    purity.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(form.searchChannelDesign()).toEqual({
      channels: [
        { channel: '126', condition: 'ctrl' },
        { channel: '127', condition: 'EGF' },
        { channel: '128', condition: 'EGF' },
        { channel: '129', condition: 'pool', reference: true },
      ],
      minPurity: 0.7,
    })
    // the quantity (intensities or S/N) is chosen after the search, in the Samples tab: not here
    expect(document.getElementById('search-channels-sn')).toBeNull()
    // without a method the search keeps none
    form.setParam('isobaric:type', 'none')
    expect(form.searchChannelDesign()).toBeUndefined()
  })
})
