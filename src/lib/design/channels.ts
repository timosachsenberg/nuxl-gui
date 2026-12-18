// The channel design of an isobaric quantification (TMT, iTRAQ): per reporter channel what the user entered (Condition,
// Replicate, whether it is a reference channel such as a pool or bridge), and how the reporter ions are rolled up (the
// minimum precursor purity, detected reporter ions and mean S/N, the normalization, the quantity: intensities or S/N). One assignment holds for every plex of the search. Entered in
// the Quantification card of New search, kept with the search (`OpenResult.channels`, `search.json`), and changed
// after the search in the Samples tab (the search folder's `channels.json`, CHANNELS_FILE). Pure functions, no UI.

import { positiveInt } from './model'

/** One channel as entered. Empty fields are `undefined`. */
export type ChannelInput = {
  channel: string
  condition?: string
  replicate?: number
  /** A reference channel (pool, bridge): the relative values of a plex are to it. */
  reference?: boolean
}

/** What the user entered for the channels, and the roll-up's options. */
export type ChannelDesign = {
  /** By channel name; channels without an entry are not entered. */
  channels: ChannelInput[]
  /** PSMs whose precursor purity is below are not quantified (0–1); missing: DEFAULT_MIN_PURITY. */
  minPurity?: number
  /**
   * PSMs with fewer reporter ions (channels with a signal above 0) are not quantified (an integer of at least 1);
   * missing: 1, any signal.
   */
  minReporters?: number
  /**
   * PSMs whose mean reporter ion S/N (over all channels of the method, 0 for a channel without a reporter ion) is
   * below are not quantified, nor are those without an S/N (spectra without the noise the instrument sampled);
   * missing: no minimum.
   */
  minMeanSN?: number
  /** Median normalization of the channels (missing: on). */
  normalize?: boolean
  /**
   * The quantity rolled up: 'sn' the reporter ions' signal-to-noise ratios (when the search has them; PSMs without an
   * S/N are then not quantified, results/quant.ts); missing: their intensities.
   */
  quantity?: 'sn'
}

/** The roll-up's options of a channel design (all but the channels). */
export type ChannelOption = 'minPurity' | 'minReporters' | 'minMeanSN' | 'normalize' | 'quantity'

/** The quantity of the reporter ions the roll-up sums: their intensities (the default) or their S/N. */
export type ReporterQuantity = 'intensity' | 'sn'

/** The default minimum precursor purity: at least half of the isolated ions are the precursor's. */
export const DEFAULT_MIN_PURITY = 0.5

/** The file of a search folder with the channel design as changed after the search. */
export const CHANNELS_FILE = 'channels.json'
/** The version of its format. */
export const CHANNELS_SCHEMA = 1

/** A channel with every field filled in. */
export type ResolvedChannel = {
  channel: string
  /** null: none entered (the channel is a sample of its own, named by the channel). */
  condition: string | null
  replicate: number
  reference: boolean
  /** "EGF 1", "Pool 1"; the channel's name without a condition. */
  label: string
  /** The replicate was not entered (numbered in channel order within the condition). */
  assumed: { replicate: boolean }
}

/**
 * The channels `channels` (in the order of the labels) with what `design` has for them. A replicate left empty is the
 * next number of its condition not entered for another of its channels, in channel order.
 */
export function resolveChannels(channels: readonly string[], design: ChannelDesign | null | undefined): ResolvedChannel[] {
  const byName = new Map((design?.channels ?? []).map((c) => [c.channel, c]))
  const inputs = channels.map((channel) => byName.get(channel))
  const condition = inputs.map((c) => c?.condition?.trim() || null)
  const given = inputs.map((c) => positiveInt(c?.replicate))
  // the numbers entered per condition, which the assumed ones skip
  const taken = new Map<string, Set<number>>()
  channels.forEach((_, i) => {
    const key = condition[i]
    if (key === null || given[i] === undefined) return
    let set = taken.get(key)
    if (!set) taken.set(key, (set = new Set()))
    set.add(given[i]!)
  })
  const next = new Map<string, number>()
  return channels.map((channel, i) => {
    const c = condition[i]
    let replicate = given[i]
    if (replicate === undefined) {
      if (c === null) replicate = 1
      else {
        const used = taken.get(c) ?? new Set<number>()
        let n = next.get(c) ?? 1
        while (used.has(n)) n++
        next.set(c, n + 1)
        replicate = n
      }
    }
    return {
      channel,
      condition: c,
      replicate,
      reference: inputs[i]?.reference === true,
      label: c === null ? channel : `${c} ${replicate}`,
      assumed: { replicate: given[i] === undefined },
    }
  })
}

/** The minimum purity of `design` (DEFAULT_MIN_PURITY when not set). */
export function minPurityOf(design: ChannelDesign | null | undefined): number {
  const p = design?.minPurity
  return typeof p === 'number' && p >= 0 && p <= 1 ? p : DEFAULT_MIN_PURITY
}

/**
 * The text of the minimum purity field: a number from 0 to 1 ("0.5", ",5" and "50%" too), `undefined` if empty (the
 * default), `null` if not valid.
 */
export function parseMinPurity(text: string): number | undefined | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return undefined
  const percent = t.endsWith('%')
  const body = percent ? t.slice(0, -1).trim() : t
  if (!/^(\d+\.?\d*|\.\d+)$/.test(body)) return null
  const v = Number(body) / (percent ? 100 : 1)
  return v >= 0 && v <= 1 ? v : null
}

/** The minimum number of reporter ions of `design` (1, any signal, when not set). */
export function minReportersOf(design: ChannelDesign | null | undefined): number {
  const n = design?.minReporters
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : 1
}

/** The minimum mean reporter ion S/N of `design` (0, none, when not set). */
export function minMeanSNOf(design: ChannelDesign | null | undefined): number {
  const v = design?.minMeanSN
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0
}

/**
 * The text of the minimum reporter ions field: an integer from 1 to `channels`, `undefined` if empty (the default),
 * `null` if not valid.
 */
export function parseMinReporters(text: string, channels: number): number | undefined | null {
  const t = text.trim()
  if (t === '') return undefined
  if (!/^\d+$/.test(t)) return null
  const n = Number(t)
  return n >= 1 && n <= channels ? n : null
}

/** The text of the minimum mean S/N field: a number of at least 0 (",5" too), `undefined` if empty, `null` if not valid. */
export function parseMinMeanSN(text: string): number | undefined | null {
  const t = text.trim().replace(',', '.')
  if (t === '') return undefined
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null
  return Number(t)
}

/** Whether `design` normalizes the channels (the default). */
export const normalizesChannels = (design: ChannelDesign | null | undefined) => design?.normalize !== false

/** The quantity `design` asks for (the intensities when not set). */
export const quantityOf = (design: ChannelDesign | null | undefined): ReporterQuantity => (design?.quantity === 'sn' ? 'sn' : 'intensity')

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * The channel design in `value` (a record's `channels`, the `design` of `channels.json`), keeping what is valid: entries
 * with a channel name, a condition text, a replicate of at least 1, a reference flag; the options when in range.
 * Anything else is left out. Not a design at all: undefined.
 */
export function sanitizeChannelDesign(value: unknown): ChannelDesign | undefined {
  if (!isObject(value) || !Array.isArray(value.channels)) return undefined
  const seen = new Set<string>()
  const channels: ChannelInput[] = []
  for (const c of value.channels) {
    if (!isObject(c) || typeof c.channel !== 'string' || c.channel === '' || seen.has(c.channel)) continue
    seen.add(c.channel)
    const entry: ChannelInput = { channel: c.channel }
    if (typeof c.condition === 'string' && c.condition.trim() !== '') entry.condition = c.condition.trim()
    const replicate = positiveInt(c.replicate)
    if (replicate !== undefined) entry.replicate = replicate
    if (c.reference === true) entry.reference = true
    channels.push(entry)
  }
  const design: ChannelDesign = { channels }
  if (typeof value.minPurity === 'number' && value.minPurity >= 0 && value.minPurity <= 1) design.minPurity = value.minPurity
  if (typeof value.minReporters === 'number' && Number.isInteger(value.minReporters) && value.minReporters >= 1) design.minReporters = value.minReporters
  if (typeof value.minMeanSN === 'number' && Number.isFinite(value.minMeanSN) && value.minMeanSN >= 0) design.minMeanSN = value.minMeanSN
  if (value.normalize === false) design.normalize = false
  if (value.quantity === 'sn') design.quantity = 'sn'
  return design
}

/** Whether `design` holds anything: an entered channel or an option. */
export function hasChannelDesign(design: ChannelDesign | null | undefined): boolean {
  if (!design) return false
  return (
    design.minPurity !== undefined ||
    design.minReporters !== undefined ||
    design.minMeanSN !== undefined ||
    design.normalize === false ||
    design.quantity === 'sn' ||
    design.channels.some((c) => c.condition !== undefined || c.replicate !== undefined || c.reference === true)
  )
}

/** `design` with channel `channel`'s field `field` set (`undefined`, false: not entered); entries left empty go. */
export function withChannelField<K extends 'condition' | 'replicate' | 'reference'>(
  design: ChannelDesign,
  channel: string,
  field: K,
  value: ChannelInput[K],
): ChannelDesign {
  const channels = design.channels.filter((c) => c.channel !== channel)
  const entry: ChannelInput = { ...(design.channels.find((c) => c.channel === channel) ?? { channel }) }
  if (value === undefined || value === false || value === '') delete entry[field]
  else entry[field] = value
  if (entry.condition !== undefined || entry.replicate !== undefined || entry.reference) channels.push(entry)
  return { ...design, channels }
}

/** `channels.json`: the design as changed after the search. */
export function writeChannels(design: ChannelDesign): string {
  return JSON.stringify({ schema: CHANNELS_SCHEMA, design }, null, 1) + '\n'
}

/** The design of `channels.json`; throws for a file that is no channel design of this app's format. */
export function readChannels(text: string): ChannelDesign {
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error(`${CHANNELS_FILE} is not valid JSON.`)
  }
  if (!isObject(value) || value.schema !== CHANNELS_SCHEMA) throw new Error(`${CHANNELS_FILE} is not a channel design of this app's format.`)
  const design = sanitizeChannelDesign(value.design)
  if (!design) throw new Error(`${CHANNELS_FILE} has no channels.`)
  return design
}
