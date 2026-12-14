// Settings that persist across sessions (the webview's localStorage): display settings, and the new-version check.

export type ModMode = 'marked' | 'proforma'

/**
 * What the quantities of the Peptides and Proteins tables show: reporter ions relative to the reference (default; the
 * MS1 intensities are then normalized), the normalized intensities, or the raw ones (before the normalization).
 */
export type QuantValues = 'relative' | 'normalized' | 'raw'

const storageKey = 'nuxl.modMode'

function read(): ModMode {
  try {
    return localStorage.getItem(storageKey) === 'proforma' ? 'proforma' : 'marked'
  } catch {
    return 'marked' // no localStorage (tests, blocked storage)
  }
}

let modMode = $state<ModMode>(read())

const massErrorsKey = 'nuxl.massErrors'

function readMassErrors(): boolean {
  try {
    return localStorage.getItem(massErrorsKey) !== 'hidden'
  } catch {
    return true
  }
}

let massErrors = $state<boolean>(readMassErrors())

const quantBarsKey = 'nuxl.quantBars'

function readQuantBars(): boolean {
  try {
    return localStorage.getItem(quantBarsKey) !== 'hidden'
  } catch {
    return true
  }
}

let quantBars = $state<boolean>(readQuantBars())

const quantNumbersKey = 'nuxl.quantNumbers'

function readQuantNumbers(): boolean {
  try {
    return localStorage.getItem(quantNumbersKey) !== 'hidden'
  } catch {
    return true
  }
}

let quantNumbers = $state<boolean>(readQuantNumbers())

const quantValuesKey = 'nuxl.quantValues'

function readQuantValues(): QuantValues {
  try {
    const v = localStorage.getItem(quantValuesKey)
    return v === 'normalized' || v === 'raw' ? v : 'relative'
  } catch {
    return 'relative'
  }
}

let quantValues = $state<QuantValues>(readQuantValues())

export const displaySettings = {
  /** How peptides show their modifications: a marked residue (default) or ProForma text. */
  get modMode(): ModMode {
    return modMode
  },
  set modMode(value: ModMode) {
    modMode = value
    try {
      localStorage.setItem(storageKey, value)
    } catch {
      // the setting then lasts until the page closes
    }
  },
  /** The PSM view shows the fragment mass errors under the spectrum (default); false: the strip is collapsed. */
  get massErrors(): boolean {
    return massErrors
  },
  set massErrors(value: boolean) {
    massErrors = value
    try {
      localStorage.setItem(massErrorsKey, value ? 'shown' : 'hidden')
    } catch {
      // the setting then lasts until the page closes
    }
  },
  /**
   * The quantities of the Peptides and Proteins tables (reporter ions, MS1 intensities) have a bar beside their value,
   * scaled to the largest of the row (default); false: the numbers alone.
   */
  get quantBars(): boolean {
    return quantBars
  },
  set quantBars(value: boolean) {
    quantBars = value
    try {
      localStorage.setItem(quantBarsKey, value ? 'shown' : 'hidden')
    } catch {
      // the setting then lasts until the page closes
    }
  },
  /**
   * The quantities of the Peptides and Proteins tables show their numbers (default); false: with bars, only the bars,
   * in narrow columns side by side (the numbers stay in the tooltips). Without bars the numbers always show.
   */
  get quantNumbers(): boolean {
    return quantNumbers
  },
  set quantNumbers(value: boolean) {
    quantNumbers = value
    try {
      localStorage.setItem(quantNumbersKey, value ? 'shown' : 'hidden')
    } catch {
      // the setting then lasts until the page closes
    }
  },
  /** The quantities show only their bars: bars on and numbers off. */
  get quantBarsOnly(): boolean {
    return quantBars && !quantNumbers
  },
  /** What the quantities of the Peptides and Proteins tables show (QuantValues). */
  get quantValues(): QuantValues {
    return quantValues
  },
  set quantValues(value: QuantValues) {
    quantValues = value
    try {
      localStorage.setItem(quantValuesKey, value)
    } catch {
      // the setting then lasts until the page closes
    }
  },
}

const updateCheckKey = 'nuxl.updateCheck'

function readUpdateCheck(): boolean {
  try {
    return localStorage.getItem(updateCheckKey) !== 'off'
  } catch {
    return true
  }
}

let checkAtStart = $state<boolean>(readUpdateCheck())

/** The new-version check (src/lib/update): kept on this computer, as the display settings. */
export const updateSettings = {
  /** "Check for new versions at start": on by default; off, the app asks GitHub only when the user says so. */
  get checkAtStart(): boolean {
    return checkAtStart
  },
  set checkAtStart(value: boolean) {
    checkAtStart = value
    try {
      localStorage.setItem(updateCheckKey, value ? 'on' : 'off')
    } catch {
      // the setting then lasts until the page closes
    }
  },
}
