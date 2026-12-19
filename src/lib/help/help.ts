// The in-app help (HelpDialog.svelte): what each view does and how to use it, the terms of the results, the keys.
// Plain data, so that the dialog renders it and the tests check that every view has its section.

import type { View } from '$lib/route'

/** One entry of a section: a term (bold, optional) and what it is. */
export type HelpItem = { term?: string; text: string }

export type HelpSection = {
  id: HelpSectionId
  title: string
  /** A paragraph before the entries. */
  intro?: string
  items: HelpItem[]
}

export type HelpSectionId = 'start' | 'search' | 'results' | 'protein' | 'psm' | 'history' | 'terms' | 'keys'

export const helpSections: HelpSection[] = [
  {
    id: 'start',
    title: 'Getting started',
    intro:
      'NuXL finds peptides cross-linked to RNA or DNA in MS/MS spectra with OpenNuXL of OpenMS. Everything runs on this computer: the spectra and the database are never uploaded.',
    items: [
      { term: '1. New search', text: 'Add the spectra, choose a FASTA database and the protocol of the experiment, then Start search. "Try the example" fills in a small test run.' },
      { term: '2. Results', text: 'When the search is done its results open: key figures, an overview, tables of proteins, peptides and PSMs, and each PSM\'s annotated spectrum.' },
      { term: '3. History', text: 'Every finished search is kept with its results, so that you can open it again later or save it as a project file.' },
      { text: 'Most labels, column headers and buttons explain themselves when you hover over them.' },
    ],
  },
  {
    id: 'search',
    title: 'New search',
    items: [
      { term: 'Spectra', text: 'mzML files, Thermo .raw files and Bruker timsTOF .d folders: drop them on the window or use Add files. OpenNuXL searches each file on its own, one after the other.' },
      { term: 'Design', text: 'With more than one file, the table under Spectra gives each file its condition, replicate and fraction. The Samples tab and the per-sample columns of the results follow it.' },
      { term: 'Protein database', text: 'A FASTA file (a FASTA dropped on the window becomes the database). OpenNuXL adds the decoys itself; Contaminants adds the cRAP proteins (common contaminants), which the result tables hide by default.' },
      { term: 'Protocol', text: 'The nucleic acid and the cross-linking chemistry (e.g. RNA-UV (U), DNA-UV, RNA-DEB): it sets which nucleotides and adducts OpenNuXL looks for. Longest adduct limits their length; 0 searches linear peptides only.' },
      { term: 'Scoring', text: '"Slow: all losses" scores the adducts with all their neutral losses; "Fast: total loss only" scores fewer and runs quicker.' },
      { term: 'Tolerances, enzyme, modifications', text: 'As in any database search: precursor and fragment mass tolerance, the protease and its missed cleavages, fixed and variable modifications, charges and peptide length.' },
      {
        term: 'Peptide FDR, cross-link FDR',
        text:
          'The cutoffs of the results: a PSM counts only if its q-value is at or below the FDR of its kind. At 1 %, about 1 in 100 of the PSMs kept is expected to be false. ' +
          'Peptide PSMs (without a cross-link) and cross-link PSMs are held to their own FDR, because cross-links score differently; a peptide PSM must also be within the peptide FDR at the peptide level (see Terms, Peptide-level q-value). ' +
          'The results can tighten both later; a looser cutoff needs a new search.',
      },
      {
        term: 'Cross-link peptide FDR (Advanced)',
        text:
          'Off by default. When set, a cross-link PSM also needs its peptide to be within this FDR: all PSMs of a peptide sequence count as one, with the score of the best of them, and compete with the decoy peptides. ' +
          'It removes peptides that only weak PSMs support, mostly peptides of a single PSM that pass the cross-link FDR by chance. Set it (e.g. 1 %) when you report cross-linked peptides rather than single PSMs.',
      },
      {
        term: 'FDR estimated: per file or over all files (Advanced)',
        text:
          'Per file (the default) is how OpenNuXL estimates it: each file is held to the FDRs on its own. For PSMs that adds up correctly, for peptides it does not: over several files, a false PSM of any file becomes a peptide of its own, so the peptides of all files together are more often false than the FDR says. ' +
          'Over all files estimates the q-values once from the PSMs and decoys of every file, so that a peptide is held to the FDR of the whole search. Choose it when you compare or report peptides across files (replicates, conditions); with one file both are the same. The Overview says which one a search used.',
      },
      {
        term: "Short cross-links' own FDR (Advanced)",
        text:
          'Cross-links of short peptides (at most 9 residues) with long adducts (2 nucleotides or more) carry little evidence of their peptide and are more often false at the same score. In an FDR group of their own they are held to the FDR apart from the other cross-links, so that they do not take a share of the false ones that the others would not. Auto (the default) forms the group when they have enough decoys.',
      },
      { term: 'Advanced, All parameters', text: 'Advanced shows a few more settings (threads, isotopes, …); All parameters lists every parameter of OpenNuXL, with a search box.' },
      { term: 'Presets', text: 'Save as preset keeps the current settings under a name; the Preset menu brings them back.' },
      { term: 'Rescoring', text: 'With 1,000 PSMs or more per file, Percolator rescores them; below that OpenNuXL keeps its own scores and the results say so.' },
      {
        term: 'Quantification: isobaric labels',
        text:
          'For TMT or iTRAQ labelled samples: OpenNuXL reads the reporter ion intensities of each PSM\'s spectrum (of its MS3 spectrum for SPS-MS3 data), corrected for the isotopic impurities of the labels unless Isotope correction is off. ' +
          'The correction uses the method\'s default matrix (the impurities of one reagent lot, as OpenMS has it); Correction matrix (your lot) takes the impurities of yours in percent, as on its data sheet: paste the sheet\'s rows into the first cell (the 100 % and the masses are left out). Give all impurities of the sheet. With Orbitrap reporter scans from about 10k at m/z 200 (7,500 at m/z 400 is 10.6k at m/z 200; also SPS-MS3, TurboTMT), 127N is apart enough from 127C: the ±1 (mostly 13C) impurities of TMT 6-plex fall on C/N partners the 6-plex does not measure, and correcting the next channels for them distorts the ratios. Switch on Resolved reporter ions, which takes them off the label\'s own channel only (setting them to 0 in the matrix instead would leave every channel 7–8 % low); it needs a reporter m/z tolerance of at most 0.003 Th. Leave it off for ion trap reporter scans or below about 8k. ' +
          'The PSM table shows one column per channel, also in its CSV export, as measured. Spectra with the noise the instrument sampled (Thermo Orbitrap: .raw files, or mzML converted with the noise arrays) also give each reporter ion\'s signal-to-noise ratio (S/N), in columns of their own (Reporter S/N); a spectrum without noise data has none, shown as –, never 0. By default the S/N is of the intensity less the baseline the instrument sampled; All parameters → isobaric:sn_subtract_baseline false divides the intensity itself by the noise. Under Channels you can give each channel its condition, replicate and whether it is a reference (e.g. a pool); you can also do that after the search, in the results\' Samples tab. The reporter ions are read whatever the modifications are, but the PSMs need the labels as fixed or variable modifications: the card shows how they are in the search and adds missing ones as fixed. Usually both are fixed (e.g. TMT6plex on K and the N-terminus); where a cross-link can occupy the lysine amine, the label on K is variable, and each labelled K counts against the variable modifications per peptide. ' +
          'Example, RNA-NM with TMT 6/10/11-plex: protocol RNA-NM; fixed TMT6plex (N-term) (and Carbamidomethyl (C) if the cysteines are alkylated); variable TMT6plex (K) and Oxidation (M); Variable modifications per peptide 3.',
      },
      {
        term: 'Quantification: label-free',
        text:
          'For samples measured in separate runs: Label-free has OpenNuXL quantify the precursor of each PSM in the MS1 spectra of its file (FeatureFinderIdentification): one feature per precursor ion (the peptide with its modifications and adduct, and its charge) around the retention times of its PSMs. Adducts of the same formula are one precursor. ' +
          'Each PSM of the feature gets its intensity, which the results sum per sample. The feature finding settings (m/z window, peak width, mapping tolerance, isotopes) are in All parameters. Not for Bruker timsTOF data (.d); identifications are not transferred between runs.',
      },
    ],
  },
  {
    id: 'results',
    title: 'Results',
    items: [
      { term: 'Key figures', text: 'Proteins, peptides and PSMs the search found at its cutoffs (its FDRs, which the Overview lists, with whether they were estimated per file or over all files), the samples and the median precursor mass error.' },
      { term: 'Overview', text: 'The search\'s settings, each file\'s outcome (PSMs, whether Percolator ran) and charts of the adducts and the cross-linked amino acids.' },
      { term: 'Proteins, Peptides, PSMs', text: 'Tables at three levels. Click a column header to sort; the search box and the filters above narrow the rows; Columns shows or hides columns; Export CSV or TSV saves the rows as shown.' },
      { term: 'Protein row', text: 'Opens the protein panel beside the table (see Protein panel).' },
      { term: 'Peptide or PSM row', text: 'Opens the PSM view with the annotated spectrum (see PSM view).' },
      { term: 'Samples', text: 'Per sample of the design: its PSMs, cross-link PSMs, peptides and proteins.' },
      { term: 'Fractions', text: 'When the design has fractions, the PSM table shows each PSM\'s Fraction and File, and its filters narrow it to one fraction or one file; the Proteins and Peptides tables count the fractions with a PSM (Fractions, e.g. 3 / 12; the tooltip lists them). A fraction counts if any sample\'s file of it has a PSM; a file without a fraction in the design has an empty Fraction and counts in none. The CSV and TSV exports have these columns, the fractions listed as 1;2;5.' },
      {
        term: 'Reporter ions: roll-up',
        text:
          'With isobaric labels, Peptides and Proteins get the reporter ions of their PSMs. Counted are the PSMs within the FDRs whose spectrum was quantified and whose precursor purity reaches the minimum (0.5 unless set in the channel table); the channel table can also ask for a minimum of reporter ions (channels with a signal) and a minimum mean S/N (over all channels; a PSM without an S/N then does not count). The PSM table\'s Quant. column says whether the roll-up uses a PSM, and if not why (no signal, low purity, few reporters, no S/N, low S/N), next to its Purity, Reporters and Mean S/N. ' +
          'Each channel is normalized first: its median log2 intensity over the quantified peptide (not cross-link) PSMs of non-contaminant proteins is brought to the mean of the medians of its plex\' channels (switch it off in the channel table). ' +
          'A peptide sums the normalized intensities of its PSMs per channel (a cross-link peptide with each adduct is a row of its own), a protein those of its peptides (cross-links not included, each peptide counted once), a cross-linked site in the protein panel those of the PSMs localized to it. ' +
          'The tables show each sum relative to the reference channels (their mean), or to the mean of all channels without a reference; the sums are in the tooltip and in the CSV export. With several plexes (e.g. several samples of the design, each with its own channels) every plex has its own columns. The PSM view shows the PSM\'s relative intensities as bars, coloured by condition. In the tables, each value has a vertical bar beside it, scaled to the largest of its row and coloured by condition, so that a row shows at a glance how it differs between the channels (Columns → Bars per row; without Numbers, only the bars, side by side in narrow columns, which shows a change between conditions best). Columns → Quantities switches the tables between the relative values, the summed normalized intensities and the raw ones (before the normalization); the tooltip has all three. ' +
          'When the search has the S/N of the reporter ions (see Quantification: isobaric labels), the channel table in the Samples tab can sum the S/N instead of the intensities (Sum the S/N, not the intensities): everything above is then of the S/N, and the PSMs whose spectrum has no S/N are not quantified (the table says how many). Without S/N in the search the switch is off and says why.',
      },
      {
        term: 'MS1 intensity: roll-up',
        text:
          'With label-free quantification, the PSM table has each PSM\'s MS1 intensity (its precursor\'s feature) and Peptides and Proteins one MS1 intensity column per sample. Counted are the target PSMs within the FDRs with an intensity; each precursor ion feature counts once: two adducts of one sum formula, e.g. U-H2O and C-NH3, share one feature, which a site with both counts once, and a precursor ion with two features in a file (e.g. in two FAIMS CV groups) counts both. ' +
          'A peptide sums its precursor ions (its charges), a sample its fractions; the technical replicates of a sample are averaged unless shown separately. ' +
          'Each sample is then normalized: its median log2 intensity over the peptides without cross-link of non-contaminant proteins is brought to the mean of the samples\' medians (the Samples tab lists the factors). ' +
          'A protein sums its peptides without cross-link (each once), a cross-linked site in the protein panel the precursor ions of the PSMs localized to it. “–” is no quantified precursor ion in that sample (a missing value, not zero). The CSV export has the columns as “<sample> MS1 intensity”. Each intensity has a vertical bar beside it, scaled to the largest of its row and coloured by condition, so that a row shows at a glance how it differs between the samples (Columns → Bars per row; without Numbers, only the bars, side by side). Columns → Quantities switches between the normalized and the raw intensities (before the normalization); the tooltip has both.',
      },
      { term: 'QC', text: 'Score distributions of peptide and cross-link PSMs, the precursor mass errors and the PSMs per file.' },
      { term: 'Curation', text: 'Mark PSMs as accepted or rejected in the PSM view, with an optional note. The PSM table shows the mark in its Curation column (the note in its Note column, under Columns) and filters by it (Curated, Accepted, Rejected, Not curated); Mark shown accepts, rejects or unmarks every PSM the table shows (e.g. all PSMs of a cross-link after Open in PSM table), with Undo. The Peptides table counts the accepted (✓) and rejected (✗) PSMs of each peptide and filters by them (e.g. With an accepted PSM), and the protein panel\'s cross-linked sites count them too. The marks and notes are saved with the search and go with its project file.' },
      { term: 'Export menu', text: 'The current table as CSV or TSV, the curated PSMs as TSV (every marked or noted PSM, whatever the filters, with its mark and note), the design (design.tsv), the open spectrum as SVG, the whole search as a project file (.nuxl), each file\'s idXML (every PSM before the FDR filter) and the search\'s folder. Spectral library (DIA-NN TSV) makes a library of the target peptides and localized cross-links with their b and y ions, at FDRs you choose, for DIA-NN, with DIA-NN\'s declarations of the adducts.' },
    ],
  },
  {
    id: 'protein',
    title: 'Protein panel',
    items: [
      { term: 'Coverage', text: 'The strip and the sequence map show which residues peptides with PSMs cover, the modified residues and, in violet, the cross-linked residues.' },
      { term: 'Cross-linked sites', text: 'Under the map: each cross-linked residue with its adducts and their PSMs, and how many of them you accepted (✓) and rejected (✗).' },
      { term: 'Reporter ions', text: 'With isobaric labels, under the cross-linked sites: the protein\'s and each site\'s intensities (or S/N) per channel, relative to the reference (see Reporter ions: roll-up).' },
      { term: 'MS1 intensity', text: 'With label-free quantification, under the cross-linked sites: the protein\'s and each site\'s MS1 intensity per sample (see MS1 intensity: roll-up). A site that changes unlike the protein changes its binding beyond the protein\'s amount.' },
      { term: 'On a 3D structure', text: 'ChimeraX script and PyMOL script save the sites as a script for these viewers. For a UniProt accession the script opens the AlphaFold DB model (the viewer downloads it from EBI, not this app); for any other protein, open a structure first, then run the script.' },
      { term: 'Peptides, PSMs', text: 'The protein\'s peptides (each opens to its PSMs) and its PSMs; Open in PSM table filters the PSMs tab by the protein.' },
    ],
  },
  {
    id: 'psm',
    title: 'PSM view',
    items: [
      { term: 'Header', text: 'The peptide with its fragment ladder, whether it is a cross-link, its adduct and cross-linked residue, and its q-value.' },
      { term: 'Spectrum', text: 'The observed peaks with OpenNuXL\'s annotation on top, mirrored against the theoretical b/y ions of the linear peptide below. The toggles choose the ion types, charges, shifted ions and the other annotations.' },
      { term: 'Reporter ions', text: 'With isobaric labels: the PSM\'s intensity (or S/N, as the roll-up) in each channel relative to the reference, as bars coloured by condition (the dashed line is 1; the tooltip has the intensity and the S/N), and whether it counts for the roll-up (quantified, purity).' },
      { term: 'Mass errors', text: 'The fragment mass error of each annotated ion; the strip can be collapsed.' },
      { term: 'Measure, Label', text: 'Measure: click two peaks for their m/z difference (and what it may be). Label: click a peak to give it a text of your own. Both are part of Export spectrum (SVG).' },
      { term: 'Prev, Next', text: 'Step through the PSMs of the table below, which stays in sight.' },
      { term: 'Accept, Reject', text: 'Curate the PSM: accepted or rejected (A, R; again takes the mark away). With the table filtered to Not curated, the view goes on to the next PSM, so that you can work through them.' },
      { term: 'Note', text: 'An optional note on the PSM, saved when you leave the field or press Enter, and exported with the curated PSMs.' },
      { term: 'Peaks', text: 'The peaks are read from your mzML file where it is. If it was moved (or for an imported project) the view shows only the peaks NuXL annotated, and says so.' },
    ],
  },
  {
    id: 'history',
    title: 'History and projects',
    items: [
      { term: 'History', text: 'Finished searches with their results, kept on this computer: Open, Rename or Delete them.' },
      { term: 'Projects', text: 'Export › Project saves a search as one .nuxl file; Open project in History opens it on another computer. Projects leave out the spectra, so there the PSM view shows the annotated peaks only.' },
    ],
  },
  {
    id: 'terms',
    title: 'Terms',
    items: [
      { term: 'PSM', text: 'Peptide–spectrum match: a spectrum with the peptide that explains it best.' },
      { term: 'Cross-link (XL)', text: 'A peptide that carries a piece of nucleic acid, covalently bound to one of its residues.' },
      { term: 'Adduct', text: 'The nucleic acid on a cross-linked peptide, written as its nucleotides and the losses of their formula: U-H₂O is one U that lost water.' },
      { term: 'Cross-linked residue (site)', text: 'The amino acid the adduct is on, as OpenNuXL localizes it. By default (NuXL:localization loss_aware) OpenNuXL weighs all fragment ions, also those without the adduct, and the localization score is 1 when every shifted ion contains the site and none speaks against it (lower, even below 0, when ions contradict it; above 1 with shifted immonium ions). Residues no fragment ion tells apart are tied: the PSM view lists them, and the site named is the N-terminal-most. If the ions show a second cross-linked form, the PSM view names its secondary site, a candidate rather than a confident site. A cross-link that is not localized names its candidate residues instead.' },
      { term: 'Shifted ions', text: 'Fragment ions that carry the adduct, or part of it, and are shifted by its mass.' },
      { term: 'Marker ions', text: 'Ions of the nucleic acid itself (e.g. its bases), a sign of a cross-link.' },
      { term: 'FDR, q-value', text: 'The false discovery rate is estimated with decoys (sequences that cannot be in the sample). A PSM\'s q-value is the lowest FDR at which it is accepted.' },
      {
        term: 'Peptide-level q-value',
        text:
          'The q-value of a peptide rather than of one PSM: each peptide sequence is represented by its best PSM, which competes with the best PSMs of the decoy peptides. A peptide PSM counts only if its peptide is within the peptide FDR too; a cross-link PSM only when Cross-link peptide FDR is set. The PSM view shows it.',
      },
      { term: 'PEP', text: 'Posterior error probability: the chance that this one PSM is wrong (Percolator).' },
      { term: 'Percolator', text: 'Rescores the PSMs with machine learning when a file has enough of them (1,000 PSMs).' },
      { term: 'Contaminants', text: 'Common contaminant proteins (cRAP) added to the database; marked, and hidden in the tables by default.' },
      { term: 'Found in', text: 'In how many of the samples a protein or peptide was found. The fractions of one sample count as one sample: Fractions counts them apart.' },
      { term: 'ProForma', text: 'The standard notation of a peptide with its modifications, used in the CSV files and when copying.' },
    ],
  },
  {
    id: 'keys',
    title: 'Keys',
    items: [
      { term: 'F1', text: 'This help.' },
      { term: 'Ctrl+Enter (⌘+Enter)', text: 'New search: Start search.' },
      { term: '↑ ↓, Page Up/Down, Home, End', text: 'In a table: move through the rows. Enter or Space opens the row.' },
      { term: 'Escape', text: 'Closes the protein panel or the PSM view (in the PSM view, first the Measure or Label tool).' },
      { term: '← →', text: 'PSM view: the previous or next PSM.' },
      { term: 'M, L', text: 'PSM view: the Measure or Label tool. Delete removes the selected measurement or label.' },
      { term: 'A, R', text: 'PSM view: accept or reject the PSM (again: take the mark away).' },
    ],
  },
]

/**
 * The section that fits what is on screen: the view, and on Results whether a PSM is open (the PSM view) or the
 * protein panel beside the Proteins table.
 */
export function helpSectionFor(view: View, open: { psm?: boolean; panel?: boolean } = {}): HelpSectionId {
  if (view === 'search') return 'search'
  if (view === 'history') return 'history'
  return open.psm ? 'psm' : open.panel ? 'protein' : 'results'
}
