// outputs.json's cutoffs (summary.ts `parseOutputs`): the shim writes the request's, the cross-links' peptide-level one
// only since it exists.
import { describe, expect, it } from 'vitest'
import { parseOutputs } from './summary'

const outputs = (fdr: unknown) => JSON.stringify({ input: 0, xls: 'nuxl/a_1.0000_XLs.idXML', percolator: false, notes: [], seconds: 1, fdr })

describe('the cutoffs of outputs.json', () => {
  it("reads the cross-links' peptide-level cutoff, and none (1) where an older shim wrote none", () => {
    expect(parseOutputs(outputs({ peptide: 0.01, xl: 0.05, xlPeptide: 0.02 })).fdr).toEqual({ peptide: 0.01, xl: 0.05, xlPeptide: 0.02 })
    expect(parseOutputs(outputs({ peptide: 0.01, xl: 0.05 })).fdr).toEqual({ peptide: 0.01, xl: 0.05, xlPeptide: 1 })
  })

  it('refuses a cutoff that is no fraction in (0, 1]', () => {
    expect(() => parseOutputs(outputs({ peptide: 0.01, xl: 0.05, xlPeptide: 0 }))).toThrow(/fdr.xlPeptide/)
    expect(() => parseOutputs(outputs({ peptide: 0.01, xl: 0.05, xlPeptide: 'x' }))).toThrow(/fdr.xlPeptide/)
  })
})
