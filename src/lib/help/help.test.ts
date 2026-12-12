import { describe, expect, it } from 'vitest'
import { helpSectionFor, helpSections } from './help'

describe('the help', () => {
  it('has each section once, each with text', () => {
    const ids = helpSections.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of helpSections) expect(s.items.length, s.id).toBeGreaterThan(0)
  })

  it('gives the TMT settings for RNA-NM: the label on K variable', () => {
    const quant = helpSections.flatMap((s) => s.items).find((i) => i.term === 'Quantification: isobaric labels')
    expect(quant?.text).toContain('RNA-NM with TMT 6/10/11-plex')
    expect(quant?.text).toContain('fixed TMT6plex (N-term)')
    expect(quant?.text).toContain('variable TMT6plex (K)')
  })

  it('says how the reporter ions are rolled up', () => {
    const rollup = helpSections.flatMap((s) => s.items).find((i) => i.term === 'Reporter ions: roll-up')
    expect(rollup?.text).toContain('median log2 intensity')
    expect(rollup?.text).toContain('relative to the reference channels')
  })

  it('opens at the section of what is on screen', () => {
    expect(helpSectionFor('search')).toBe('search')
    expect(helpSectionFor('history')).toBe('history')
    expect(helpSectionFor('results')).toBe('results')
    expect(helpSectionFor('results', { panel: true })).toBe('protein')
    expect(helpSectionFor('results', { psm: true, panel: true })).toBe('psm')
    for (const view of ['search', 'results', 'history'] as const) expect(helpSections.map((s) => s.id)).toContain(helpSectionFor(view))
  })
})
