// The result types of the web app, copied verbatim from its OpenMS module's declarations
// (prose-pages app/public/openms/openms.d.ts), so that its screens can be copied unchanged: the reader
// (read.ts) fills them from ProSE's outputs. `ProSESummary` comes along because the others refer to it.

export type ProSESummary = { status: 'EXECUTION_OK' | 'INPUT_FILE_EMPTY' | 'UNEXPECTED_RESULT' | 'ILLEGAL_PARAMETERS' | 'UNKNOWN_ERROR'; openSearch: boolean; haveDecoys: boolean; decoyString: string; decoyIsPrefix: boolean; proteinFDRApplied: boolean; percolator: { applied: boolean; skipped: string | null; /** a caveat of an applied rescoring (Percolator's sanity check replaced the learned model by the best single feature); null: none */ warning: string | null } | null; run: { inputFile: string; ms2Spectra: number; matchedSpectra: number; targetPSMs: number; decoyPSMs: number; fdrApplied: boolean; achievedPsmFDR: number | null; uniquePeptides: number; uniqueProteins: number; chargeHistogram: Record<string, number>; missedCleavageHistogram: Record<string, number>; hyperscore?: { min: number; median: number; max: number }; precursorError: { median: number; mad: number; recommended: number } | null; fragmentError: { median: number; mad: number; recommended: number } | null; secondsSearch: number; secondsCalibration: number; secondsFDR: number }; search: { databaseFile: string; enzyme: string; openSearch: boolean; calibration: boolean; chunked: boolean; decoyMode: string; targetProteins: number; decoyProteins: number; indexedPeptides: number; indexedFragments: number; secondsIndexBuild: number; secondsTotal: number }; modificationAnalysis: { deltaMasses: { totalPSMs: number; modifiedPSMs: number; unmodifiedPSMs: number; /** the decoy PSMs the counts leave out (ProSE since OpenMS #10715, whose analysis counts the target PSMs only); absent: the counts include the decoy PSMs */ decoyPSMs?: number; meanDeltaMass: number; medianDeltaMass: number; entries: { deltaMass: number; count: number; uniquePeptides: number; chargeStates: number; percentage: number; modification: string; known: boolean }[] }; ptms: { totalModifiedPSMs: number; unknownModificationPSMs: number; uniqueModifications: number; entries: { name: string; theoreticalMass: number; observedMass: number; massDeviation: number; count: number; uniquePeptides: number; chargeStates: number; percentage: number; targetResidues: string; residueCounts: Record<string, number> }[] } } | null };

export type ProSEFileSummary = { path: string; status: 'EXECUTION_OK' | 'INPUT_FILE_EMPTY' | 'UNEXPECTED_RESULT' | 'ILLEGAL_PARAMETERS' | 'UNKNOWN_ERROR'; ms2Spectra: number; targetPSMs: number; decoyPSMs: number; percolator: { applied: boolean; skipped: string | null; warning: string | null } | null; peptdeepNce: number | null; /** the precursor mass error of the file's PSMs and the tolerance ProSE recommends for it, as in search(); null: not estimated */ precursorError: ProSESummary['run']['precursorError']; /** the fragment mass error and the tolerance ProSE recommends, as precursorError */ fragmentError: ProSESummary['run']['fragmentError']; secondsSearch: number; /** (the desktop app's) ProSE applied the PSM FDR to the file's PSMs; false: it was requested but skipped (no decoy PSM), so the PSMs have no q-value and are not FDR-controlled; null: none was requested. Missing (a summary of the web app): applied */ psmFdrApplied?: boolean | null };

export type ProSEMultiSummary = { files: ProSEFileSummary[]; /** the database, the fragment index (indexedPeptides, indexedFragments), the decoys (decoyMode) and the times, as search() reports them (summary.search). secondsTotal is the time of searchFiles() (with provideFile, the writing and removing of the files too); secondsIndexBuild that of building the index (with provideFile, of all the files together) */ search: ProSESummary['search']; proteinFdrApplied: boolean; psmFdr: number; proteinFdr: number; decoyString: string; openSearch: boolean; modificationAnalysis: ProSESummary['modificationAnalysis'] };

export type ResultTables = { /** the input files, in the order of the search */ files: string[]; /** one row per identified spectrum (its best hit), in the order of the pooled PSMs */ psms: { count: number; /** position of the PSM's file in files */ file: Uint16Array; /** native ID of the spectrum */ nativeId: string[]; /** NaN: unknown */ rt: Float64Array; /** precursor m/z; NaN: unknown */ mz: Float64Array; charge: Int8Array; /** row of peptides */ peptide: Uint32Array; /** Percolator's (SVM) score if the search rescored the PSMs, else ProSE's ln(hyperscore); higher is better. A hit of a rescored file that Percolator could not rescore (e.g. without protein reference) has -100, with q-value and PEP 1, as Percolator's output gives it */ score: Float64Array; /** Percolator's q-value if the file was rescored, else the q-value of target-decoy competition of the file's PSMs, as FDR:PSM computes it (with FDR:PSM 0, which filters nothing, too). NaN: none, because the search had no decoys (or the file no decoy PSM) */ qValue: Float64Array; /** posterior error probability (Percolator); NaN: not rescored */ pep: Float64Array; /** NaN: unknown */ precursorErrorPpm: Float64Array; /** precursor isotope error, observed minus theoretical (in 13C spacings); 0: unknown */ isotopeError: Int8Array; /** mass shift of an open search (Da), not localized: peptides.proforma never has it (write '[+delta]?' + proforma, delta being the signed psms.deltaMass, e.g. '[-57.0215]?'); NaN: none */ deltaMass: Float64Array; /** 1: decoy */ decoy: Uint8Array; /** Percolator's input features, as ProSE's rescoring gives them: 'ln(hyperscore)' (its 'score'), the standard features of the .pin format that Percolator trains on (CalcMass, mass, peplen, charge<N> for N over the precursor charges of the search, enzN, enzC, enzInt, dm, absdm; computed by PercolatorInfile, also for searches without rescoring), the search engine's features (the 'extra_features' of the runs) and PeptDeep's (ms2_cosine, ms2_spectral_angle, ms2_pearson, ms2_frac_pred_found, rt_abs_error); of these, those that some PSM has */ featureNames: string[]; /** row-major, count * featureNames.length: features[i * featureNames.length + j]; NaN: absent */ features: Float64Array; /** NuXL: the cross-link facts of each PSM row (docs/design.md §5) */ xl: CrossLinkColumns }; /** unique by openms */ peptides: { count: number; /** AASequence.toString(), e.g. 'AVM(Oxidation)DDFAAFVEK', '.(Acetyl)DAHKSEVAHR' */ openms: string[]; /** ProForma with Unimod names, fixed modifications included: 'AVM[Oxidation]DDFAAFVEK', '[Acetyl]-DAHKSEVAHR', 'PEPTIDER-[Amidated]'; other modifications as mass deltas, e.g. '[+15.9949]'. Never the unlocalized mass shift of an open search, which is a value of each PSM (psms.deltaMass) */ proforma: string[]; /** the residues */ sequence: string[]; /** 1: decoy */ decoy: Uint8Array; /** NuXL: the peptide's nucleic acid adduct (NuXL:NA, e.g. 'U-H3O4P1'); '' for a peptide without one. Peptide rows are unique by openms and adduct */ adduct: string[]; /** NuXL: 1 if the peptide is a cross-link (NuXL:isXL) */ isXL: Uint8Array; /** the modifications of peptide k: modOffsets[k] .. modOffsets[k + 1] of the mod* columns (count + 1 entries) */ modOffsets: Uint32Array; /** -1: N-terminus, sequence.length: C-terminus, else the 0-based residue */ modPosition: Int16Array; /** the (Unimod) name, e.g. 'Oxidation' */ modName: string[]; /** Unimod accession number, e.g. 35; -1: none */ modUnimod: Int32Array; /** monoisotopic mass delta (Da) */ modMass: Float64Array; /** the proteins of peptide k: proteinOffsets[k] .. proteinOffsets[k + 1] of protein, start and end (count + 1 entries); one per occurrence. proteinOffsets[k] === proteinOffsets[k + 1]: the peptide has no protein, because all its proteins failed the protein FDR (the references to them are removed, the peptide and its PSMs stay: 'below protein FDR') */ proteinOffsets: Uint32Array; /** row of proteins */ protein: Uint32Array; /** the peptide in proteins.sequence: 0-based start, exclusive end. Where the sequence has the peptide; if the sequence is unknown ('') or lacks the peptide, the position the search recorded, which may exceed sequence.length; 0 and 0 if none is recorded */ start: Uint32Array; end: Uint32Array }; /** the protein hits of the pooled run */ proteins: { count: number; accession: string[]; /** from the FASTA */ description: string[]; /** as searched: from the FASTA; a decoy that ProSE generated: as generated; '' if unknown */ sequence: string[]; /** the best score (psms.score) of its PSMs; NaN: none */ score: Float64Array; /** picked-protein FDR; NaN: no protein FDR */ qValue: Float64Array; /** 1: decoy */ decoy: Uint8Array; /** index of its indistinguishable-protein group; -1: none */ group: Int32Array } };

export type StoredSpectra = { /** per PSM row of ResultTables.psms: the index of its spectrum; -1: none (keepSpectra false, a q-value above FDR:PSM, no MS2 spectrum with its native ID in its file, or several of them and not exactly one at the PSM's RT, or a file that could not be read again). The PSMs of the same spectrum share it */ psmSpectrum: Int32Array; /** the peaks of spectrum s: offsets[s] .. offsets[s + 1] of mz and intensity (n + 1 entries) */ offsets: Uint32Array; /** the peaks of the MS2 spectra as read from the files (not preprocessed), sorted by m/z */ mz: Float32Array; intensity: Float32Array; /** m/z of the first precursor; NaN: none */ precursorMz: Float64Array; /** collision energy of the first precursor in eV (MS:1000045 "collision energy" of the file, else its MS:1000509 "activation energy"); NaN: unknown */ collisionEnergy: Float32Array };

export type PeakMatch = { /** index of the peak in the mz and intensity arrays as passed (not in sorted order); in ppm several matches can have the same peak */ peak: number; /** the ion as labelled in a spectrum: 'b3'; 'y5++' (one '+' per charge, none for charge 1); 'y7-H2O' with a neutral loss; '[M+2H]++' and '[M+H-NH3]' for precursor peaks */ ion: string; /** 'a' to 'z', or 'precursor' */ type: string; /** the ion number (3 for b3); 0 for a precursor */ ordinal: number; charge: number; /** formula of the neutral loss ('H2O', 'NH3', 'H3PO4'); '' if none */ loss: string; theoreticalMz: number; /** (observed - theoretical) / theoretical * 1e6, whatever the unit of the tolerance */ errorPpm: number };

export type PeakAnnotationResult = { /** the ions that have a peak within the tolerance, by ascending m/z: one match per ion. In ppm each ion takes the closest peak, so several ions can have the same peak (the same index in peak), and of peaks of equal m/z the first in the arrays. In Da the matching is one to one and in m/z order: a peak has at most one ion (of two ions of one m/z, one is left out, unless there are two peaks), and of peaks of equal m/z one is taken; which one is unspecified */ matches: PeakMatch[]; /** every ion of the peptide for the options (charges 1 to maxCharge), by ascending m/z, matched or not */ theoretical: { ion: string; type: string; ordinal: number; charge: number; mz: number }[] };

export type PredictedIon = { /** the ion as annotatePeaks names it: 'b3'; 'y5++' (one '+' per charge, none for charge 1) */ ion: string; type: 'b' | 'y'; /** the ion number, 1 to the length of the peptide - 1 (3 for b3) */ ordinal: number; /** 2 only if the precursor has charge 2 or more */ charge: 1 | 2; /** from the theoretical spectrum, with the modifications of the peptide as given; the ions of a peptide come by ascending m/z */ mz: number; /** relative to the most intense returned b/y ion, which is 1; ions of 0.01 or less are left out. (For a precursor of charge 1 the model's own maximum may be in a channel that is not returned.) */ intensity: number };

/**
 * PeptDeep's prediction of the fragment intensities of each PSM row of ResultTables.psms, as ProSE
 * wrote it (the PSM spectra sidecar, at the NCE of the row's file): the ions of PSM i are psmOffsets[i]
 * .. psmOffsets[i + 1] of ion, mz and intensity (count + 1 entries; an empty range: no prediction).
 * Each ion as PredictedIon has it: named as annotatePeaks names it ('b3', 'y5++'), by ascending m/z,
 * the intensity relative to the PSM's most intense b/y ion.
 */
export type PredictedSpectra = { psmOffsets: Uint32Array; ion: string[]; mz: Float32Array; intensity: Float32Array }

/** The aggregate modification analysis of a search (open searches; `null` otherwise). */
export type ModificationAnalysis = ProSEMultiSummary['modificationAnalysis']

/** The exit code of the search of one file (`'EXECUTION_OK'`, ...). */
export type ProSEFileStatus = ProSEFileSummary['status']

/**
 * NuXL: per PSM row of ResultTables.psms, what OpenNuXL says about the cross-link (its UserParams of the hit).
 */
export type CrossLinkColumns = {
  /** 1: a cross-link (NuXL:isXL 1); 0: a peptide without nucleic acid adduct (or one with a standalone adduct only) */
  isXL: Uint8Array
  /** the precursor adduct (NuXL:NA), e.g. 'U-H3O4P1', 'UU-H2O'; '' for none */
  adduct: string[]
  /** monoisotopic mass of the adduct (NuXL:NA_MASS_z0, Da); 0 for none */
  adductMass: Float64Array
  /** the cross-linked nucleotide (NuXL:NT), e.g. 'U'; '' for none */
  nucleotide: string[]
  /** the adduct's length in nucleotides (NuXL:NA_length); 0 for none */
  adductLength: Uint8Array
  /** 0-based residue of the cross-link in the peptide (NuXL:best_localization_position); -1: not localized */
  site: Int16Array
  /**
   * NuXL:best_localization_score; NaN: none. With the 'fragments' localization between 0 and 1; with the 'loss_aware' one (OpenNuXL's default) in units of the summed shifted-ion
   * votes: 1 when every shifted ion contains the site and none speaks against it, lower (also 0 or below) with
   * contradicting ions, above 1 with shifted immonium ions of its amino acid
   */
  siteScore: Float64Array
  /**
   * NuXL:best_localization, the peptide with the residues the cross-link may be on in lower case (e.g. 'YTPyLGR'); ''
   * none. With the 'loss_aware' localization a localized cross-link's tied residues (no fragment ion tells them apart;
   * `site` is the N-terminal-most)
   */
  siteSequence: string[]
  /** NuXL:localization_delta ('loss_aware'): the score distance from the site to the best residue not tied with it; NaN: none */
  siteDelta: Float64Array
  /**
   * NuXL:secondary_localization_position ('loss_aware'): 0-based residue of a second cross-linked form that the fragment
   * ions show and distinguish from the first; -1: none
   */
  secondarySite: Int16Array
  /** NuXL:secondary_localization_gain: how much the second form improves the explanation of the ions (units of siteDelta); NaN: none */
  secondaryGain: Float64Array
  /** the FDR group of the PSM: 'peptide', 'XL' or 'short_XL' (NuXL:fdr_group; cross-links without it: 'XL') */
  fdrGroup: string[]
  /**
   * OpenNuXL's peptide-level q-value of the hit (the 'peptide q-value' UserParam that NuXLFDR's FalseDiscoveryRate
   * gives each hit, by the best PSM of its unmodified sequence in its FDR group); NaN: none. NuXLFDR keeps a peptide
   * PSM (isXL 0) at a peptide FDR t only if this is below t as well (model.ts `passesPeptideQ`); a cross-link's is no
   * filter (report:xl_peptidelevel_FDR 1.0).
   */
  peptideQValue: Float64Array
  /** NuXL's annotated peaks of the hit (the fragment_annotation UserParam, as written: 'mz,intensity,charge,"label"|...'); '' none */
  annotation: string[]
  /** NuXL's own score of the hit (NuXL:score; `psms.score` is Percolator's when every run was rescored); NaN: none */
  nuxlScore: Float64Array
  /**
   * The precursor's collision cross section (Å²): the hit's 'IM' UserParam, which OpenNuXL writes for spectra with
   * ion mobility (timsTOF: 1/K0 converted to CCS); NaN: none. The spectral library converts it back to 1/K0.
   */
  ccs: Float64Array
  /**
   * Isobaric (TMT, iTRAQ) quantification (OpenNuXL's isobaric:type): the reporter channels of the search, in the order
   * of the labels ('126', '127N', '127C', ...); [] without quantification (reporters.ts)
   */
  reporterChannels: string[]
  /**
   * The reporter ion intensities (isobaric_intensity_<channel>), row-major, count * reporterChannels.length:
   * reporterIntensity[i * reporterChannels.length + c]. Isotope corrected unless the search turned that off, not
   * normalized. NaN: the spectrum was not quantified (no MS3 spectrum, a scan window that misses reporter ions)
   */
  reporterIntensity: Float64Array
  /**
   * The signal-to-noise ratios of the reporter ions (isobaric_sn_<channel>), as `reporterIntensity`: S/N of the
   * (isotope corrected) intensity to the noise the instrument sampled (Thermo Orbitrap), less its baseline unless
   * the search set isobaric:sn_subtract_baseline false. NaN: unknown (a spectrum without noise data, or not
   * quantified), never 0. Empty (length 0) when no PSM of the search has one (reporters.ts `hasReporterSN`)
   */
  reporterSN: Float64Array
  /** The precursor purity of the spectrum (isobaric_purity, 0 to 1); NaN: unknown or not quantified */
  reporterPurity: Float64Array
  /**
   * Label-free quantification (OpenNuXL's lfq:enabled): whether the search quantified the precursors in the MS1 spectra
   * (some PSM has 'lfq_intensity'; lfq.ts)
   */
  lfq: boolean
  /**
   * The MS1 intensity of the PSM's precursor (lfq_intensity): the area of the feature of its precursor ion in its run,
   * the same for the PSMs of one precursor ion mapped to it, not normalized. NaN: not mapped to a feature
   */
  lfqIntensity: Float64Array
  /**
   * The feature of the intensity (lfq_feature: its number in the run): PSMs of a run with the same one share one measured
   * intensity, also from different peptide rows (adducts of the same sum formula, e.g. U-H2O and C-NH3); a precursor ion
   * can have several (e.g. in two FAIMS CV groups). -1: none (not quantified, or an older OpenNuXL; then a peptide row
   * and charge stand for one)
   */
  lfqFeature: Int32Array
}
