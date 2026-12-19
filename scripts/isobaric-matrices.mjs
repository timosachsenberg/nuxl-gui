// The default isotope correction matrices of the isobaric methods, from the OpenMS sources:
//
//   node scripts/isobaric-matrices.mjs <OpenMS checkout of the pin>
//
// It reads the `correction_matrix` default of each `*QuantitationMethod.cpp` (src/openms/source/ANALYSIS/QUANTITATION)
// and the column format its description gives ('<-2Da>/<-1Da>/<+1Da>/<+2Da>'), and writes
// src/lib/settings/isobaric-matrices.json: per method (OpenNuXL's `isobaric:type`) the column names and the rows, one
// per channel in the order of the channels, each the list of its cells as OpenMS has them ('8.6', 'NA'). The
// Quantification card's matrix editor starts from these (settings/isobaric-matrix.ts). TMTpro 32-plex and 35-plex are
// left out: their matrix has a second, deuterated part, which `isobaric:correction_matrix` does not set.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const checkout = process.argv[2]
if (!checkout) {
  console.error('usage: node scripts/isobaric-matrices.mjs <OpenMS checkout of the pin>')
  process.exit(2)
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = join(checkout, 'src/openms/source/ANALYSIS/QUANTITATION')

const METHODS = {
  tmt6plex: 'TMTSixPlexQuantitationMethod.cpp',
  tmt10plex: 'TMTTenPlexQuantitationMethod.cpp',
  tmt11plex: 'TMTElevenPlexQuantitationMethod.cpp',
  tmt16plex: 'TMTSixteenPlexQuantitationMethod.cpp',
  tmt18plex: 'TMTEighteenPlexQuantitationMethod.cpp',
  itraq4plex: 'ItraqFourPlexQuantitationMethod.cpp',
  itraq8plex: 'ItraqEightPlexQuantitationMethod.cpp',
}

const out = {}
for (const [type, file] of Object.entries(METHODS)) {
  // without the line comments (they name the channels, also between the list and its description)
  const source = readFileSync(join(dir, file), 'utf8').replace(/\/\/[^\n]*/g, '')
  const m = /setValue\(\s*"correction_matrix"\s*,\s*std::vector<std::string>\s*\{([\s\S]*?)\}\s*,\s*"([\s\S]*?)"\s*\)\s*;/.exec(source)
  if (!m) throw new Error(`${file}: no correction_matrix default`)
  // the rows: the string literals of the list
  const rows = [...m[1].matchAll(/"([^"]*)"/g)].map((r) => r[1].split('/').map((c) => c.trim()))
  // the description: adjacent literals, one of which says "format: <a>/<b>/..."
  const description = m[2].replace(/"\s*"/g, '')
  const f = /format:\s*((?:<[^>]+>\/)*<[^>]+>)/.exec(description)
  if (!f) throw new Error(`${file}: no column format in the description`)
  const columns = f[1].split('/').map((c) => c.slice(1, -1).replace(/Da$/, ''))
  for (const [i, row] of rows.entries()) {
    if (row.length !== columns.length) throw new Error(`${file}: row ${i + 1} has ${row.length} cells, the format ${columns.length}`)
    for (const cell of row) if (!/^(NA|-1|\d+(\.\d+)?)$/i.test(cell)) throw new Error(`${file}: row ${i + 1}: '${cell}'`)
  }
  out[type] = { columns, rows }
}

writeFileSync(join(root, 'src/lib/settings/isobaric-matrices.json'), JSON.stringify(out, null, 1) + '\n')
console.log(Object.entries(out).map(([t, v]) => `${t}: ${v.rows.length} × ${v.columns.length}`).join('\n'))
