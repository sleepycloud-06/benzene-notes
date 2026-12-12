// Turning anchors ("lone pair 0 of atom O1", "bond C2-Br", "this arrow") into
// positions, and drawing curved electron arrows between them.
import type { Anchor, ArrowMark, Figure, MolItem, SymbolMark, TextItem } from '../types'
import { atomById, centroid, freeAngle, lonePairPosition, needsLabel } from '../chem/model'

export const FIG_W = 820
export const MARGIN_X = 600
export type Pt = { x: number; y: number }

export function findMol(fig: Figure, id: string): MolItem | undefined {
  const it = fig.items.find((i) => i.id === id)
  return it && it.kind === 'mol' ? it : undefined
}

export function sameAnchor(a?: Anchor | null, b?: Anchor | null): boolean {
  if (!a || !b || a.t !== b.t) return false
  switch (a.t) {
    case 'atom':
      return b.t === 'atom' && a.mol === b.mol && a.atom === b.atom
    case 'bond':
      return b.t === 'bond' && a.mol === b.mol && a.bond === b.bond
    case 'lp':
      return b.t === 'lp' && a.mol === b.mol && a.atom === b.atom && a.i === b.i
    case 'mark':
      return b.t === 'mark' && a.mark === b.mark
    case 'item':
      return b.t === 'item' && a.item === b.item
  }
}

export function itemCenter(fig: Figure, id: string, textHeights: Record<string, number> = {}): Pt | null {
  const it = fig.items.find((i) => i.id === id)
  if (!it) return null
  switch (it.kind) {
    case 'mol':
      return centroid(it)
    case 'text':
      return { x: it.x + it.w / 2, y: it.y + (textHeights[it.id] ?? 18) / 2 }
    case 'arrow':
      return { x: (it.x1 + it.x2) / 2, y: (it.y1 + it.y2) / 2 }
    case 'plus':
      return { x: it.x, y: it.y }
    case 'bracket':
    case 'image':
      return { x: it.x + it.w / 2, y: it.y + it.h / 2 }
  }
}

/** Where a δ+/δ−/radical symbol sits next to its atom. Symbols on one atom spread out. */
export function symbolPosition(fig: Figure, mk: SymbolMark): (Pt & { ang: number }) | null {
  if (mk.target.t !== 'atom') return null
  const t = mk.target
  const m = findMol(fig, t.mol)
  const at = m && atomById(m, t.atom)
  if (!m || !at) return null
  const before: number[] = []
  for (const other of fig.marks) {
    if (other === mk) break
    if (other.kind === 'symbol' && other.target.t === 'atom' && other.target.mol === t.mol && other.target.atom === t.atom) {
      const pos = symbolPosition(fig, other)
      if (pos) before.push(pos.ang)
    }
  }
  const ang = freeAngle(m, at, before)
  const r = needsLabel(m, at) ? (mk.symbol === 'radical' ? 11 : 14) : mk.symbol === 'radical' ? 7 : 12
  return { x: at.x + r * Math.cos(ang), y: at.y - r * Math.sin(ang), ang }
}

export function anchorPoint(fig: Figure, a: Anchor, textHeights: Record<string, number> = {}, depth = 0): Pt | null {
  if (depth > 4) return null
  switch (a.t) {
    case 'atom': {
      const m = findMol(fig, a.mol)
      const at = m && atomById(m, a.atom)
      return at ? { x: at.x, y: at.y } : null
    }
    case 'bond': {
      const m = findMol(fig, a.mol)
      const b = m?.bonds.find((x) => x.id === a.bond)
      const A = b && m && atomById(m, b.a)
      const B = b && m && atomById(m, b.b)
      return A && B ? { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 } : null
    }
    case 'lp': {
      const m = findMol(fig, a.mol)
      const at = m && atomById(m, a.atom)
      if (!m || !at || !at.lp || a.i >= at.lp) return null
      const p = lonePairPosition(m, at, a.i)
      return { x: p.x, y: p.y }
    }
    case 'mark': {
      const mk = fig.marks.find((x) => x.id === a.mark)
      if (!mk) return null
      if (mk.kind === 'symbol') {
        const p = symbolPosition(fig, mk)
        return p ? { x: p.x, y: p.y } : null
      }
      if (mk.kind !== 'earrow') return null
      return earrowGeometry(fig, mk, depth + 1)?.mid ?? null
    }
    case 'item':
      return itemCenter(fig, a.item, textHeights)
  }
}

function gapFor(fig: Figure, a: Anchor): number {
  if (a.t === 'atom') {
    const m = findMol(fig, a.mol)
    const at = m && atomById(m, a.atom)
    return m && at && needsLabel(m, at) ? 10 : 5
  }
  if (a.t === 'bond') return 3
  if (a.t === 'lp') return 4
  return 6
}

export interface CurveGeom {
  d: string
  head: string
  mid: Pt
  start: Pt
  end: Pt
  ctrl: Pt
}

export function curveBetween(p0: Pt, p1: Pt, bend: number, gapStart: number, gapEnd: number, half: boolean): CurveGeom {
  const dx = p1.x - p0.x
  const dy = p1.y - p0.y
  const len = Math.hypot(dx, dy) || 1
  const eff = Math.max(len, 28)
  const nx = -dy / len
  const ny = dx / len
  const ctrl = { x: (p0.x + p1.x) / 2 + nx * bend * eff, y: (p0.y + p1.y) / 2 + ny * bend * eff }
  // move the ends off their anchors along the curve's tangents
  const t0x = ctrl.x - p0.x
  const t0y = ctrl.y - p0.y
  const t0 = Math.hypot(t0x, t0y) || 1
  const start = { x: p0.x + (t0x / t0) * gapStart, y: p0.y + (t0y / t0) * gapStart }
  const t1x = p1.x - ctrl.x
  const t1y = p1.y - ctrl.y
  const t1 = Math.hypot(t1x, t1y) || 1
  const ux = t1x / t1
  const uy = t1y / t1
  const end = { x: p1.x - ux * gapEnd, y: p1.y - uy * gapEnd }
  const hl = 7.5
  const hw = 3.6
  const bx = end.x - ux * hl
  const by = end.y - uy * hl
  const px = -uy
  const py = ux
  const head = half
    ? `${end.x},${end.y} ${bx + px * hw * 1.2},${by + py * hw * 1.2} ${bx + ux * 1.5},${by + uy * 1.5}`
    : `${end.x},${end.y} ${bx + px * hw},${by + py * hw} ${bx - px * hw},${by - py * hw}`
  const lineEnd = { x: end.x - ux * hl * 0.6, y: end.y - uy * hl * 0.6 }
  const d = `M ${start.x} ${start.y} Q ${ctrl.x} ${ctrl.y} ${lineEnd.x} ${lineEnd.y}`
  const mid = {
    x: 0.25 * start.x + 0.5 * ctrl.x + 0.25 * end.x,
    y: 0.25 * start.y + 0.5 * ctrl.y + 0.25 * end.y,
  }
  return { d, head, mid, start, end, ctrl }
}

export function earrowGeometry(fig: Figure, mk: ArrowMark, depth = 0): CurveGeom | null {
  const p0 = anchorPoint(fig, mk.from, {}, depth)
  const p1 = anchorPoint(fig, mk.to, {}, depth)
  if (!p0 || !p1) return null
  return curveBetween(p0, p1, mk.bend, gapFor(fig, mk.from), gapFor(fig, mk.to), mk.head === 'half')
}

/** Bend the arc away from the molecule the arrow starts in. */
export function defaultBend(fig: Figure, from: Anchor, p0: Pt, p1: Pt): number {
  const molId = 'mol' in from ? from.mol : null
  const m = molId ? findMol(fig, molId) : undefined
  const c = m ? centroid(m) : { x: p0.x, y: p0.y + 50 }
  const dx = p1.x - p0.x
  const dy = p1.y - p0.y
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
  const side = (c.x - mid.x) * nx + (c.y - mid.y) * ny
  return side > 0 ? -0.42 : 0.42
}

/** Point on a box's edge, on the line from its center toward `target`. */
export function boxEdgePoint(box: { x: number; y: number; w: number; h: number }, target: Pt): Pt {
  const cx = box.x + box.w / 2
  const cy = box.y + box.h / 2
  const dx = target.x - cx
  const dy = target.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const sx = dx ? box.w / 2 / Math.abs(dx) : Infinity
  const sy = dy ? box.h / 2 / Math.abs(dy) : Infinity
  const s = Math.min(sx, sy)
  return { x: cx + dx * s, y: cy + dy * s }
}

export function textPointer(fig: Figure, t: TextItem, h: number): { from: Pt; to: Pt } | null {
  if (!t.pointer) return null
  const to = anchorPoint(fig, t.pointer, {})
  if (!to) return null
  const from = boxEdgePoint({ x: t.x, y: t.y, w: t.w, h }, to)
  return { from, to }
}

/** Remove marks whose anchors no longer exist; clear dangling text pointers. */
export function pruneFigure(fig: Figure): Figure {
  let marks = fig.marks
  for (let pass = 0; pass < 3; pass++) {
    const tmp: Figure = { ...fig, marks }
    marks = marks.filter((m) =>
      m.kind === 'earrow' ? anchorPoint(tmp, m.from) !== null && anchorPoint(tmp, m.to) !== null : anchorPoint(tmp, m.target) !== null,
    )
  }
  const tmp: Figure = { ...fig, marks }
  const items = fig.items
    .filter((it) => it.kind !== 'mol' || it.atoms.length > 0)
    .map((it) => (it.kind === 'text' && it.pointer && !anchorPoint(tmp, it.pointer) ? { ...it, pointer: null } : it))
  return { ...fig, marks, items }
}
