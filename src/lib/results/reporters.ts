// Isobaric (TMT, iTRAQ) quantification: OpenNuXL's `isobaric:type` annotates each PSM with the reporter ion intensities
// of its spectrum, one UserParam per channel ('isobaric_intensity_126', 'isobaric_intensity_127N', ...), and the
// precursor purity ('isobaric_purity'). The reader (read.ts) keeps them in `psms.xl.reporter*`; the PSM table shows
// one column per channel ('reporter:<channel>', columns.ts).

/** The UserParam prefix of the reporter ion intensity of a channel. */
export const REPORTER_PREFIX = 'isobaric_intensity_'

/** The UserParam of the precursor purity. */
export const REPORTER_PURITY = 'isobaric_purity'

/** The pseudo-id of the Columns menu that hides all reporter channel columns. */
export const reportersColumn = 'reporters'

/** The column id of a reporter channel. */
export function reporterId(channel: string): string {
  return `reporter:${channel}`
}

/** The channel of a column id "reporter:<channel>", or null. */
export function reporterChannelOf(id: string): string | null {
  return id.startsWith('reporter:') ? id.slice(9) : null
}

/**
 * Channels in the order of the labels: by their nominal mass, then N before C ('126', '127N', '127C', '128N', ...);
 * names of another form after these, alphabetically.
 */
export function compareChannels(a: string, b: string): number {
  const pa = /^(\d+)([NC]?)$/.exec(a)
  const pb = /^(\d+)([NC]?)$/.exec(b)
  if (pa && pb) {
    const d = Number(pa[1]) - Number(pb[1])
    if (d !== 0) return d
    const rank = (s: string) => ['', 'N', 'C'].indexOf(s)
    return rank(pa[2]) - rank(pb[2])
  }
  if (pa) return -1
  if (pb) return 1
  return a < b ? -1 : a > b ? 1 : 0
}

/** The channels of the UserParam names `names` (those with the reporter prefix), in the order of the labels. */
export function reporterChannels(names: Iterable<string>): string[] {
  const channels = new Set<string>()
  for (const n of names) if (n.startsWith(REPORTER_PREFIX) && n.length > REPORTER_PREFIX.length) channels.add(n.slice(REPORTER_PREFIX.length))
  return [...channels].sort(compareChannels)
}
