// @vitest-environment happy-dom
// The channel table's choice of the roll-up's quantity (the Samples tab): the reporter ions' S/N instead of their
// intensities, offered only when the search's quantified PSMs all have one, else disabled with the reason.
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

function show(design: ChannelDesign, sn?: { unavailable: string | null }) {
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
