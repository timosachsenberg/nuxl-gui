import { afterEach, describe, expect, it, vi } from 'vitest'
import { readChannels, writeChannels, type ChannelDesign } from '../design/channels'
import { input } from '../design/fixtures'
import { resolveDesign } from '../design/model'
import { endedRecordOf, parseRecord, resultFromRecord } from '../history/history'
import type { PsmSpectra } from './read'
import type { ProSEMultiSummary } from './types'
import type { OpenResult } from '../search/session.svelte'
import { toCsv } from './csv'
import { defaultFilters } from './filters'
import { quantOf } from './quant'
import { makeTables } from './synthetic'
import { columnSpecs, csvColumns, defaultHidden, visibleSpecs } from './table-columns'
import { CHANNEL_DELAY, ResultsView, type CurationStore } from './view.svelte'

const CHANNELS = ['126', '127', '128']

function result(channels?: ChannelDesign, sn = false): OpenResult {
  const tables = makeTables({
    files: ['plex.mzML'],
    reporterChannels: CHANNELS,
    proteins: [{ accession: 'P1', sequence: 'AAAAAKCCCCCK' }],
    peptides: [
      { sequence: 'AAAAAK', proteins: [0] },
      { sequence: 'CCCCCK', adduct: 'U-H2O', proteins: [0] },
    ],
    psms: [
      { peptide: 0, reporters: [100, 200, 300], purity: 0.9 },
      { peptide: 0, reporters: [100, 200, 300], purity: 0.4 },
      { peptide: 1, site: 0, reporters: [10, 10, 40], purity: 0.9 },
    ].map((p) => (sn ? { ...p, sn: p.reporters.map((v) => v / 4) } : p)),
  })
  return {
    id: 'r1',
    createdAt: '2026-12-12T00:00:00Z',
    design: resolveDesign([input('plex.mzML')]),
    ...(channels ? { channels } : {}),
    psmFdr: 0.01,
    proteinFdr: 1,
    settings: { parameters: { 'isobaric:type': 'tmt6plex' }, fixedMods: [], database: 'db.fasta', rescore: false, contaminants: true, peptideFdr: 0.01, xlFdr: 0.01 },
    outcome: {
      tables,
      spectra: { predictions: false, load: () => Promise.reject(new Error('no spectra')) } as PsmSpectra,
      warnings: [],
      proteinsSaved: true,
      seconds: 1,
      nuxl: { xlFdr: 0.01, peptideFdr: 0.01, percolator: [false], notes: [[]] },
      summary: { files: [{ path: 'plex.mzML', ms2Spectra: 3, percolator: null }], proteinFdrApplied: false, psmFdr: 0.01, proteinFdr: 1, decoyString: 'DECOY_', openSearch: false, modificationAnalysis: null } as unknown as ProSEMultiSummary,
    },
  }
}

function memoryStore(text: string | null = null): CurationStore & { saved: string[] } {
  const saved: string[] = []
  return {
    saved,
    load: () => Promise.resolve(text),
    save: (t: string) => {
      saved.push(t)
      return Promise.resolve()
    },
  }
}

afterEach(() => vi.useRealTimers())

describe('the channel design of a result', () => {
  it('starts with the search’s; a change applies a moment later, and is saved', async () => {
    vi.useFakeTimers()
    const store = memoryStore()
    const view = new ResultsView(result({ channels: [{ channel: '126', condition: 'ctrl' }] }), null, store)
    await view.channelsLoaded
    expect(quantOf(view.model)!.columns.map((c) => c.label)).toEqual(['ctrl 1', '127', '128'])
    view.setChannelField('127', 'condition', 'EGF')
    view.setChannelField('128', 'reference', true)
    // the editor has it at once, the roll-up not yet
    expect(view.channelEdit.channels.map((c) => c.channel)).toEqual(['126', '127', '128'])
    expect(quantOf(view.model)!.columns[1].label).toBe('127')
    vi.advanceTimersByTime(CHANNEL_DELAY)
    expect(quantOf(view.model)!.columns.map((c) => c.label)).toEqual(['ctrl 1', 'EGF 1', '128'])
    expect(quantOf(view.model)!.columns[2].reference).toBe(true)
    await Promise.resolve()
    expect(readChannels(store.saved.at(-1)!).channels).toHaveLength(3)
    // the options too, and back to the search's
    view.setChannelOption('minPurity', 0.3)
    view.flushChannels()
    expect(quantOf(view.model)!.quantified).toBe(3)
    view.resetChannels()
    view.flushChannels()
    expect(view.channelDesign).toEqual({ channels: [{ channel: '126', condition: 'ctrl' }] })
    expect(quantOf(view.model)!.quantified).toBe(2)
  })

  it('takes the folder’s channels.json over the search’s', async () => {
    const store = memoryStore(writeChannels({ channels: [{ channel: '128', condition: 'pool', reference: true }], normalize: false }))
    const view = new ResultsView(result({ channels: [{ channel: '126', condition: 'ctrl' }] }), null, store)
    await view.channelsLoaded
    const q = quantOf(view.model)!
    expect(q.columns.map((c) => c.label)).toEqual(['126', '127', 'pool 1'])
    expect(q.normalized).toBe(false)
    expect(store.saved).toEqual([])
  })

  it('a channels.json that cannot be read is said, and not overwritten', async () => {
    const store = memoryStore('{')
    const view = new ResultsView(result(), null, store)
    await view.channelsLoaded
    expect(view.channelsError).toMatch(/could not be read/)
    view.setChannelField('126', 'condition', 'x')
    view.flushChannels()
    await Promise.resolve()
    expect(store.saved).toEqual([])
  })
})

describe('the roll-up in the tables and the CSV', () => {
  it('the Peptides and Proteins tables have the relative values, the CSV the sums too', () => {
    const view = new ResultsView(result({ channels: [{ channel: '128', reference: true }], normalize: false }))
    const m = view.model
    const specs = columnSpecs(m, 'proteins')
    const shown = visibleSpecs(specs, defaultHidden(specs, m))
    expect(shown.map((s) => s.id)).toEqual(expect.arrayContaining(['quantPsms', 'reporter:126', 'reporter:127', 'reporter:128']))
    const all = { ...defaultFilters(), maxQ: 1, maxXlQ: 1 }
    const csv = toCsv(m, 'proteins', Uint32Array.of(0), ['accession', ...csvColumns(shown.filter((s) => s.id === 'quantPsms' || s.id.startsWith('reporter:')))], all)
    // the protein: its peptide without cross-link, one quantified PSM (the other is below the purity), to the reference 128
    expect(csv).toBe(
      '\ufeffAccession,Quantified PSMs,126,126 intensity,127,127 intensity,128,128 intensity\n' +
        'P1,1,0.3333333333333333,100,0.6666666666666666,200,1,300\n',
    )
    // the Peptides table: the cross-linked peptide is its own row
    const peptides = toCsv(m, 'peptides', Uint32Array.of(1), ['sequence', 'quantPsms', 'reporter:128', 'reporterSum:128'], all)
    expect(peptides).toBe('\ufeffSequence,Quantified PSMs,128,128 intensity\nCCCCCK,1,1,40\n')
    // "reporters" in the CSV of all columns: the relative values and the sums
    expect(toCsv(m, 'peptides', Uint32Array.of(0), ['reporters'], all).split('\n')[0]).toBe(
      '\ufeff126,126 intensity,127,127 intensity,128,128 intensity',
    )
    // with a condition, the channel follows it
    const named = new ResultsView(result({ channels: [{ channel: '127', condition: 'EGF' }] })).model
    expect(toCsv(named, 'peptides', Uint32Array.of(0), ['reporter:127'], all).split('\n')[0]).toBe('\ufeffEGF 1 (127)')
  })

  it('with the S/N as the quantity: the sums are of the S/N, and say so', () => {
    const all = { ...defaultFilters(), maxQ: 1, maxXlQ: 1 }
    const m = new ResultsView(result({ channels: [{ channel: '128', reference: true }], normalize: false, quantity: 'sn' }, true)).model
    expect(quantOf(m)!.quantity).toBe('sn')
    expect(toCsv(m, 'proteins', Uint32Array.of(0), ['accession', 'reporters'], all)).toBe(
      '\ufeffAccession,126,126 S/N,127,127 S/N,128,128 S/N\n' + 'P1,0.3333333333333333,25,0.6666666666666666,50,1,75\n',
    )
    const spec = columnSpecs(m, 'proteins').find((c) => c.id === 'reporter:126')!
    expect(spec.title).toContain('reporter ion S/N')
    // asked for, but the search has none: the intensities
    const without = new ResultsView(result({ channels: [], normalize: false, quantity: 'sn' })).model
    expect(quantOf(without)!.quantity).toBe('intensity')
    expect(toCsv(without, 'peptides', Uint32Array.of(0), ['reporterSum:126'], all).split('\n')[0]).toBe('\ufeff126 intensity')
  })
})

describe('the channel design in search.json', () => {
  it('is kept with the search and read back, cleaned', () => {
    const r = result({ channels: [{ channel: '126', condition: 'ctrl', replicate: 2 }], minPurity: 0.7 })
    const record = endedRecordOf({ ...r, seconds: 1 }, 'plex', '3.6', 3)
    expect(record.channels).toEqual({ channels: [{ channel: '126', condition: 'ctrl', replicate: 2 }], minPurity: 0.7 })
    const parsed = parseRecord(JSON.stringify({ ...record, channels: { channels: [{ channel: '126', replicate: -1 }], minPurity: 9 } }))
    expect(resultFromRecord(parsed, r.outcome).channels).toEqual({ channels: [{ channel: '126' }] })
    // a search without one has none
    const plain = endedRecordOf({ ...result(), seconds: 1 }, 'plex', '3.6', 3)
    expect('channels' in plain).toBe(false)
    expect('channels' in resultFromRecord(plain, r.outcome)).toBe(false)
  })
})
