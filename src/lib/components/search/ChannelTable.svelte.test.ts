// @vitest-environment happy-dom
// The channel table's choice of the roll-up's quantity (the Samples tab): the reporter ions' S/N instead of their
// intensities, offered when the search has S/N, else disabled with the reason; and the roll-up's minimum reporter ions
// and mean S/N.
import { flushSync, mount, unmount } from 'svelte'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ChannelDesign } from '$lib/design/channels'
import ChannelTable from './ChannelTable.svelte'

let shown: Record<string, unknown> | null = null
afterEach(() => {
  if (shown) unmount(shown)
  shown = null
  document.body.innerHTML = ''
})

function show(design: ChannelDesign, sn?: { unavailable: string | null; missing?: string | null }) {
  const onOption = vi.fn()
  shown = mount(ChannelTable, { target: document.body, props: { channels: ['126', '127'], design, id: 't', onField: vi.fn(), onOption, sn } })
  flushSync()
  return onOption
}

const snSwitch = () => document.getElementById('t-sn') as HTMLButtonElement | null

describe('ChannelTable: the quantity', () => {
  it('not offered without `sn` (before the search)', () => {
    show({ channels: [] })
    expect(snSwitch()).toBeNull()
    expect(document.querySelector('[data-testid="sn-unavailable"]')).toBeNull()
  })

  it('a switch, off for the intensities; on asks for the S/N, off again for the intensities', () => {
    const onOption = show({ channels: [] }, { unavailable: null })
    expect(snSwitch()!.getAttribute('aria-checked')).toBe('false')
    snSwitch()!.click()
    expect(onOption).toHaveBeenLastCalledWith('quantity', 'sn')
    unmount(shown!)
    const again = show({ channels: [], quantity: 'sn' }, { unavailable: null })
    expect(snSwitch()!.getAttribute('aria-checked')).toBe('true')
    snSwitch()!.click()
    expect(again).toHaveBeenLastCalledWith('quantity', undefined)
  })

  it('disabled, off and saying why when the S/N cannot be used', () => {
    show({ channels: [], quantity: 'sn' }, { unavailable: 'The search has no reporter ion S/N.' })
    expect(snSwitch()!.disabled).toBe(true)
    expect(snSwitch()!.getAttribute('aria-checked')).toBe('false')
    expect(document.querySelector('[data-testid="sn-unavailable"]')!.textContent).toBe('The search has no reporter ion S/N.')
  })
})

describe('ChannelTable: the minimum reporter ions and mean S/N', () => {
  const input = (id: string) => document.getElementById(id) as HTMLInputElement
  const type = (el: HTMLInputElement, text: string) => {
    el.value = text
    el.dispatchEvent(new Event('input', { bubbles: true }))
    flushSync()
  }

  it('a valid number sets the option, empty the default; an invalid one is marked and not set', () => {
    const onOption = show({ channels: [] })
    const reporters = input('t-reporters')
    type(reporters, '2')
    expect(onOption).toHaveBeenLastCalledWith('minReporters', 2)
    type(reporters, '3') // more than the two channels
    expect(reporters.getAttribute('aria-invalid')).toBe('true')
    expect(onOption).toHaveBeenLastCalledWith('minReporters', 2)
    type(reporters, '')
    expect(onOption).toHaveBeenLastCalledWith('minReporters', undefined)
    const sn = input('t-min-sn')
    type(sn, '10')
    expect(onOption).toHaveBeenLastCalledWith('minMeanSN', 10)
    type(sn, 'x')
    expect(sn.getAttribute('aria-invalid')).toBe('true')
  })

  it('shows the design’s values', () => {
    show({ channels: [], minReporters: 2, minMeanSN: 5 })
    expect([input('t-reporters').value, input('t-min-sn').value]).toEqual(['2', '5'])
  })

  it('the S/N switch is on offer with PSMs that lack an S/N, and says how many', () => {
    show({ channels: [] }, { unavailable: null, missing: '3 PSMs have a reporter signal but no S/N.' })
    expect(snSwitch()!.disabled).toBe(false)
    expect(document.querySelector('[data-testid="sn-missing"]')!.textContent).toBe('3 PSMs have a reporter signal but no S/N.')
  })
})
