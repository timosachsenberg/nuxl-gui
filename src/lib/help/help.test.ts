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
    expect(rollup?.text).toContain('sum the S/N instead of the intensities')
  })

  it('says where the reporter S/N comes from and what its option does', () => {
    const quant = helpSections.flatMap((s) => s.items).find((i) => i.term === 'Quantification: isobaric labels')
    expect(quant?.text).toContain('signal-to-noise ratio (S/N)')
    expect(quant?.text).toContain('never 0')
    expect(quant?.text).toContain('isobaric:sn_subtract_baseline')
  })

  it('says how the MS1 intensities are rolled up', () => {
    const items = helpSections.flatMap((s) => s.items)
    expect(items.find((i) => i.term === 'Quantification: label-free')?.text).toContain('FeatureFinderIdentification')
    const rollup = items.find((i) => i.term === 'MS1 intensity: roll-up')
    expect(rollup?.text).toContain('median log2 intensity')
    expect(rollup?.text).toContain('which a site with both counts once')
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
