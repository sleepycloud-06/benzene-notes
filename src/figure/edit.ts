// Pure editing operations for figures (ChemDraw-style bonds, rings, chains, charges,
// copy/paste and practice checking). No React here, so these are easy to test in Node.
import type {
  Anchor,
  ArrowMark,
  Atom,
  Bond,
  BondStyle,
  BracketItem,
  BracketStyle,
  FigItem,
  Figure,
  Mark,
  MolItem,
  RoleKey,
  SymbolKind,
  SymbolMark,
} from '../types'
import { BOND_PX, angleTo, atomById, bbox, bondOrderSum, centroid, neighbors, uid } from '../chem/model'

export type Pt = { x: number; y: number }

export function updateItem(f: Figure, id: string, fn: (it: FigItem) => FigItem): Figure {
  return { ...f, items: f.items.map((it) => (it.id === id ? fn(it) : it)) }
}

export function updateMol(f: Figure, molId: string, fn: (m: MolItem) => MolItem): Figure {
  return updateItem(f, molId, (it) => (it.kind === 'mol' ? fn(it) : it))
}

export function addItems(f: Figure, ...items: FigItem[]): Figure {
  return { ...f, items: [...f.items, ...items] }
}

// ---------- bonds ----------
export type BondKind = 'single' | 'double' | 'triple' | 'wedge' | 'hash' | 'dashed' | 'wavy' | 'bold'
export const BOND_KINDS: BondKind[] = ['single', 'double', 'triple', 'wedge', 'hash', 'dashed', 'wavy', 'bold']
export const BOND_NAMES: Record<BondKind, string> = {
  single: 'Single bond',
  double: 'Double bond',
  triple: 'Triple bond',
  wedge: 'Wedge (toward you)',
  hash: 'Hashed wedge (away from you)',
  dashed: 'Dashed (partial) bond',
  wavy: 'Wavy bond (unknown stereo)',
  bold: 'Bold bond',
}

export function bondProps(kind: BondKind): { order: 1 | 2 | 3; stereo: BondStyle | null } {
  if (kind === 'double') return { order: 2, stereo: null }
  if (kind === 'triple') return { order: 3, stereo: null }
  if (kind === 'single') return { order: 1, stereo: null }
  return { order: 1, stereo: kind }
}

export function bondKindOf(b: Bond): BondKind {
  if (b.order === 2) return 'double'
  if (b.order === 3) return 'triple'
  return (b.stereo ?? 'single') as BondKind
}

/** Math angle (y up) snapped to multiples of stepDeg. */
export function snapAngle(rad: number, stepDeg = 15): number {
  const step = (stepDeg * Math.PI) / 180
  return Math.round(rad / step) * step
}

export function pointAt(p: Pt, angle: number, len = BOND_PX): Pt {
  return { x: p.x + len * Math.cos(angle), y: p.y - len * Math.sin(angle) }
}

/** Clicking an existing bond with a bond tool, like ChemDraw: a different kind replaces it;
 *  the same kind again steps single → double → triple → single, and flips wedges/hashes. */
export function applyBondKind(mol: MolItem, bondId: string, kind: BondKind): MolItem {
  return {
    ...mol,
    bonds: mol.bonds.map((b) => {
      if (b.id !== bondId) return b
      const cur = bondKindOf(b)
      if (cur !== kind) return { ...b, ...bondProps(kind) }
      if (kind === 'single') return { ...b, order: 2, stereo: null }
      if (kind === 'double') return { ...b, order: 3, stereo: null }
      if (kind === 'triple') return { ...b, order: 1, stereo: null }
      if (kind === 'wedge' || kind === 'hash') return { ...b, a: b.b, b: b.a }
      return b
    }),
  }
}

export function newBondMol(p: Pt, angle: number, kind: BondKind): MolItem {
  const a1 = uid('a')
  const a2 = uid('a')
  const q = pointAt(p, angle)
  return {
    kind: 'mol',
    id: uid('m'),
    atoms: [
      { id: a1, el: 'C', x: p.x, y: p.y, charge: 0 },
      { id: a2, el: 'C', x: q.x, y: q.y, charge: 0 },
    ],
    bonds: [{ id: uid('b'), a: a1, b: a2, ...bondProps(kind) }],
  }
}

export function newAtomMol(p: Pt, el: string): MolItem {
  return { kind: 'mol', id: uid('m'), atoms: [{ id: uid('a'), el, x: p.x, y: p.y, charge: 0 }], bonds: [] }
}

export function findBond(mol: MolItem, a: string, b: string): Bond | undefined {
  return mol.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))
}

/** Bond from an atom to `pos`; reuses an atom already sitting there. */
export function addBondFromAtom(mol: MolItem, atomId: string, pos: Pt, kind: BondKind, tol = 9): MolItem {
  const near = mol.atoms.find((a) => a.id !== atomId && Math.hypot(a.x - pos.x, a.y - pos.y) < tol)
  if (near) return connect(mol, atomId, near.id, kind)
  const id = uid('a')
  return {
    ...mol,
    atoms: [...mol.atoms, { id, el: 'C', x: pos.x, y: pos.y, charge: 0 }],
    bonds: [...mol.bonds, { id: uid('b'), a: atomId, b: id, ...bondProps(kind) }],
  }
}

export function connect(mol: MolItem, a: string, b: string, kind: BondKind): MolItem {
  const ex = findBond(mol, a, b)
  if (ex) return applyBondKind(mol, ex.id, kind)
  return { ...mol, bonds: [...mol.bonds, { id: uid('b'), a, b, ...bondProps(kind) }] }
}

function remapAnchor(a: Anchor, from: string, to: string): Anchor {
  return 'mol' in a && a.mol === from ? ({ ...a, mol: to } as Anchor) : a
}

function remapMark(mk: Mark, from: string, to: string): Mark {
  if (mk.kind === 'earrow') return { ...mk, from: remapAnchor(mk.from, from, to), to: remapAnchor(mk.to, from, to) }
  return { ...mk, target: remapAnchor(mk.target, from, to) }
}

/** Merge molecule `dropId` into `keepId` (same figure), remapping every anchor. */
export function mergeMols(fig: Figure, keepId: string, dropId: string): Figure {
  const keep = fig.items.find((i) => i.id === keepId)
  const drop = fig.items.find((i) => i.id === dropId)
  if (!keep || !drop || keep.kind !== 'mol' || drop.kind !== 'mol' || keepId === dropId) return fig
  const merged: MolItem = { ...keep, atoms: [...keep.atoms, ...drop.atoms], bonds: [...keep.bonds, ...drop.bonds], cip: undefined, ez: undefined }
  return {
    ...fig,
    items: fig.items
      .filter((it) => it.id !== dropId)
      .map((it) =>
        it.id === keepId ? merged : it.kind === 'text' && it.pointer ? { ...it, pointer: remapAnchor(it.pointer, dropId, keepId) } : it,
      ),
    marks: fig.marks.map((mk) => remapMark(mk, dropId, keepId)),
  }
}

/** Merge atoms that sit on top of each other (within tol px), e.g. after fusing rings.
 *  Only atoms in `onlyNew` (if given) are folded into older ones. */
export function mergeCoincident(mol: MolItem, tol = 5, onlyNew?: Set<string>): MolItem {
  const replace = new Map<string, string>()
  const kept: Atom[] = []
  for (const a of mol.atoms) {
    const twin = !onlyNew || onlyNew.has(a.id) ? kept.find((k) => Math.hypot(k.x - a.x, k.y - a.y) < tol) : undefined
    if (twin) replace.set(a.id, twin.id)
    else kept.push(a)
  }
  if (!replace.size) return mol
  const seen = new Set<string>()
  const bonds: Bond[] = []
  for (const b of mol.bonds) {
    const a = replace.get(b.a) ?? b.a
    const c = replace.get(b.b) ?? b.b
    if (a === c) continue
    const key = a < c ? `${a}|${c}` : `${c}|${a}`
    if (seen.has(key)) continue
    seen.add(key)
    bonds.push({ ...b, a, b: c })
  }
  return { ...mol, atoms: kept, bonds }
}

// ---------- rings ----------
export type RingKind = 'c3' | 'c4' | 'c5' | 'c6' | 'c7' | 'c8' | 'benzene' | 'cp' | 'chair1' | 'chair2'
export const RING_KINDS: RingKind[] = ['c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'benzene', 'cp', 'chair1', 'chair2']
export const RING_SIZE: Record<RingKind, number> = { c3: 3, c4: 4, c5: 5, c6: 6, c7: 7, c8: 8, benzene: 6, cp: 5, chair1: 6, chair2: 6 }
export const RING_NAMES: Record<RingKind, string> = {
  c3: 'Cyclopropane',
  c4: 'Cyclobutane',
  c5: 'Cyclopentane',
  c6: 'Cyclohexane',
  c7: 'Cycloheptane',
  c8: 'Cyclooctane',
  benzene: 'Benzene',
  cp: 'Cyclopentadiene',
  chair1: 'Cyclohexane chair',
  chair2: 'Cyclohexane chair (flipped)',
}

const isChair = (k: RingKind) => k === 'chair1' || k === 'chair2'

/** Bond orders around a stand-alone ring, edge i = (v_i, v_i+1). */
export function ringOrders(kind: RingKind): (1 | 2 | 3)[] {
  if (kind === 'benzene') return [2, 1, 2, 1, 2, 1]
  if (kind === 'cp') return [1, 2, 1, 2, 1]
  return Array<1 | 2 | 3>(RING_SIZE[kind]).fill(1)
}

const CHAIR: Pt[] = [
  { x: 0, y: 0 },
  { x: 10, y: -28 },
  { x: 50, y: -22 },
  { x: 78, y: -32 },
  { x: 68, y: -4 },
  { x: 28, y: -10 },
]

export function ringPoints(kind: RingKind, center: Pt): Pt[] {
  if (isChair(kind)) {
    const flip = kind === 'chair2' ? -1 : 1
    const cx = CHAIR.reduce((s, p) => s + p.x, 0) / 6
    const cy = CHAIR.reduce((s, p) => s + p.y, 0) / 6
    return CHAIR.map((p) => ({ x: center.x + flip * (p.x - cx), y: center.y + (p.y - cy) }))
  }
  const n = RING_SIZE[kind]
  const R = BOND_PX / (2 * Math.sin(Math.PI / n))
  // one atom straight up (hexagons get vertical sides, like most textbooks); squares and octagons sit flat
  const start = n === 4 || n === 8 ? Math.PI / 2 + Math.PI / n : Math.PI / 2
  return Array.from({ length: n }, (_, k) => {
    const t = start + (2 * Math.PI * k) / n
    return { x: center.x + R * Math.cos(t), y: center.y - R * Math.sin(t) }
  })
}

function ringFromPoints(pts: Pt[], orders: (1 | 2 | 3)[]): MolItem {
  const atoms: Atom[] = pts.map((p) => ({ id: uid('a'), el: 'C', x: p.x, y: p.y, charge: 0 }))
  const bonds: Bond[] = atoms.map((a, i) => ({ id: uid('b'), a: a.id, b: atoms[(i + 1) % atoms.length].id, order: orders[i] ?? 1 }))
  return { kind: 'mol', id: uid('m'), atoms, bonds }
}

export function placeRing(kind: RingKind, center: Pt): MolItem {
  return ringFromPoints(ringPoints(kind, center), ringOrders(kind))
}

const hasDouble = (mol: MolItem, atomId: string) => mol.bonds.some((b) => (b.a === atomId || b.b === atomId) && b.order >= 2)

/** Ring sharing an existing bond, built on the less crowded side.
 *  For benzene the new ring is Kekulé-consistent with the old one (naphthalene from benzene). */
export function fuseRingOnBond(mol: MolItem, bondId: string, kind: RingKind): MolItem {
  const bond = mol.bonds.find((b) => b.id === bondId)
  const A = bond && atomById(mol, bond.a)
  const B = bond && atomById(mol, bond.b)
  if (!bond || !A || !B) return mol
  const k: RingKind = isChair(kind) ? 'c6' : kind
  const n = RING_SIZE[k]
  const dx = B.x - A.x
  const dy = B.y - A.y
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  let left = 0
  let right = 0
  for (const at of [A, B]) {
    for (const nb of neighbors(mol, at.id)) {
      if (nb.id === A.id || nb.id === B.id) continue
      const s = (nb.x - at.x) * nx + (nb.y - at.y) * ny
      if (s > 0.5) left++
      else if (s < -0.5) right++
    }
  }
  let side = left > right ? -1 : left < right ? 1 : 0
  if (side === 0) {
    const c = centroid(mol)
    const s = (c.x - (A.x + B.x) / 2) * nx + (c.y - (A.y + B.y) / 2) * ny
    side = s > 0.5 ? -1 : 1
  }
  const apothem = len / (2 * Math.tan(Math.PI / n))
  const R = len / (2 * Math.sin(Math.PI / n))
  const C = { x: (A.x + B.x) / 2 + nx * apothem * side, y: (A.y + B.y) / 2 + ny * apothem * side }
  const tA = Math.atan2(A.y - C.y, A.x - C.x)
  const tB = Math.atan2(B.y - C.y, B.x - C.x)
  let d = tB - tA
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  const ids = [A.id, B.id]
  const atoms = [...mol.atoms]
  const fresh = new Set<string>()
  for (let j = 2; j < n; j++) {
    const t = tB + (j - 1) * d
    const id = uid('a')
    atoms.push({ id, el: 'C', x: C.x + R * Math.cos(t), y: C.y + R * Math.sin(t), charge: 0 })
    ids.push(id)
    fresh.add(id)
  }
  // orders of the new edges (B,n2), (n2,n3), …, (n_last,A)
  let newOrders: (1 | 2 | 3)[]
  if (k === 'benzene') newOrders = [1, 2, 1, 2, 1]
  else if (k === 'cp') newOrders = [1, 2, 1, 1]
  else newOrders = Array<1 | 2 | 3>(n - 1).fill(1)
  let bonds = [...mol.bonds]
  if (k === 'benzene' && bond.order === 1 && !hasDouble(mol, A.id) && !hasDouble(mol, B.id) && bondOrderSum(mol, A.id) <= 2 && bondOrderSum(mol, B.id) <= 2) {
    bonds = bonds.map((b) => (b.id === bond.id ? { ...b, order: 2, stereo: null } : b))
  }
  for (let j = 1; j < n; j++) {
    const a = ids[j]
    const b = ids[(j + 1) % n]
    if (!bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) bonds.push({ id: uid('b'), a, b, order: newOrders[j - 1] ?? 1 })
  }
  return mergeCoincident({ ...mol, atoms, bonds, cip: undefined, ez: undefined }, 5, fresh)
}

/** Ring that includes an existing atom, pointing away from its neighbors
 *  (a ring on a chain end, or a spiro ring on a ring atom). */
export function attachRingAtAtom(mol: MolItem, atomId: string, kind: RingKind): MolItem {
  const A = atomById(mol, atomId)
  if (!A) return mol
  const k: RingKind = isChair(kind) ? 'c6' : kind
  const n = RING_SIZE[k]
  const nbs = neighbors(mol, atomId)
  let dirx = 0
  let diry = -1
  if (nbs.length) {
    dirx = -nbs.reduce((s, nb) => s + (nb.x - A.x), 0)
    diry = -nbs.reduce((s, nb) => s + (nb.y - A.y), 0)
    const l = Math.hypot(dirx, diry)
    if (l < 1e-6) {
      // e.g. a straight chain through the atom: go perpendicular
      const nb = nbs[0]
      const bx = nb.x - A.x
      const by = nb.y - A.y
      const bl = Math.hypot(bx, by) || 1
      dirx = -by / bl
      diry = bx / bl
    } else {
      dirx /= l
      diry /= l
    }
  }
  const R = BOND_PX / (2 * Math.sin(Math.PI / n))
  const C = { x: A.x + dirx * R, y: A.y + diry * R }
  const t0 = Math.atan2(A.y - C.y, A.x - C.x)
  const ids = [A.id]
  const atoms = [...mol.atoms]
  const fresh = new Set<string>()
  for (let j = 1; j < n; j++) {
    const t = t0 + (2 * Math.PI * j) / n
    const id = uid('a')
    atoms.push({ id, el: 'C', x: C.x + R * Math.cos(t), y: C.y + R * Math.sin(t), charge: 0 })
    ids.push(id)
    fresh.add(id)
  }
  let orders = ringOrders(k)
  if (k === 'benzene' && (hasDouble(mol, atomId) || bondOrderSum(mol, atomId) > 1)) orders = [1, 2, 1, 2, 1, 1]
  const bonds = [...mol.bonds]
  for (let j = 0; j < n; j++) bonds.push({ id: uid('b'), a: ids[j], b: ids[(j + 1) % n], order: orders[j] ?? 1 })
  return mergeCoincident({ ...mol, atoms, bonds, cip: undefined, ez: undefined }, 5, fresh)
}

// ---------- chains ----------
/** Zigzag chain points (not including the start) for a drag from start to end. */
export function chainPoints(start: Pt, end: Pt, prefer?: (p: Pt) => number): Pt[] {
  const dist = Math.hypot(end.x - start.x, end.y - start.y)
  const n = Math.max(1, Math.round(dist / (BOND_PX * Math.cos(Math.PI / 6))))
  const phi = snapAngle(angleTo(start, end), 15)
  const a = Math.PI / 6
  let sign = 1
  if (prefer) {
    const p1 = pointAt(start, phi + a)
    const p2 = pointAt(start, phi - a)
    sign = prefer(p1) >= prefer(p2) ? 1 : -1
  }
  const pts: Pt[] = []
  let cur = start
  for (let k = 0; k < n; k++) {
    const s = k % 2 === 0 ? sign : -sign
    cur = pointAt(cur, phi + s * a)
    pts.push(cur)
  }
  return pts
}

export function addChain(mol: MolItem | null, startAtomId: string | null, start: Pt, end: Pt): MolItem {
  let m: MolItem = mol ?? { kind: 'mol', id: uid('m'), atoms: [], bonds: [] }
  let prevId = startAtomId
  if (!prevId) {
    prevId = uid('a')
    m = { ...m, atoms: [...m.atoms, { id: prevId, el: 'C', x: start.x, y: start.y, charge: 0 }] }
  }
  const anchor = atomById(m, prevId)!
  const others = m.atoms.filter((a) => a.id !== prevId)
  const prefer = (p: Pt) => (others.length ? Math.min(...others.map((o) => Math.hypot(o.x - p.x, o.y - p.y))) : 0)
  const pts = chainPoints({ x: anchor.x, y: anchor.y }, end, prefer)
  const atoms = [...m.atoms]
  const bonds = [...m.bonds]
  const fresh = new Set<string>()
  for (const p of pts) {
    const id = uid('a')
    atoms.push({ id, el: 'C', x: p.x, y: p.y, charge: 0 })
    bonds.push({ id: uid('b'), a: prevId!, b: id, order: 1 })
    fresh.add(id)
    prevId = id
  }
  return mergeCoincident({ ...m, atoms, bonds, cip: undefined, ez: undefined }, 5, fresh)
}

// ---------- charges and symbols ----------
export type ChargeKind = 'plus' | 'minus' | 'dplus' | 'dminus' | 'radical'

export function setChargeKind(mol: MolItem, atomId: string, kind: 'plus' | 'minus'): MolItem {
  return {
    ...mol,
    atoms: mol.atoms.map((a) => {
      if (a.id !== atomId) return a
      if (kind === 'plus') return { ...a, charge: a.charge === 1 ? 0 : 1, h: undefined }
      return { ...a, charge: a.charge === -1 ? 0 : -1, h: undefined }
    }),
  }
}

/** Toggle δ+, δ− or a radical dot on an atom. δ+ and δ− replace each other. */
export function toggleSymbol(fig: Figure, target: Anchor, symbol: SymbolKind, role?: RoleKey | null): Figure {
  const key = JSON.stringify(target)
  const same = (m: Mark): m is SymbolMark => m.kind === 'symbol' && JSON.stringify(m.target) === key
  const existing = fig.marks.filter(same)
  const exact = existing.find((m) => m.symbol === symbol)
  if (exact) return { ...fig, marks: fig.marks.filter((m) => m !== exact) }
  const delta = existing.find((m) => m.symbol !== 'radical')
  if (symbol !== 'radical' && delta) return { ...fig, marks: fig.marks.map((m) => (m === delta ? { ...delta, symbol } : m)) }
  return { ...fig, marks: [...fig.marks, { kind: 'symbol', id: uid('k'), symbol, target, role: role ?? null }] }
}

// ---------- brackets ----------
export function newBracket(a: Pt, b: Pt, style: BracketStyle): BracketItem {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { kind: 'bracket', id: uid('br'), x, y, w: Math.max(24, Math.abs(b.x - a.x)), h: Math.max(24, Math.abs(b.y - a.y)), style }
}

export function bracketAround(mol: MolItem, style: BracketStyle): BracketItem {
  const b = bbox(mol, 16)
  return { kind: 'bracket', id: uid('br'), x: b.x, y: b.y, w: b.w, h: b.h, style }
}

// ---------- selection / clipboard ----------
export function itemBox(it: FigItem, textH = 20): { x: number; y: number; w: number; h: number } {
  switch (it.kind) {
    case 'mol':
      return bbox(it, 8)
    case 'text':
      return { x: it.x, y: it.y, w: it.w, h: textH }
    case 'arrow':
      return { x: Math.min(it.x1, it.x2), y: Math.min(it.y1, it.y2) - 4, w: Math.abs(it.x2 - it.x1), h: Math.abs(it.y2 - it.y1) + 8 }
    case 'plus':
      return { x: it.x - 8, y: it.y - 8, w: 16, h: 16 }
    case 'bracket':
    case 'image':
      return { x: it.x, y: it.y, w: it.w, h: it.h }
  }
}

export function itemsInRect(fig: Figure, r: { x: number; y: number; w: number; h: number }, textHeights: Record<string, number> = {}): string[] {
  const inside = (p: Pt) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
  return fig.items
    .filter((it) => {
      if (it.kind === 'mol') return it.atoms.some((a) => inside(a))
      const b = itemBox(it, textHeights[it.id])
      return b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y
    })
    .map((it) => it.id)
}

export function moveItemBy(it: FigItem, dx: number, dy: number): FigItem {
  switch (it.kind) {
    case 'mol':
      return { ...it, atoms: it.atoms.map((a) => ({ ...a, x: a.x + dx, y: a.y + dy })) }
    case 'text':
      return { ...it, x: it.x + dx, y: it.y + dy }
    case 'arrow':
      return { ...it, x1: it.x1 + dx, y1: it.y1 + dy, x2: it.x2 + dx, y2: it.y2 + dy }
    case 'plus':
    case 'bracket':
    case 'image':
      return { ...it, x: it.x + dx, y: it.y + dy }
  }
}

/** Deep copy with fresh IDs. Marks that live entirely inside the copied items come along. */
export function cloneItems(items: FigItem[], marks: Mark[], dx: number, dy: number): { items: FigItem[]; marks: Mark[] } {
  const molMap = new Map<string, string>()
  const atomMap = new Map<string, string>()
  const bondMap = new Map<string, string>()
  const itemMap = new Map<string, string>()
  const outItems = items.map((it) => {
    const moved = moveItemBy(it, dx, dy)
    if (moved.kind === 'mol') {
      const id = uid('m')
      molMap.set(it.id, id)
      itemMap.set(it.id, id)
      const atoms = moved.atoms.map((a) => {
        const nid = uid('a')
        atomMap.set(a.id, nid)
        return { ...a, id: nid }
      })
      const bonds = moved.bonds.map((b) => {
        const nid = uid('b')
        bondMap.set(b.id, nid)
        return { ...b, id: nid, a: atomMap.get(b.a)!, b: atomMap.get(b.b)! }
      })
      return { ...moved, id, atoms, bonds, cip: undefined, ez: undefined }
    }
    const nid = uid(moved.kind === 'text' ? 't' : moved.kind.slice(0, 2))
    itemMap.set(it.id, nid)
    return { ...moved, id: nid }
  })
  const markMap = new Map<string, string>()
  for (const mk of marks) markMap.set(mk.id, uid('k'))
  const mapAnchor = (a: Anchor): Anchor | null => {
    switch (a.t) {
      case 'atom':
        return molMap.has(a.mol) && atomMap.has(a.atom) ? { t: 'atom', mol: molMap.get(a.mol)!, atom: atomMap.get(a.atom)! } : null
      case 'lp':
        return molMap.has(a.mol) && atomMap.has(a.atom) ? { t: 'lp', mol: molMap.get(a.mol)!, atom: atomMap.get(a.atom)!, i: a.i } : null
      case 'bond':
        return molMap.has(a.mol) && bondMap.has(a.bond) ? { t: 'bond', mol: molMap.get(a.mol)!, bond: bondMap.get(a.bond)! } : null
      case 'item':
        return itemMap.has(a.item) ? { t: 'item', item: itemMap.get(a.item)! } : null
      case 'mark':
        return markMap.has(a.mark) ? { t: 'mark', mark: markMap.get(a.mark)! } : null
    }
  }
  const outMarks: Mark[] = []
  for (const mk of marks) {
    if (mk.kind === 'earrow') {
      const from = mapAnchor(mk.from)
      const to = mapAnchor(mk.to)
      if (from && to) outMarks.push({ ...mk, id: markMap.get(mk.id)!, from, to })
    } else {
      const target = mapAnchor(mk.target)
      if (target) outMarks.push({ ...mk, id: markMap.get(mk.id)!, target } as Mark)
    }
  }
  const finalItems = outItems.map((it) => {
    if (it.kind !== 'text' || !it.pointer) return it
    return { ...it, pointer: mapAnchor(it.pointer) }
  })
  return { items: finalItems, marks: outMarks }
}

// ---------- practice: compare drawn electron arrows with the answer ----------
/** A lone pair of an atom counts the same as the atom itself; any lone pair of the same atom matches. */
export function anchorsEquivalent(a: Anchor, b: Anchor): boolean {
  const atomOf = (x: Anchor) => (x.t === 'atom' || x.t === 'lp' ? `${x.mol}:${x.atom}` : null)
  if ((a.t === 'atom' || a.t === 'lp') && (b.t === 'atom' || b.t === 'lp')) return atomOf(a) === atomOf(b)
  if (a.t === 'bond' && b.t === 'bond') return a.mol === b.mol && a.bond === b.bond
  if (a.t === 'item' && b.t === 'item') return a.item === b.item
  if (a.t === 'mark' && b.t === 'mark') return a.mark === b.mark
  return false
}

export interface PracticeResult {
  verdict: Record<string, 'ok' | 'wrong'>
  missing: string[]
  correct: number
  total: number
}

export function checkArrows(answer: ArrowMark[], attempts: ArrowMark[]): PracticeResult {
  const used = new Set<string>()
  const verdict: Record<string, 'ok' | 'wrong'> = {}
  for (const at of attempts) {
    const hit = answer.find((an) => !used.has(an.id) && anchorsEquivalent(an.from, at.from) && anchorsEquivalent(an.to, at.to))
    if (hit) {
      used.add(hit.id)
      verdict[at.id] = 'ok'
    } else verdict[at.id] = 'wrong'
  }
  const missing = answer.filter((an) => !used.has(an.id)).map((an) => an.id)
  return { verdict, missing, correct: used.size, total: answer.length }
}
