// Isobaric (TMT, iTRAQ) quantification of the search (OpenNuXL's `isobaric:type`): the names of the methods and the
// fixed modifications of their labels, which OpenNuXL does not set itself.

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
 * The fixed modifications of the label of `type` ('TMT6plex (K)', 'TMT6plex (N-term)'); [] for none and for the
 * methods whose reagents differ in mass (TMTpro 32- and 35-plex with their deuterated tags), which the user sets.
 */
export function labelModifications(type: string): string[] {
  const label = LABEL_MODIFICATION[type]
  return label ? [`${label} (K)`, `${label} (N-term)`] : []
}

/** The fixed modifications of the label of `type` that `fixed` lacks. */
export function missingLabelModifications(type: string, fixed: readonly string[]): string[] {
  return labelModifications(type).filter((m) => !fixed.includes(m))
}
