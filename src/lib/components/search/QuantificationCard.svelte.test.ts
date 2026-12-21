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
  form.setParam('isobaric:correction_matrix', [])
  form.setParam('isobaric:reporter_resolution', 'nominal')
  form.setParam('isobaric:reporter_mass_shift', 0.002)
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

  it('the correction matrix: the method’s default, the lot’s data sheet pasted, back to the default', () => {
    form.setParam('isobaric:type', 'tmt6plex')
    show()
    const toggle = () => document.querySelector('[data-testid="isotope-matrix-toggle"]') as HTMLButtonElement
    expect(document.querySelector('[data-testid="isotope-matrix"]')).toBeNull()
    toggle().click()
    flushSync()
    const cell = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLInputElement
    expect(cell('Channel 126, +1').value).toBe('8.6')
    expect(form.value('isobaric:correction_matrix')).toEqual([])
    // the data sheet's rows (lot XH351170), pasted into the first cell
    const sheet = ['126 0.0 0.0 100% 8.3 0.3', '127N 0.0 0.1 100% 7.8 0.1', '128C 0.0 1.3 100% 5.7 0.1', '129N 0.0 1.5 100% 5.7 0.1', '130C 0.0 3.1 100% 3.6 0.0', '131 0.1 2.9 100% 3.8 0.0']
    const paste = new Event('paste', { bubbles: true, cancelable: true }) as Event & { clipboardData: unknown }
    paste.clipboardData = { getData: () => sheet.join('\n') }
    cell('Channel 126, -2').dispatchEvent(paste)
    flushSync()
    expect(form.value('isobaric:correction_matrix')).toEqual(['0/0/8.3/0.3', '0/0.1/7.8/0.1', '0/1.3/5.7/0.1', '0/1.5/5.7/0.1', '0/3.1/3.6/0', '0.1/2.9/3.8/0'])
    expect(document.getElementById('isotope-correction-hint')?.textContent).toContain('your correction matrix')
    // a value typed on the way ('5.') stays as typed; an invalid one is marked, the last valid matrix stays
    const c = cell('Channel 128, +1')
    c.value = '5.'
    c.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(cell('Channel 128, +1').value).toBe('5.')
    c.value = 'x'
    c.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(document.querySelector('[data-testid="isotope-matrix-invalid"]')).not.toBeNull()
    expect((form.value('isobaric:correction_matrix') as string[])[2]).toBe('0/1.3/5/0.1')
    c.value = '5.7'
    c.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(document.querySelector('[data-testid="isotope-matrix-invalid"]')).toBeNull()
    // a channel whose impurities reach its main peak (100 %; OpenNuXL rejects it): marked, the last valid matrix stays
    const minus1 = cell('Channel 128, -1')
    minus1.value = '95'
    minus1.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(document.querySelector('[data-testid="isotope-matrix-invalid"]')?.textContent).toContain('100 % or more of the main peak')
    expect(cell('Channel 128, +1').getAttribute('aria-invalid')).toBe('true')
    expect((form.value('isobaric:correction_matrix') as string[])[2]).toBe('0/1.3/5.7/0.1')
    minus1.value = '1.3'
    minus1.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
    expect(document.querySelector('[data-testid="isotope-matrix-invalid"]')).toBeNull()
    // the ±1 impurities stay in the matrix for resolved reporter ions too: that is a switch of its own
    expect([...document.querySelectorAll('button')].some((b) => b.textContent?.startsWith('Resolved reporters'))).toBe(false)
    // back to the default
    ;[...document.querySelectorAll('button')].find((b) => b.textContent === 'Method default')!.click()
    flushSync()
    expect(form.value('isobaric:correction_matrix')).toEqual([])
    expect(cell('Channel 126, +1').value).toBe('8.6')
  })

  it('resolved reporter ions: a switch for TMT 6-plex with isotope correction', () => {
    form.setParam('isobaric:type', 'tmt6plex')
    show()
    const toggle = () => document.getElementById('resolved-reporters') as HTMLButtonElement | null
    expect(toggle()!.getAttribute('aria-checked')).toBe('false')
    expect(document.getElementById('resolved-reporters-hint')?.textContent).toContain('C/N partners')
    toggle()!.click()
    flushSync()
    expect(form.value('isobaric:reporter_resolution')).toBe('resolved')
    expect(document.getElementById('resolved-reporters-shift')).toBeNull()
    // a reporter m/z tolerance that reaches the C/N partners: OpenNuXL would stop
    form.setParam('isobaric:reporter_mass_shift', 0.01)
    flushSync()
    expect(document.getElementById('resolved-reporters-shift')?.textContent).toContain('at most')
    form.setParam('isobaric:reporter_mass_shift', 0.003)
    flushSync()
    expect(document.getElementById('resolved-reporters-shift')).toBeNull()
    // not without isotope correction
    form.setParam('isobaric:isotope_correction', 'false')
    flushSync()
    expect(toggle()).toBeNull()
    form.setParam('isobaric:isotope_correction', 'true')
    flushSync()
    expect(toggle()!.getAttribute('aria-checked')).toBe('true')
    // not for another method (OpenNuXL takes it for TMT 6-plex only)
    form.setParam('isobaric:type', 'tmt10plex')
    flushSync()
    expect(toggle()).toBeNull()
  })

  it('a method change in the form itself (All parameters) clears what belongs to the method before', () => {
    form.setParam('isobaric:type', 'tmt6plex')
    form.setParam('isobaric:correction_matrix', ['0/0/8.3/0.3', '0/0.1/7.8/0.1', '0/1.3/5.7/0.1', '0/1.5/5.7/0.1', '0/3.1/3.6/0', '0.1/2.9/3.8/0'])
    form.setParam('isobaric:reporter_resolution', 'resolved')
    form.setChannelOption('minReporters', 6)
    // the same method again changes nothing
    form.setParam('isobaric:type', 'tmt6plex')
    expect((form.value('isobaric:correction_matrix') as string[]).length).toBe(6)
    expect(form.value('isobaric:reporter_resolution')).toBe('resolved')
    // TMT 10-plex: the 6-plex matrix and resolved reporter ions go; 6 of 10 reporter ions can still be asked for
    form.setParam('isobaric:type', 'tmt10plex')
    expect(form.value('isobaric:correction_matrix')).toEqual([])
    expect(form.value('isobaric:reporter_resolution')).toBe('nominal')
    expect(form.channelDesign.minReporters).toBe(6)
    // 12 of 18, then iTRAQ 4-plex: more than its channels, back to the default (any signal)
    form.setParam('isobaric:type', 'tmt18plex')
    form.setChannelOption('minReporters', 12)
    form.setParam('isobaric:type', 'none')
    expect(form.channelDesign.minReporters).toBe(12)
    form.setParam('isobaric:type', 'itraq4plex')
    expect(form.channelDesign.minReporters).toBeUndefined()
  })

  it('no matrix to edit without isotope correction, nor for TMTpro 32-plex', () => {
    form.setParam('isobaric:type', 'tmt6plex')
    form.setParam('isobaric:isotope_correction', 'false')
    show()
    expect(document.querySelector('[data-testid="isotope-matrix-toggle"]')).toBeNull()
    unmount(shown!)
    form.setParam('isobaric:isotope_correction', 'true')
    form.setParam('isobaric:type', 'tmt32plex')
    show()
    expect(document.querySelector('[data-testid="isotope-matrix-toggle"]')).toBeNull()
  })
})
