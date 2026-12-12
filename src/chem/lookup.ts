// Turn what you typed (a name or a SMILES) into a SMILES string.
// Order: built-in dictionary (works offline) -> valid SMILES -> PubChem -> OPSIN.
import { getRDKit, isValidSmilesSync } from './rdkit'

const DICT: Record<string, string> = {
  water: 'O',
  hydroxide: '[OH-]',
  'hydroxide ion': '[OH-]',
  bromide: '[Br-]',
  chloride: '[Cl-]',
  iodide: '[I-]',
  cyanide: '[C-]#N',
  methoxide: 'C[O-]',
  ethoxide: 'CC[O-]',
  'tert-butoxide': 'CC(C)(C)[O-]',
  methanol: 'CO',
  ethanol: 'CCO',
  'tert-butanol': 'CC(C)(C)O',
  'tert-butyl alcohol': 'CC(C)(C)O',
  'tert-butyl chloride': 'CC(C)(C)Cl',
  'tert-butyl bromide': 'CC(C)(C)Br',
  'tert-butyl cation': 'C[C+](C)C',
  'methyl cation': '[CH3+]',
  bromomethane: 'CBr',
  'methyl bromide': 'CBr',
  chloromethane: 'CCl',
  iodomethane: 'CI',
  bromoethane: 'CCBr',
  '2-bromobutane': 'CC(Br)CC',
  '(s)-2-bromobutane': 'C[C@H](Br)CC',
  '(r)-2-bromobutane': 'C[C@@H](Br)CC',
  '2-butanol': 'CC(O)CC',
  'butan-2-ol': 'CC(O)CC',
  '(r)-butan-2-ol': 'CC[C@@H](C)O',
  '(s)-butan-2-ol': 'CC[C@H](C)O',
  benzene: 'c1ccccc1',
  toluene: 'Cc1ccccc1',
  phenol: 'Oc1ccccc1',
  aniline: 'Nc1ccccc1',
  cyclohexane: 'C1CCCCC1',
  cyclohexene: 'C1CCC=CC1',
  cyclohexanone: 'O=C1CCCCC1',
  cyclohexanol: 'OC1CCCCC1',
  '1-methylcyclohexene': 'CC1=CCCCC1',
  acetone: 'CC(C)=O',
  acetaldehyde: 'CC=O',
  formaldehyde: 'C=O',
  'acetic acid': 'CC(=O)O',
  'ethyl acetate': 'CCOC(C)=O',
  aspirin: 'CC(=O)Oc1ccccc1C(=O)O',
  ethene: 'C=C',
  ethylene: 'C=C',
  propene: 'CC=C',
  '2-methylpropene': 'CC(C)=C',
  ethyne: 'C#C',
  acetylene: 'C#C',
  'hydrogen bromide': 'Br',
  hbr: 'Br',
  hcl: 'Cl',
  'hydrogen chloride': 'Cl',
  'sulfuric acid': 'OS(=O)(=O)O',
  ammonia: 'N',
  borane: 'B',
  bh3: 'B',
  'sodium borohydride': '[Na+].[BH4-]',
  nabh4: '[Na+].[BH4-]',
  'diethyl ether': 'CCOCC',
  thf: 'C1CCOC1',
  dmso: 'CS(C)=O',
  mcpba: 'O=C(OO)c1cccc(Cl)c1',
  'osmium tetroxide': 'O=[Os](=O)(=O)=O',
  'hydrogen peroxide': 'OO',
}

export interface Resolved {
  smiles: string
  source: string
}

async function fetchJson(url: string, ms = 8000): Promise<any | null> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { signal: ctrl.signal })
    if (!r.ok) return null
    return await r.json()
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

async function pubchem(name: string): Promise<string | null> {
  const base = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/name/' + encodeURIComponent(name) + '/property/'
  for (const prop of ['SMILES', 'IsomericSMILES', 'CanonicalSMILES']) {
    const j = await fetchJson(base + prop + '/JSON')
    const p = j?.PropertyTable?.Properties?.[0]
    const smi = p?.SMILES ?? p?.IsomericSMILES ?? p?.CanonicalSMILES ?? p?.ConnectivitySMILES
    if (smi) return smi
  }
  return null
}

async function opsin(name: string): Promise<string | null> {
  for (const base of ['https://www.ebi.ac.uk/opsin/ws/', 'https://opsin.ch.cam.ac.uk/opsin/']) {
    const j = await fetchJson(base + encodeURIComponent(name) + '.json')
    if (j?.smiles) return j.smiles
  }
  return null
}

export async function resolveStructure(input: string): Promise<Resolved | null> {
  const q = input.trim()
  if (!q) return null
  const key = q.toLowerCase()
  if (DICT[key]) return { smiles: DICT[key], source: 'built-in list' }
  const RD = await getRDKit()
  if (isValidSmilesSync(RD, q)) return { smiles: q, source: 'SMILES' }
  const fromPubchem = await pubchem(q)
  if (fromPubchem) return { smiles: fromPubchem, source: 'PubChem' }
  const fromOpsin = await opsin(q)
  if (fromOpsin) return { smiles: fromOpsin, source: 'OPSIN' }
  return null
}

export const DICTIONARY_SIZE = Object.keys(DICT).length
