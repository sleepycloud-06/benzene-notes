// Molecule model helpers: valence, implicit hydrogens, lone pairs, labels,
// formulas, MOL file reading/writing and geometry for drawing new bonds.
import type { Atom, Bond, MolItem } from '../types'

export const BOND_PX = 30
export const PX_PER_ANGSTROM = 20 // RDKit lays out 1.5 Å bonds -> 30 px

let counter = 0
export function uid(prefix = 'x'): string {
  counter = (counter + 1) % 1_000_000
  return prefix + Math.random().toString(36).slice(2, 8) + counter.toString(36)
}

const VALENCE_ELECTRONS: Record<string, number> = {
  H: 1, Li: 1, Na: 1, K: 1, Mg: 2, B: 3, Al: 3, C: 4, Si: 4, N: 5, P: 5, As: 5,
  O: 6, S: 6, Se: 6, F: 7, Cl: 7, Br: 7, I: 7,
}
const METALS = new Set(['Li', 'Na', 'K', 'Mg', 'Al'])

export const ELEMENT_KEYS: Record<string, string> = {
  c: 'C', n: 'N', o: 'O', s: 'S', f: 'F', p: 'P', i: 'I', h: 'H', b: 'B', l: 'Cl', r: 'Br',
}

export function atomById(mol: MolItem, id: string): Atom | undefined {
  return mol.atoms.find((a) => a.id === id)
}

export function bondsOf(mol: MolItem, atomId: string): Bond[] {
  return mol.bonds.filter((b) => b.a === atomId || b.b === atomId)
}

export function neighbors(mol: MolItem, atomId: string): Atom[] {
  const out: Atom[] = []
  for (const b of mol.bonds) {
    const other = b.a === atomId ? b.b : b.b === atomId ? b.a : null
    if (other) {
      const at = atomById(mol, other)
      if (at) out.push(at)
    }
  }
  return out
}

export function bondOrderSum(mol: MolItem, atomId: string): number {
  return bondsOf(mol, atomId).reduce((s, b) => s + b.order, 0)
}

function targetValence(el: string, charge: number, used: number): number {
  if (METALS.has(el)) return used
  switch (el) {
    case 'C':
    case 'Si':
      return 4 - Math.abs(charge)
    case 'N':
    case 'As':
      return 3 + charge
    case 'P': {
      const base = 3 + charge
      return used > base ? Math.max(used, 5 + charge) : base
    }
    case 'O':
    case 'Se':
      return 2 + charge
    case 'S': {
      const opts = [2, 4, 6].map((v) => v + charge)
      return opts.find((v) => v >= used) ?? used
    }
    case 'B':
    case 'Al':
      return 3 - charge
    case 'F':
    case 'Cl':
    case 'Br':
    case 'I':
      return 1 + charge
    case 'H':
      return 1 - Math.abs(charge)
    default:
      return used
  }
}

/** Hydrogens the valence rules give an atom (ignoring any drawn override). */
export function ruleH(mol: MolItem, atom: Atom): number {
  if (atom.el === 'H') return 0
  const used = bondOrderSum(mol, atom.id)
  return Math.max(0, targetValence(atom.el, atom.charge, used) - used)
}

export function implicitH(mol: MolItem, atom: Atom): number {
  if (atom.h !== undefined && atom.el !== 'H') return atom.h
  return ruleH(mol, atom)
}

/** Lone pairs from valence rules: (valence electrons - charge - electrons used in bonds) / 2. */
export function autoLonePairs(mol: MolItem, atom: Atom): number {
  const ve = VALENCE_ELECTRONS[atom.el]
  if (ve === undefined || METALS.has(atom.el)) return 0
  const used = bondOrderSum(mol, atom.id) + implicitH(mol, atom)
  return Math.max(0, Math.floor((ve - atom.charge - used) / 2))
}

export function needsLabel(mol: MolItem, atom: Atom): boolean {
  return atom.el !== 'C' || !!atom.showLabel || bondsOf(mol, atom.id).length === 0
}

const ELEMENTS = new Set(
  'H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra U D'.split(' '),
)
/** True for real elements; false for labels such as R, R′, X or Ar. */
export function isElement(el: string): boolean {
  return ELEMENTS.has(el)
}

export function hOnLeft(mol: MolItem, atom: Atom): boolean {
  if (atom.hLeft !== undefined) return atom.hLeft
  const nbs = neighbors(mol, atom.id)
  if (!nbs.length) return false
  const avgDx = nbs.reduce((s, n) => s + (n.x - atom.x), 0) / nbs.length
  return avgDx > 0.1
}

/** Math angle (radians, y up) from a to b, in figure coordinates (y down). */
export function angleTo(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.atan2(-(b.y - a.y), b.x - a.x)
}

function angDist(a: number, b: number): number {
  let d = Math.abs(a - b) % (2 * Math.PI)
  if (d > Math.PI) d = 2 * Math.PI - d
  return d
}

/** Directions (math radians) for n lone pairs, avoiding bonds and a label's H. */
export function lonePairAngles(mol: MolItem, atom: Atom, n: number): number[] {
  const occupied = neighbors(mol, atom.id).map((nb) => angleTo(atom, nb))
  if (needsLabel(mol, atom) && implicitH(mol, atom) > 0) occupied.push(hOnLeft(mol, atom) ? Math.PI : 0)
  const pref = [0, Math.PI / 2, (3 * Math.PI) / 2, Math.PI]
  const candidates: number[] = [...pref]
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8
    if (!candidates.some((c) => angDist(c, a) < 1e-6)) candidates.push(a)
  }
  const chosen: number[] = []
  for (let k = 0; k < n; k++) {
    let best = candidates[0]
    let bestScore = -1
    for (const c of candidates) {
      if (chosen.some((x) => angDist(x, c) < 1e-6)) continue
      const all = [...occupied, ...chosen]
      const score = all.length ? Math.min(...all.map((o) => angDist(o, c))) : Math.PI
      if (score > bestScore + 1e-6) {
        bestScore = score
        best = c
      }
    }
    chosen.push(best)
  }
  return chosen
}

/** A free direction (math radians) next to an atom for a small symbol such as δ+ or a radical dot:
 *  straight up when that is clear of bonds, labels and lone pairs, otherwise the roomiest side. */
export function freeAngle(mol: MolItem, atom: Atom, avoid: number[] = []): number {
  const occupied = neighbors(mol, atom.id).map((nb) => angleTo(atom, nb))
  if (needsLabel(mol, atom) && implicitH(mol, atom) > 0) occupied.push(hOnLeft(mol, atom) ? Math.PI : 0)
  if (atom.lp) occupied.push(...lonePairAngles(mol, atom, atom.lp))
  if (atom.charge) occupied.push(Math.PI / 4)
  occupied.push(...avoid)
  const room = (c: number) => (occupied.length ? Math.min(...occupied.map((o) => angDist(o, c))) : Math.PI)
  const pref = [Math.PI / 2, Math.PI / 4, (3 * Math.PI) / 4, 0, Math.PI, (7 * Math.PI) / 4, (5 * Math.PI) / 4, (3 * Math.PI) / 2]
  const clear = pref.find((c) => room(c) >= (75 * Math.PI) / 180 - 1e-9)
  if (clear !== undefined) return clear
  let best = pref[0]
  let bestScore = -1
  for (let k = 0; k < 24; k++) {
    const c = k < pref.length ? pref[k] : ((k - pref.length) * Math.PI) / 8
    const score = room(c)
    if (score > bestScore + 1e-6) {
      bestScore = score
      best = c
    }
  }
  return best
}

export function lonePairPosition(mol: MolItem, atom: Atom, i: number): { x: number; y: number; ang: number } {
  const n = Math.max(atom.lp ?? 0, i + 1)
  const angs = lonePairAngles(mol, atom, n)
  const ang = angs[i] ?? 0
  const r = needsLabel(mol, atom) ? 11.5 : 8
  return { x: atom.x + r * Math.cos(ang), y: atom.y - r * Math.sin(ang), ang }
}

const SUB = '₀₁₂₃₄₅₆₇₈₉'
export function subscriptDigits(n: number): string {
  return String(n)
    .split('')
    .map((d) => SUB[+d] ?? d)
    .join('')
}

export function chargeText(c: number): string {
  if (!c) return ''
  const sign = c > 0 ? '+' : '−'
  return Math.abs(c) === 1 ? sign : `${Math.abs(c)}${sign}`
}

/** Hill formula, e.g. "C4H9Br", plus total charge. */
export function formula(mol: MolItem): { text: string; charge: number } {
  const counts: Record<string, number> = {}
  let charge = 0
  for (const a of mol.atoms) {
    counts[a.el] = (counts[a.el] ?? 0) + 1
    const h = implicitH(mol, a)
    if (h) counts.H = (counts.H ?? 0) + h
    charge += a.charge
  }
  const els = Object.keys(counts)
  let order: string[]
  if (counts.C) order = ['C', ...(counts.H ? ['H'] : []), ...els.filter((e) => e !== 'C' && e !== 'H').sort()]
  else order = els.sort()
  const text = order.map((e) => e + (counts[e] > 1 ? subscriptDigits(counts[e]) : '')).join('')
  return { text, charge }
}

// ---------- MOL files (V2000) ----------

const f10 = (v: number) => v.toFixed(4).padStart(10)
const p3 = (v: number) => String(v).padStart(3)

export function toMolblock(mol: MolItem): string {
  const idx = new Map(mol.atoms.map((a, i) => [a.id, i + 1]))
  const lines = ['', '  Benzene', '']
  lines.push(`${p3(mol.atoms.length)}${p3(mol.bonds.length)}  0  0  0  0  0  0  0  0999 V2000`)
  const aliases: string[] = []
  mol.atoms.forEach((a, i) => {
    const x = a.x / PX_PER_ANGSTROM
    const y = -a.y / PX_PER_ANGSTROM
    // labels that are not elements (R, R′, X) become "R" atoms with the label kept as an alias
    const sym = isElement(a.el) ? a.el : 'R'
    if (sym !== a.el) aliases.push(`A  ${p3(i + 1)}`, a.el)
    lines.push(`${f10(x)}${f10(y)}${f10(0)} ${sym.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`)
  })
  for (const b of mol.bonds) {
    const st = b.order !== 1 ? 0 : b.stereo === 'wedge' ? 1 : b.stereo === 'hash' ? 6 : b.stereo === 'wavy' ? 4 : 0
    lines.push(`${p3(idx.get(b.a)!)}${p3(idx.get(b.b)!)}${p3(b.order)}${p3(st)}`)
  }
  const charged = mol.atoms.map((a, i) => [i + 1, a.charge] as const).filter(([, c]) => c !== 0)
  for (let k = 0; k < charged.length; k += 8) {
    const chunk = charged.slice(k, k + 8)
    lines.push('M  CHG' + p3(chunk.length) + chunk.map(([i, c]) => ' ' + p3(i) + ' ' + p3(c)).join(''))
  }
  lines.push(...aliases)
  lines.push('M  END')
  return lines.join('\n') + '\n'
}

export interface ParsedMol {
  atoms: { el: string; x: number; y: number; charge: number }[]
  bonds: { a: number; b: number; order: number; stereo: number }[]
}

export function parseMolblock(mb: string): ParsedMol | null {
  const lines = mb.split(/\r?\n/)
  const counts = lines[3]
  if (!counts || !counts.includes('V2000')) return null
  const na = parseInt(counts.slice(0, 3), 10)
  const nb = parseInt(counts.slice(3, 6), 10)
  const atoms: ParsedMol['atoms'] = []
  const bonds: ParsedMol['bonds'] = []
  const oldCharge: Record<number, number> = { 1: 3, 2: 2, 3: 1, 5: -1, 6: -2, 7: -3 }
  for (let i = 0; i < na; i++) {
    const l = lines[4 + i]
    atoms.push({
      x: parseFloat(l.slice(0, 10)),
      y: parseFloat(l.slice(10, 20)),
      el: l.slice(31, 34).trim(),
      charge: oldCharge[parseInt(l.slice(36, 39), 10) || 0] ?? 0,
    })
  }
  for (let i = 0; i < nb; i++) {
    const l = lines[4 + na + i]
    bonds.push({
      a: parseInt(l.slice(0, 3), 10) - 1,
      b: parseInt(l.slice(3, 6), 10) - 1,
      order: parseInt(l.slice(6, 9), 10),
      stereo: parseInt(l.slice(9, 12), 10) || 0,
    })
  }
  let sawChg = false
  const props = lines.slice(4 + na + nb)
  for (let k = 0; k < props.length; k++) {
    const l = props[k]
    if (l.startsWith('A  ')) {
      // atom alias (a label such as R′ on an R or * atom)
      const at = atoms[parseInt(l.slice(3, 6), 10) - 1]
      const alias = (props[k + 1] ?? '').trim()
      if (at && alias && alias.length <= 4 && !isElement(at.el)) at.el = alias
      k++
      continue
    }
    if (l.startsWith('M  CHG')) {
      if (!sawChg) {
        atoms.forEach((a) => (a.charge = 0))
        sawChg = true
      }
      const parts = l.slice(6).trim().split(/\s+/).map(Number)
      const n = parts[0]
      for (let k = 0; k < n; k++) atoms[parts[1 + 2 * k] - 1].charge = parts[2 + 2 * k]
    }
  }
  return { atoms, bonds }
}

/** Build a MolItem from parsed MOL data, centered at (cx, cy) in figure px. */
export function molFromParsed(p: ParsedMol, cx: number, cy: number, name?: string): MolItem {
  const n = p.atoms.length || 1
  const mx = p.atoms.reduce((s, a) => s + a.x, 0) / n
  const my = p.atoms.reduce((s, a) => s + a.y, 0) / n
  const atoms: Atom[] = p.atoms.map((a) => ({
    id: uid('a'),
    el: a.el,
    x: cx + (a.x - mx) * PX_PER_ANGSTROM,
    y: cy - (a.y - my) * PX_PER_ANGSTROM,
    charge: a.charge,
  }))
  const bonds: Bond[] = p.bonds.map((b) => ({
    id: uid('b'),
    a: atoms[b.a].id,
    b: atoms[b.b].id,
    order: (b.order >= 1 && b.order <= 3 ? b.order : 1) as 1 | 2 | 3,
    stereo: b.stereo === 1 ? 'wedge' : b.stereo === 6 ? 'hash' : b.stereo === 4 && b.order === 1 ? 'wavy' : null,
  }))
  return { kind: 'mol', id: uid('m'), atoms, bonds, name }
}

export function centroid(mol: MolItem): { x: number; y: number } {
  const n = mol.atoms.length || 1
  return {
    x: mol.atoms.reduce((s, a) => s + a.x, 0) / n,
    y: mol.atoms.reduce((s, a) => s + a.y, 0) / n,
  }
}

export function bbox(mol: MolItem, pad = 12) {
  if (!mol.atoms.length) return { x: 0, y: 0, w: 0, h: 0 }
  const xs = mol.atoms.map((a) => a.x)
  const ys = mol.atoms.map((a) => a.y)
  const x0 = Math.min(...xs) - pad
  const y0 = Math.min(...ys) - pad
  return { x: x0, y: y0, w: Math.max(...xs) + pad - x0, h: Math.max(...ys) + pad - y0 }
}

/** Where a new bond from `atom` should go: zigzag-friendly, away from crowding. */
export function newBondPosition(mol: MolItem, atom: Atom): { x: number; y: number } {
  const nbs = neighbors(mol, atom.id)
  const angles = nbs.map((nb) => angleTo(atom, nb))
  const at = (t: number) => ({ x: atom.x + BOND_PX * Math.cos(t), y: atom.y - BOND_PX * Math.sin(t) })
  const crowd = (p: { x: number; y: number }) =>
    Math.min(...mol.atoms.filter((a) => a.id !== atom.id).map((a) => Math.hypot(a.x - p.x, a.y - p.y)), 999)
  let candidates: number[]
  if (nbs.length === 0) candidates = [Math.PI / 6]
  else if (nbs.length === 1) candidates = [angles[0] + (2 * Math.PI) / 3, angles[0] - (2 * Math.PI) / 3]
  else {
    const sorted = [...angles].sort((a, b) => a - b)
    let bestGap = -1
    let bestMid = 0
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]
      const b = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 2 * Math.PI
      if (b - a > bestGap) {
        bestGap = b - a
        bestMid = (a + b) / 2
      }
    }
    candidates = [bestMid]
  }
  let best = at(candidates[0])
  let bestCrowd = crowd(best)
  for (const c of candidates.slice(1)) {
    const p = at(c)
    const cr = crowd(p)
    if (cr > bestCrowd + 0.5) {
      best = p
      bestCrowd = cr
    }
  }
  return best
}

export function translateMol(mol: MolItem, dx: number, dy: number): MolItem {
  return { ...mol, atoms: mol.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })) }
}

/** Remove an atom and its bonds. */
export function deleteAtom(mol: MolItem, atomId: string): MolItem {
  return {
    ...mol,
    atoms: mol.atoms.filter((a) => a.id !== atomId),
    bonds: mol.bonds.filter((b) => b.a !== atomId && b.b !== atomId),
  }
}

/** A simple text key for caching computed info about a structure. */
export function structureKey(mol: MolItem): string {
  return toMolblock(mol)
}

/** Read the first structure of a MOL or SDF file, keeping its drawn coordinates (centered on 0,0). */
export function molFromMolfile(text: string, name?: string): MolItem | null {
  const first = text.split(/\$\$\$\$/)[0]
  const lines = first.split(/\r?\n/)
  const idx = lines.findIndex((l) => /V2000/.test(l))
  if (idx < 0) return null
  // a MOL block has three header lines before the counts line; pad if a copy lost some
  const block = [...Array(Math.max(0, 3 - idx)).fill(''), ...lines.slice(Math.max(0, idx - 3))].join('\n')
  let parsed: ParsedMol | null = null
  try {
    parsed = parseMolblock(block)
  } catch {
    return null
  }
  if (!parsed || !parsed.atoms.length || parsed.atoms.some((a) => !a.el || Number.isNaN(a.x) || Number.isNaN(a.y))) return null
  const title = name ?? (idx >= 3 ? lines[idx - 3].trim() || undefined : undefined)
  return molFromParsed(parsed, 0, 0, title)
}

/** R/S and E/Z labels from RDKit's get_stereo_tags() JSON, keyed by our atom and bond IDs. */
export function stereoFromTags(
  mol: MolItem,
  tags: { CIP_atoms?: [number, string][]; CIP_bonds?: [number, number, string][] },
): { cip: Record<string, 'R' | 'S'>; ez: Record<string, 'E' | 'Z'> } {
  const cip: Record<string, 'R' | 'S'> = {}
  const ez: Record<string, 'E' | 'Z'> = {}
  for (const [idx, label] of tags.CIP_atoms ?? []) {
    const atom = mol.atoms[idx]
    if (atom && (label === '(R)' || label === '(S)')) cip[atom.id] = label === '(R)' ? 'R' : 'S'
  }
  for (const [i1, i2, label] of tags.CIP_bonds ?? []) {
    const a1 = mol.atoms[i1]?.id
    const a2 = mol.atoms[i2]?.id
    const bond = mol.bonds.find((b) => (b.a === a1 && b.b === a2) || (b.a === a2 && b.b === a1))
    if (bond && (label === '(E)' || label === '(Z)')) ez[bond.id] = label === '(E)' ? 'E' : 'Z'
  }
  return { cip, ez }
}
