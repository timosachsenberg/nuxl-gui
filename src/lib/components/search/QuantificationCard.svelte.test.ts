// @vitest-environment happy-dom
// The isobaric quantification of the search form: the method, the isotope correction once there is one, and the
// label modifications the fixed modifications lack.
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
})

function show() {
  shown = mount(QuantificationCard, { target: document.body })
  flushSync()
}

describe('QuantificationCard', () => {
  it('without labels: no isotope correction and no hint', () => {
    show()
    expect(document.getElementById('isobaric-type')?.textContent?.trim()).toBe('none')
    expect(document.getElementById('isotope-correction')).toBeNull()
    expect(document.querySelector('[data-testid="isobaric-label-hint"]')).toBeNull()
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
    expect(hint.textContent).toContain('TMT6plex (K), TMT6plex (N-term)')
    const before = form.value<string[]>('modifications:fixed')
    ;[...hint.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Add them')!.click()
    flushSync()
    expect(form.value<string[]>('modifications:fixed')).toEqual([...before, 'TMT6plex (K)', 'TMT6plex (N-term)'])
    expect(document.querySelector('[data-testid="isobaric-label-hint"]')).toBeNull()
  })
})
