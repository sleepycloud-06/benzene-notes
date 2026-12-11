// RDKit helpers that take the RDKit module as an argument, so they run the same in the
// browser (WebAssembly loaded by rdkit.ts) and in Node tests.
import type { MolItem } from '../types'
import { stereoFromTags, toMolblock } from './model'

type RDKitModule = any

export interface MolInfo {
  smiles: string
  mw: number | null
  cip: Record<string, 'R' | 'S'>
  ez: Record<string, 'E' | 'Z'>
  valid: boolean
}

export function molInfoWith(RD: RDKitModule, mol: MolItem): MolInfo {
  const m = RD.get_mol(toMolblock(mol), JSON.stringify({ removeHs: false }))
  if (!m || (m.is_valid && !m.is_valid())) {
    m?.delete?.()
    return { smiles: '', mw: null, cip: {}, ez: {}, valid: false }
  }
  try {
    let stereo: ReturnType<typeof stereoFromTags> = { cip: {}, ez: {} }
    try {
      stereo = stereoFromTags(mol, JSON.parse(m.get_stereo_tags()))
    } catch {
      /* no stereo info */
    }
    let mw: number | null = null
    try {
      mw = JSON.parse(m.get_descriptors()).amw ?? null
    } catch {
      /* ignore */
    }
    let smiles = ''
    try {
      m.remove_hs_in_place?.()
      smiles = m.get_smiles()
    } catch {
      smiles = m.get_smiles()
    }
    return { smiles, mw, cip: stereo.cip, ez: stereo.ez, valid: true }
  } finally {
    m.delete?.()
  }
}

function readQuery(RD: RDKitModule, query: string): any {
  // bracket atoms and SMARTS operators read best as SMARTS; plain SMILES as a molecule (so aromaticity is perceived)
  const smartsFirst = /[[\];,&~*$!]/.test(query)
  const asMol = () => RD.get_mol(query)
  const asQuery = () => RD.get_qmol(query)
  for (const read of smartsFirst ? [asQuery, asMol] : [asMol, asQuery]) {
    try {
      const q = read()
      if (q && (!q.is_valid || q.is_valid())) return q
      q?.delete?.()
    } catch {
      /* try the next reader */
    }
  }
  return null
}

/** Which molecules contain the query (SMILES first, then SMARTS)? null if the query can't be read. */
export function substructSearchWith(RD: RDKitModule, query: string, mols: MolItem[]): boolean[] | null {
  const q = readQuery(RD, query.trim())
  if (!q) return null
  try {
    return mols.map((mol) => {
      if (!mol.atoms.length) return false
      let m: any = null
      try {
        m = RD.get_mol(toMolblock(mol))
        if (!m || (m.is_valid && !m.is_valid())) return false
        const r = m.get_substruct_match(q)
        return !!r && r !== '{}'
      } catch {
        return false
      } finally {
        m?.delete?.()
      }
    })
  } finally {
    q.delete?.()
  }
}
