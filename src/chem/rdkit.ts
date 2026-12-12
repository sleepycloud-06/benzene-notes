// RDKit.js (WebAssembly) loader and helpers. The .wasm file is inlined into the
// build, so this works offline and from a local file.
import initRDKitModule from '@rdkit/rdkit'
import wasmUrl from '@rdkit/rdkit/RDKit_minimal.wasm?url'
import type { MolItem } from '../types'
import { molFromMolfile, molFromParsed, parseMolblock, toMolblock, uid } from './model'
import { molInfoWith, substructSearchWith, type MolInfo } from './search'

type RDKitModule = any
let loading: Promise<RDKitModule> | null = null

export function getRDKit(): Promise<RDKitModule> {
  if (!loading) {
    loading = (async () => {
      const resp = await fetch(wasmUrl)
      const wasmBinary = await resp.arrayBuffer()
      const init = initRDKitModule as unknown as (opts: object) => Promise<RDKitModule>
      return init({ wasmBinary, locateFile: () => wasmUrl })
    })()
  }
  return loading
}

/** Parse SMILES (or a MOL block) into a MolItem with fresh 2D coordinates. Returns null if invalid. */
export async function smilesToMol(input: string, cx: number, cy: number, name?: string): Promise<MolItem | null> {
  const RD = await getRDKit()
  let m: any = null
  try {
    m = RD.get_mol(input.trim())
    if (!m || (m.is_valid && !m.is_valid())) return null
    m.set_new_coords?.()
    try {
      m.straighten_depiction?.()
    } catch {
      /* optional */
    }
    const parsed = parseMolblock(m.get_molblock())
    if (!parsed) return null
    return molFromParsed(parsed, cx, cy, name)
  } finally {
    m?.delete?.()
  }
}

export function isValidSmilesSync(RD: RDKitModule, s: string): boolean {
  const m = RD.get_mol(s)
  const ok = !!m && (!m.is_valid || m.is_valid())
  m?.delete?.()
  return ok
}

export type { MolInfo }

/** Canonical SMILES, molecular weight, R/S and E/Z labels for a structure. */
export async function molInfo(mol: MolItem): Promise<MolInfo> {
  return molInfoWith(await getRDKit(), mol)
}

/** Which molecules contain the query structure (a SMILES string, or SMARTS)? Returns null if the query can't be read. */
export async function substructSearch(query: string, mols: MolItem[]): Promise<boolean[] | null> {
  return substructSearchWith(await getRDKit(), query, mols)
}

export { molFromMolfile }

/** New tidy 2D coordinates, keeping atom IDs (and so every mark) in place. */
export async function cleanUp(mol: MolItem): Promise<MolItem | null> {
  const RD = await getRDKit()
  const m = RD.get_mol(toMolblock(mol), JSON.stringify({ removeHs: false }))
  if (!m || (m.is_valid && !m.is_valid())) {
    m?.delete?.()
    return null
  }
  try {
    m.set_new_coords?.()
    try {
      m.straighten_depiction?.()
    } catch {
      /* optional */
    }
    const parsed = parseMolblock(m.get_molblock())
    if (!parsed || parsed.atoms.length !== mol.atoms.length) return null
    const cx = mol.atoms.reduce((s, a) => s + a.x, 0) / mol.atoms.length
    const cy = mol.atoms.reduce((s, a) => s + a.y, 0) / mol.atoms.length
    const fresh = molFromParsed(parsed, cx, cy)
    return {
      ...mol,
      atoms: mol.atoms.map((a, i) => ({ ...a, x: fresh.atoms[i].x, y: fresh.atoms[i].y })),
      bonds: mol.bonds.map((b) => {
        // keep wedges RDKit chose for stereocentres, matched by atom pair
        const ia = mol.atoms.findIndex((x) => x.id === b.a)
        const ib = mol.atoms.findIndex((x) => x.id === b.b)
        const pb = parsed.bonds.find((q) => (q.a === ia && q.b === ib) || (q.a === ib && q.b === ia))
        if (!pb) return b
        const stereo = pb.stereo === 1 ? 'wedge' : pb.stereo === 6 ? 'hash' : null
        if (!stereo) {
          // keep display styles that carry no stereo meaning
          const keep = b.stereo === 'dashed' || b.stereo === 'bold' || (b.stereo === 'wavy' && pb.stereo === 4)
          return { ...b, stereo: keep ? b.stereo : null }
        }
        return pb.a === ia ? { ...b, stereo } : { ...b, a: b.b, b: b.a, stereo }
      }),
    }
  } finally {
    m.delete?.()
  }
}

export { uid }
