import { describe, expect, it } from 'vitest'
import { ISOBARIC_LABELS, labelModifications, missingLabelModifications } from './isobaric'
import { MODIFICATION_NAMES, NUXL_PARAMETERS } from './nuxl'

describe('isobaric quantification', () => {
  it('names every method OpenNuXL offers', () => {
    const types = NUXL_PARAMETERS.find((e) => e.name === 'isobaric:type')?.validStrings ?? []
    expect(types[0]).toBe('none')
    expect(Object.keys(ISOBARIC_LABELS).sort()).toEqual([...types].sort())
  })

  it('has label modifications that OpenMS knows', () => {
    for (const type of Object.keys(ISOBARIC_LABELS)) {
      for (const m of labelModifications(type)) expect(MODIFICATION_NAMES).toContain(m)
    }
    expect(labelModifications('tmt10plex')).toEqual(['TMT6plex (K)', 'TMT6plex (N-term)'])
    expect(labelModifications('tmt18plex')).toEqual(['TMTpro (K)', 'TMTpro (N-term)'])
    expect(labelModifications('none')).toEqual([])
    expect(labelModifications('tmt35plex')).toEqual([])
  })

  it('finds the label modifications a search lacks', () => {
    expect(missingLabelModifications('tmt6plex', ['Carbamidomethyl (C)', 'TMT6plex (K)'])).toEqual(['TMT6plex (N-term)'])
    expect(missingLabelModifications('itraq4plex', ['iTRAQ4plex (K)', 'iTRAQ4plex (N-term)'])).toEqual([])
    expect(missingLabelModifications('none', [])).toEqual([])
  })
})
