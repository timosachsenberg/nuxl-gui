import { describe, expect, it } from 'vitest'
import { compareChannels, reporterChannelOf, reporterChannels, reporterId } from './reporters'

describe('reporter channels', () => {
  it('orders the channels as the labels: by mass, N before C', () => {
    const tmt10 = ['126', '127N', '127C', '128N', '128C', '129N', '129C', '130N', '130C', '131']
    expect([...tmt10].reverse().sort(compareChannels)).toEqual(tmt10)
    expect(['121', '113', '119', '114'].sort(compareChannels)).toEqual(['113', '114', '119', '121'])
    expect(['b', '126', 'a'].sort(compareChannels)).toEqual(['126', 'a', 'b'])
  })

  it('takes the channels from the UserParam names', () => {
    expect(reporterChannels(['NuXL:score', 'isobaric_intensity_127N', 'isobaric_purity', 'isobaric_intensity_126', 'isobaric_intensity_126', 'isobaric_intensity_'])).toEqual(['126', '127N'])
  })

  it('names the column of a channel', () => {
    expect(reporterId('127N')).toBe('reporter:127N')
    expect(reporterChannelOf('reporter:127N')).toBe('127N')
    expect(reporterChannelOf('sample:1')).toBeNull()
  })
})
