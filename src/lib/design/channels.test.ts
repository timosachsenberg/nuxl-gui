import { describe, expect, it } from 'vitest'
import { ISOBARIC_CHANNELS, ISOBARIC_LABELS, isobaricChannels } from '../settings/isobaric'
import {
  DEFAULT_MIN_PURITY,
  hasChannelDesign,
  minMeanSNOf,
  minPurityOf,
  minReportersOf,
  normalizesChannels,
  parseMinMeanSN,
  parseMinPurity,
  parseMinReporters,
  quantityOf,
  readChannels,
  resolveChannels,
  sanitizeChannelDesign,
  withChannelField,
  writeChannels,
} from './channels'

describe('channel names', () => {
  it('has the channels of every method, as many as its plex', () => {
    const plex: Record<string, number> = { tmt6plex: 6, tmt10plex: 10, tmt11plex: 11, tmt16plex: 16, tmt18plex: 18, tmt32plex: 32, tmt35plex: 35, itraq4plex: 4, itraq8plex: 8 }
    for (const type of Object.keys(ISOBARIC_LABELS)) {
      if (type === 'none') continue
      const channels = isobaricChannels(type)
      expect(channels, type).toHaveLength(plex[type])
      expect(new Set(channels).size, type).toBe(channels.length)
    }
    expect(isobaricChannels('none')).toEqual([])
    expect(ISOBARIC_CHANNELS.tmt11plex.slice(-3)).toEqual(['130C', '131N', '131C'])
    expect(ISOBARIC_CHANNELS.tmt18plex.slice(-2)).toEqual(['134C', '135N'])
    expect(ISOBARIC_CHANNELS.tmt35plex.slice(-3)).toEqual(['135N', '135ND', '135CD'])
  })
})

describe('the channel design', () => {
  it('fills in replicates per condition, skipping the entered ones', () => {
    const r = resolveChannels(['126', '127', '128', '129', '130', '131'], {
      channels: [
        { channel: '126', condition: 'ctrl' },
        { channel: '127', condition: 'ctrl', replicate: 1 },
        { channel: '128', condition: 'ctrl' },
        { channel: '129', condition: ' EGF ' },
        { channel: '131', condition: 'pool', reference: true },
      ],
    })
    expect(r.map((c) => c.label)).toEqual(['ctrl 2', 'ctrl 1', 'ctrl 3', 'EGF 1', '130', 'pool 1'])
    expect(r.map((c) => c.assumed.replicate)).toEqual([true, false, true, true, true, true])
    expect(r[4]).toMatchObject({ condition: null, replicate: 1, reference: false })
    expect(r[5].reference).toBe(true)
  })

  it('without a design every channel is its own sample', () => {
    expect(resolveChannels(['126', '127N'], undefined).map((c) => c.label)).toEqual(['126', '127N'])
    expect(minPurityOf(undefined)).toBe(DEFAULT_MIN_PURITY)
    expect(normalizesChannels(undefined)).toBe(true)
    expect(quantityOf(undefined)).toBe('intensity')
    expect(hasChannelDesign({ channels: [] })).toBe(false)
    expect(hasChannelDesign({ channels: [], quantity: 'sn' })).toBe(true)
  })

  it('sets and clears fields, dropping empty entries', () => {
    let d = withChannelField({ channels: [] }, '126', 'condition', 'ctrl')
    d = withChannelField(d, '126', 'replicate', 2)
    expect(d.channels).toEqual([{ channel: '126', condition: 'ctrl', replicate: 2 }])
    d = withChannelField(d, '126', 'condition', undefined)
    d = withChannelField(d, '126', 'replicate', undefined)
    expect(d.channels).toEqual([])
    expect(hasChannelDesign(withChannelField(d, '127', 'reference', true))).toBe(true)
  })

  it('keeps what is valid of a stored design', () => {
    expect(sanitizeChannelDesign(null)).toBeUndefined()
    expect(sanitizeChannelDesign({ channels: 'x' })).toBeUndefined()
    expect(
      sanitizeChannelDesign({
        channels: [{ channel: '126', condition: ' a ', replicate: 0, reference: 'yes' }, { channel: '126', condition: 'twice' }, { condition: 'no name' }, 3],
        minPurity: 2,
        normalize: false,
        quantity: 'sn',
      }),
    ).toEqual({ channels: [{ channel: '126', condition: 'a' }], normalize: false, quantity: 'sn' })
    // the quantity: 'sn', else the intensities (not stored)
    expect(sanitizeChannelDesign({ channels: [], quantity: 'intensity' })).toEqual({ channels: [] })
    expect(sanitizeChannelDesign({ channels: [], quantity: 'SN' })).toEqual({ channels: [] })
    expect(quantityOf({ channels: [], quantity: 'sn' })).toBe('sn')
  })

  it('reads the minimum purity field', () => {
    expect(parseMinPurity('')).toBeUndefined()
    expect(parseMinPurity('0.7')).toBe(0.7)
    expect(parseMinPurity(',5')).toBe(0.5)
    expect(parseMinPurity('75 %')).toBe(0.75)
    expect(parseMinPurity('0')).toBe(0)
    for (const bad of ['1.5', '-0.1', 'abc', '120%', '0.5.1']) expect(parseMinPurity(bad), bad).toBeNull()
  })

  it('reads the minimum reporter ions and mean S/N fields', () => {
    expect(parseMinReporters('', 6)).toBeUndefined()
    expect(parseMinReporters(' 4 ', 6)).toBe(4)
    for (const bad of ['0', '7', '2.5', '-1', 'x']) expect(parseMinReporters(bad, 6), bad).toBeNull()
    expect(parseMinMeanSN('')).toBeUndefined()
    expect(parseMinMeanSN('10')).toBe(10)
    expect(parseMinMeanSN(',5')).toBe(0.5)
    expect(parseMinMeanSN('0')).toBe(0)
    for (const bad of ['-1', 'abc', '1.2.3']) expect(parseMinMeanSN(bad), bad).toBeNull()
    // the defaults: any signal, no S/N minimum
    expect([minReportersOf(null), minMeanSNOf(null)]).toEqual([1, 0])
    expect([minReportersOf({ channels: [], minReporters: 3 }), minMeanSNOf({ channels: [], minMeanSN: 10 })]).toEqual([3, 10])
    expect(hasChannelDesign({ channels: [], minReporters: 3 })).toBe(true)
    expect(hasChannelDesign({ channels: [], minMeanSN: 0 })).toBe(true)
    // kept when valid
    expect(sanitizeChannelDesign({ channels: [], minReporters: 3, minMeanSN: 10 })).toEqual({ channels: [], minReporters: 3, minMeanSN: 10 })
    expect(sanitizeChannelDesign({ channels: [], minReporters: 0.5, minMeanSN: -1 })).toEqual({ channels: [] })
  })

  it('writes and reads channels.json', () => {
    const d = { channels: [{ channel: '126', condition: 'ctrl', replicate: 1, reference: true }], minPurity: 0.7, quantity: 'sn' as const }
    expect(readChannels(writeChannels(d))).toEqual(d)
    expect(() => readChannels('{')).toThrow(/not valid JSON/)
    expect(() => readChannels('{"schema": 99, "design": {"channels": []}}')).toThrow(/format/)
  })
})
