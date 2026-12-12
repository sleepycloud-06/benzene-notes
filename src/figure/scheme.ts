// Reaction schemes: reagents written above and below arrows, arrows that grow to fit them,
// "add a step" after a structure, tidying a scheme into a straight row, and reading
// reactions back out of a figure (reactants → reagents → products) for the reagent index.
// Pure functions (no React), so they are easy to test.
import type { ArrowItem, FigItem, Figure, MolItem, PlusItem, TextItem } from '../types'
import { bbox, uid } from '../chem/model'
import { itemBox, moveItemBy } from './edit'
import { textWidth } from '../import/svgChem'

export const LABEL_FONT = 12.5
const MIN_ARROW = 56
const GAP = 18
const FIG_W = 820

type Box = { x: number; y: number; w: number; h: number }

export function isHorizontal(a: ArrowItem): boolean {
  return Math.abs(a.x2 - a.x1) >= Math.abs(a.y2 - a.y1)
}

/** Text of a label without its markup, for measuring. */
export function labelPlain(s: string): string {
  return s
    .replace(/\$\\ce\{([^$]*)\}\$/g, (_, f: string) => f.replace(/[\^_{}]/g, '').replace(/\*/g, '·'))
    .replace(/\$([^$]*)\$/g, '$1')
    .replace(/\*\*/g, '')
}

/** Width in px of the widest line of an arrow label. */
export function labelWidth(s: string | undefined): number {
  if (!s) return 0
  return Math.max(...labelPlain(s).split('\n').map((l) => textWidth(l, LABEL_FONT))) + 6
}

export function labelLines(s: string | undefined): number {
  return s ? s.split('\n').length : 0
}

/** Where an arrow's label sits: centered above/below a horizontal arrow, right/left of a vertical one. */
export function labelAnchor(a: ArrowItem, side: 'above' | 'below'): { x: number; y: number; align: 'top' | 'bottom' | 'left' | 'right' } {
  const mx = (a.x1 + a.x2) / 2
  const my = (a.y1 + a.y2) / 2
  const pad = a.type === 'equilibrium' || a.type === 'retro' ? 7 : 4
  if (isHorizontal(a)) {
    const top = Math.min(a.y1, a.y2)
    const bottom = Math.max(a.y1, a.y2)
    return side === 'above' ? { x: mx, y: top - pad, align: 'bottom' } : { x: mx, y: bottom + pad, align: 'top' }
  }
  return side === 'above' ? { x: Math.max(a.x1, a.x2) + 8, y: my, align: 'left' } : { x: Math.min(a.x1, a.x2) - 8, y: my, align: 'right' }
}

/** Lengthen a horizontal arrow so its labels fit, pushing whatever follows it to the right. */
export function fitArrow(fig: Figure, id: string): Figure {
  const a = fig.items.find((i) => i.id === id)
  if (!a || a.kind !== 'arrow' || !isHorizontal(a)) return fig
  const need = Math.max(MIN_ARROW, labelWidth(a.above) + 22, labelWidth(a.below) + 22)
  const len = Math.abs(a.x2 - a.x1)
  if (len >= need - 0.5) return fig
  const delta = need - len
  const dir = a.x2 >= a.x1 ? 1 : -1
  const head = a.x2
  const band = { y0: Math.min(a.y1, a.y2) - 80, y1: Math.max(a.y1, a.y2) + 80 }
  const items = fig.items.map((it) => {
    if (it.id === id) return { ...a, x2: a.x2 + dir * delta }
    const b = itemBox(it)
    const after = dir > 0 ? b.x >= head - 4 : b.x + b.w <= head + 4
    const inBand = b.y < band.y1 && b.y + b.h > band.y0
    return after && inBand ? moveItemBy(it, dir * delta, 0) : it
  })
  return { ...fig, items }
}

function unionBox(items: FigItem[]): Box | null {
  if (!items.length) return null
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const it of items) {
    const b = it.kind === 'mol' ? bbox(it, 14) : itemBox(it)
    x0 = Math.min(x0, b.x)
    y0 = Math.min(y0, b.y)
    x1 = Math.max(x1, b.x + b.w)
    y1 = Math.max(y1, b.y + b.h)
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/** A new reaction arrow after the selected structures (on a new row when the page edge is near). */
export function addStep(fig: Figure, ids: string[]): { fig: Figure; arrowId: string } | null {
  const sel = fig.items.filter((i) => ids.includes(i.id))
  const box = unionBox(sel)
  if (!box) return null
  let x1 = box.x + box.w + 14
  let y = box.y + box.h / 2
  if (x1 + 80 + 60 > FIG_W - 8) {
    x1 = 36
    y = box.y + box.h + 64
  }
  const arrow: ArrowItem = { kind: 'arrow', id: uid('r'), x1, y1: y, x2: x1 + 80, y2: y, type: 'forward' }
  const height = Math.max(fig.height, Math.ceil((y + 72) / 24) * 24)
  return { fig: { ...fig, height, items: [...fig.items, arrow] }, arrowId: arrow.id }
}

const centerY = (it: FigItem): number => {
  if (it.kind === 'arrow') return (it.y1 + it.y2) / 2
  if (it.kind === 'plus') return it.y
  const b = it.kind === 'mol' ? bbox(it, 0) : itemBox(it)
  return b.y + b.h / 2
}

/** Line up a scheme: structures centered on one axis per row, evenly spaced, arrows sized to their labels.
 *  Captions under structures and reagent text boxes travel with what they belong to. */
export function tidyScheme(fig: Figure, ids?: string[], textHeights: Record<string, number> = {}): Figure {
  const pool = ids?.length ? fig.items.filter((i) => ids.includes(i.id)) : fig.items
  const members = pool.filter((i) => i.kind === 'mol' || i.kind === 'arrow' || i.kind === 'plus' || i.kind === 'image')
  if (members.length < 2) return fig
  // rows by vertical position
  const sorted = [...members].sort((a, b) => centerY(a) - centerY(b))
  const rows: FigItem[][] = []
  for (const it of sorted) {
    const row = rows[rows.length - 1]
    if (row && Math.abs(centerY(it) - centerY(row[0])) < 56) row.push(it)
    else rows.push([it])
  }
  const delta = new Map<string, { dx: number; dy: number }>()
  const next = new Map<string, FigItem>()
  for (const row of rows) {
    const structs = row.filter((i) => i.kind === 'mol' || i.kind === 'image')
    const ys = (structs.length ? structs : row).map(centerY).sort((a, b) => a - b)
    const axis = ys[Math.floor(ys.length / 2)]
    const ordered = [...row].sort((a, b) => itemBox(a).x - itemBox(b).x)
    let cursor = Math.min(...ordered.map((i) => (i.kind === 'mol' ? bbox(i, 14).x : itemBox(i).x)))
    for (const it of ordered) {
      if (it.kind === 'mol' || it.kind === 'image') {
        const b = it.kind === 'mol' ? bbox(it, 14) : itemBox(it)
        const dx = cursor - b.x
        const dy = axis - centerY(it)
        next.set(it.id, moveItemBy(it, dx, dy))
        delta.set(it.id, { dx, dy })
        cursor += b.w + GAP
      } else if (it.kind === 'arrow') {
        const len = Math.max(MIN_ARROW, labelWidth(it.above) + 22, labelWidth(it.below) + 22, Math.min(Math.abs(it.x2 - it.x1), 140))
        const dir = it.x2 >= it.x1 ? 1 : -1
        const x1 = cursor + 2
        const x2 = x1 + len
        const moved: ArrowItem = dir > 0 ? { ...it, x1, x2, y1: axis, y2: axis } : { ...it, x1: x2, x2: x1, y1: axis, y2: axis }
        next.set(it.id, moved)
        delta.set(it.id, { dx: (moved.x1 + moved.x2) / 2 - (it.x1 + it.x2) / 2, dy: axis - centerY(it) })
        cursor = x2 + GAP
      } else if (it.kind === 'plus') {
        const x = cursor + 8
        next.set(it.id, { ...it, x, y: axis })
        delta.set(it.id, { dx: x - it.x, dy: axis - it.y })
        cursor = x + 8 + GAP
      }
    }
  }
  // things that belong to a moved item: captions below a structure, reagent boxes by an arrow, brackets around one structure
  const owner = (t: FigItem): string | null => {
    if (t.kind === 'text') {
      const tb: Box = { x: t.x, y: t.y, w: t.w, h: textHeights[t.id] ?? 18 }
      const cx = tb.x + tb.w / 2
      for (const m of members) {
        if (m.kind === 'mol' || m.kind === 'image') {
          const b = m.kind === 'mol' ? bbox(m, 14) : itemBox(m)
          if (cx > b.x - 6 && cx < b.x + b.w + 6 && tb.y >= b.y + b.h - 18 && tb.y < b.y + b.h + 34) return m.id
        }
        if (m.kind === 'arrow' && isNearArrow(t, m, textHeights[t.id] ?? 18)) return m.id
      }
    }
    if (t.kind === 'bracket') {
      const inside = members.filter((m) => {
        const c = itemCenterOf(m)
        return c.x > t.x && c.x < t.x + t.w && c.y > t.y && c.y < t.y + t.h
      })
      if (inside.length === 1) return inside[0].id
    }
    return null
  }
  const items = fig.items.map((it) => {
    const moved = next.get(it.id)
    if (moved) return moved
    if (members.some((m) => m.id === it.id)) return it
    const o = owner(it)
    const d = o ? delta.get(o) : undefined
    return d ? moveItemBy(it, d.dx, d.dy) : it
  })
  return { ...fig, items }
}

function itemCenterOf(it: FigItem): { x: number; y: number } {
  const b = it.kind === 'mol' ? bbox(it, 0) : itemBox(it)
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 }
}

/** A text box sitting just above or below the middle part of an arrow (an old-style reagent label). */
export function isNearArrow(t: TextItem, a: ArrowItem, h = 18): boolean {
  if (!isHorizontal(a)) return false
  const cx = t.x + t.w / 2
  const lo = Math.min(a.x1, a.x2) - 12
  const hi = Math.max(a.x1, a.x2) + 12
  if (cx < lo || cx > hi) return false
  const y = (a.y1 + a.y2) / 2
  const above = t.y + h <= y + 4 && y - (t.y + h) < 22
  const below = t.y >= y - 4 && t.y - y < 22
  return above || below
}

// ---------- reading reactions ----------
export interface Reaction {
  arrow: ArrowItem
  reactants: MolItem[]
  products: MolItem[]
  /** Text above and below the arrow, including old-style reagent text boxes next to it. */
  above: string
  below: string
}

/** Every reaction arrow in a figure with what goes in and what comes out. */
export function reactionsIn(fig: Figure): Reaction[] {
  const mols = fig.items.filter((i): i is MolItem => i.kind === 'mol' && i.atoms.length > 0)
  const pluses = fig.items.filter((i): i is PlusItem => i.kind === 'plus')
  const texts = fig.items.filter((i): i is TextItem => i.kind === 'text')
  const out: Reaction[] = []
  for (const a of fig.items) {
    if (a.kind !== 'arrow' || a.type === 'resonance') continue
    const L = Math.hypot(a.x2 - a.x1, a.y2 - a.y1) || 1
    const ux = (a.x2 - a.x1) / L
    const uy = (a.y2 - a.y1) / L
    const proj = (p: { x: number; y: number }) => ({ t: (p.x - a.x1) * ux + (p.y - a.y1) * uy, off: Math.abs((p.x - a.x1) * -uy + (p.y - a.y1) * ux) })
    const side = (behind: boolean): MolItem[] => {
      const cands = mols
        .map((m) => {
          const b = bbox(m, 0)
          const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
          const near = behind ? { x: b.x + b.w, y: c.y } : { x: b.x, y: c.y }
          return { m, c: proj(c), edge: proj(near), half: Math.max(b.h, b.w) / 2 }
        })
        .filter((x) => (behind ? x.c.t < 0 : x.c.t > L) && x.c.off < Math.max(46, x.half + 26))
        .sort((p, q) => (behind ? q.c.t - p.c.t : p.c.t - q.c.t))
      if (!cands.length) return []
      const first = cands[0]
      const gap = behind ? -first.edge.t : first.edge.t - L
      if (gap > 150) return []
      const group = [first]
      // more structures joined by "+" signs
      for (let k = 1; k < cands.length; k++) {
        const prev = group[group.length - 1]
        const lo = Math.min(prev.c.t, cands[k].c.t)
        const hi = Math.max(prev.c.t, cands[k].c.t)
        const plus = pluses.some((p) => {
          const q = proj({ x: p.x, y: p.y })
          return q.t > lo && q.t < hi && q.off < 50
        })
        if (!plus) break
        group.push(cands[k])
      }
      return group.map((g) => g.m)
    }
    const my = (a.y1 + a.y2) / 2
    const extraAbove: string[] = []
    const extraBelow: string[] = []
    for (const t of texts) {
      if (t.style !== 'reagent' || !isNearArrow(t, a)) continue
      ;(t.y + 9 < my ? extraAbove : extraBelow).push(t.text)
    }
    out.push({
      arrow: a,
      reactants: side(true),
      products: side(false),
      above: [a.above ?? '', ...extraAbove].filter(Boolean).join('\n'),
      below: [a.below ?? '', ...extraBelow].filter(Boolean).join('\n'),
    })
  }
  return out
}
