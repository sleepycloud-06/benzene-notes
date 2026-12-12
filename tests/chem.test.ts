// Chemistry checks with RDKit in Node: formulas, implicit H, lone pairs,
// MOL round trips, and the stereochemistry of the sample SN2 figure.
// Run with: npx tsx tests/chem.test.ts
import { createRequire } from 'node:module'
import { autoLonePairs, formula, implicitH, molFromParsed, parseMolblock, toMolblock } from '../src/chem/model'
import { sampleNotebook } from '../src/sample'
import type { MolItem } from '../src/types'

const require = createRequire(import.meta.url)
const initRDKitModule = require('@rdkit/rdkit')

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`)
}

const RD = await initRDKitModule()

function fromSmiles(smi: string): MolItem {
  const m = RD.get_mol(smi)
  m.set_new_coords()
  const p = parseMolblock(m.get_molblock())!
  m.delete()
  return molFromParsed(p, 0, 0)
}
function canon(input: string, opts = '{}'): string {
  const m = RD.get_mol(input, opts)
  const s = m.get_smiles()
  m.delete()
  return s
}

const cases: [string, string, string][] = [
  ['tert-butyl bromide', 'CC(C)(C)Br', 'C₄H₉Br'],
  ['acetic acid', 'CC(=O)O', 'C₂H₄O₂'],
  ['aspirin', 'CC(=O)Oc1ccccc1C(=O)O', 'C₉H₈O₄'],
  ['benzene', 'c1ccccc1', 'C₆H₆'],
  ['hydroxide', '[OH-]', 'HO'],
  ['tert-butyl cation', 'C[C+](C)C', 'C₄H₉'],
  ['ammonium', '[NH4+]', 'H₄N'],
  ['DMSO', 'CS(C)=O', 'C₂H₆OS'],
  ['acetonitrile', 'CC#N', 'C₂H₃N'],
]
for (const [name, smi, f] of cases) {
  const mol = fromSmiles(smi)
  check(`${name}: formula ${f}`, formula(mol).text === f, formula(mol).text)
  const back = canon(toMolblock(mol))
  check(`${name}: MOL round trip keeps the structure`, back === canon(smi), `${back} vs ${canon(smi)}`)
}

// lone pairs and implicit H from valence rules
const oh = fromSmiles('[OH-]')
check('hydroxide: 1 H, 3 lone pairs', implicitH(oh, oh.atoms[0]) === 1 && autoLonePairs(oh, oh.atoms[0]) === 3)
const cat = fromSmiles('C[C+](C)C')
const cplus = cat.atoms.find((a) => a.charge === 1)!
check('tert-butyl cation: C+ has 0 H and 0 lone pairs', implicitH(cat, cplus) === 0 && autoLonePairs(cat, cplus) === 0)
const ketone = fromSmiles('CC(C)=O')
const o = ketone.atoms.find((a) => a.el === 'O')!
check('acetone: carbonyl O has 2 lone pairs', autoLonePairs(ketone, o) === 2)
const amine = fromSmiles('CN')
const n = amine.atoms.find((a) => a.el === 'N')!
check('methylamine: N has 2 H and 1 lone pair', implicitH(amine, n) === 2 && autoLonePairs(amine, n) === 1)

// stereochemistry of the sample SN2 figure (drawn by hand with wedges/hashes)
const fig = sampleNotebook().pages.find((p) => p.title === 'SN2 reactions')!.figures['fig-sn2']
for (const [id, expect] of [
  ['m-sub', '(S)'],
  ['m-prod', '(R)'],
] as const) {
  const mol = fig.items.find((i) => i.id === id) as MolItem
  const m = RD.get_mol(toMolblock(mol), JSON.stringify({ removeHs: false }))
  const tags = JSON.parse(m.get_stereo_tags())
  const label = tags.CIP_atoms?.[0]?.[1]
  check(`sample ${mol.name}: drawn as ${expect}`, label === expect, JSON.stringify(tags))
  m.delete()
}

// cleanUp keeps explicit hydrogens (atom count must not change)
const sub = fig.items.find((i) => i.id === 'm-sub') as MolItem
const m2 = RD.get_mol(toMolblock(sub), JSON.stringify({ removeHs: false }))
m2.set_new_coords()
const p2 = parseMolblock(m2.get_molblock())!
check('clean up keeps every atom (explicit H included)', p2.atoms.length === sub.atoms.length, `${p2.atoms.length} vs ${sub.atoms.length}`)
m2.delete()

console.log(failures ? `\n${failures} check(s) failed` : '\nAll chemistry checks passed')
process.exit(failures ? 1 : 0)
