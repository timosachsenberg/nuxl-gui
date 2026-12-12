// Isobaric (TMT, iTRAQ) quantification of the search (OpenNuXL's `isobaric:type`): the names of the methods and the
// modifications of their labels, which OpenNuXL does not set itself. The reporter ion intensities do not depend on
// them; the identification does: the labels must be among the fixed or the variable modifications (variable where a
// cross-link can occupy the labelled amine, e.g. on lysine).

/** The methods as people name them (OpenNuXL's names: IsobaricQuantitationMethod::methodTypeName). */
export const ISOBARIC_LABELS: Readonly<Record<string, string>> = {
  none: 'none',
  tmt6plex: 'TMT 6-plex',
  tmt10plex: 'TMT 10-plex',
  tmt11plex: 'TMT 11-plex',
  tmt16plex: 'TMTpro 16-plex',
  tmt18plex: 'TMTpro 18-plex',
  tmt32plex: 'TMTpro 32-plex',
  tmt35plex: 'TMTpro 35-plex',
  itraq4plex: 'iTRAQ 4-plex',
  itraq8plex: 'iTRAQ 8-plex',
}

/** The label of each method on lysine and the peptide N-terminus (OpenMS' modification name, without the site). */
const LABEL_MODIFICATION: Readonly<Record<string, string>> = {
  tmt6plex: 'TMT6plex',
  tmt10plex: 'TMT6plex',
  tmt11plex: 'TMT6plex',
  tmt16plex: 'TMTpro',
  tmt18plex: 'TMTpro',
  itraq4plex: 'iTRAQ4plex',
  itraq8plex: 'iTRAQ8plex',
}

/**
 * The modifications of the label of `type` ('TMT6plex (K)', 'TMT6plex (N-term)'); [] for none and for the methods
 * whose reagents differ in mass (TMTpro 32- and 35-plex with their deuterated tags), which the user sets.
 */
export function labelModifications(type: string): string[] {
  const label = LABEL_MODIFICATION[type]
  return label ? [`${label} (K)`, `${label} (N-term)`] : []
}

/** How a label modification is in the search. */
export type LabelUse = { modification: string; use: 'fixed' | 'variable' | 'missing' }

/** How each modification of the label of `type` is in the search: fixed, variable (also if fixed too) or missing. */
export function labelUses(type: string, fixed: readonly string[], variable: readonly string[]): LabelUse[] {
  return labelModifications(type).map((modification) => ({
    modification,
    use: variable.includes(modification) ? 'variable' : fixed.includes(modification) ? 'fixed' : 'missing',
  }))
}

/** The modifications of the label of `type` that are neither fixed nor variable in the search. */
export function missingLabelModifications(type: string, fixed: readonly string[], variable: readonly string[]): string[] {
  return labelUses(type, fixed, variable)
    .filter((u) => u.use === 'missing')
    .map((u) => u.modification)
}

const TMT10 = ['126', '127N', '127C', '128N', '128C', '129N', '129C', '130N', '130C']
const TMT16 = [...TMT10, '131N', '131C', '132N', '132C', '133N', '133C', '134N']
const TMT32 = [
  '126',
  ...['127N', '127C', '127D'],
  ...[128, 129, 130, 131, 132, 133].flatMap((n) => [`${n}N`, `${n}C`, `${n}ND`, `${n}CD`]),
]

/**
 * The reporter channels of each method, in the order of the labels, as OpenMS names them (the channel names of the
 * `*QuantitationMethod` classes of the pinned OpenMS, which OpenNuXL writes as `isobaric_intensity_<channel>`).
 */
export const ISOBARIC_CHANNELS: Readonly<Record<string, readonly string[]>> = {
  tmt6plex: ['126', '127', '128', '129', '130', '131'],
  tmt10plex: [...TMT10, '131'],
  tmt11plex: [...TMT10, '131N', '131C'],
  tmt16plex: TMT16,
  tmt18plex: [...TMT16, '134C', '135N'],
  tmt32plex: [...TMT32, '134N', '134ND', '134CD', '135ND'],
  tmt35plex: [...TMT32, '134N', '134C', '134ND', '134CD', '135N', '135ND', '135CD'],
  itraq4plex: ['114', '115', '116', '117'],
  itraq8plex: ['113', '114', '115', '116', '117', '118', '119', '121'],
}

/** The reporter channels of `type` ([] for none or an unknown method). */
export function isobaricChannels(type: string): readonly string[] {
  return ISOBARIC_CHANNELS[type] ?? []
}
