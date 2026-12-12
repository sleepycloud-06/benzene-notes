// Reading chemistry drawings that were exported as SVG back into editable Benzene items.
// Built for RDKit's MolDraw2DSVG output (paths tagged class="bond-N atom-A atom-B", atom labels
// drawn as glyph outlines) plus what study pages usually draw on top of it: lone-pair dots,
// circled charges, curved electron arrows, reaction arrows with reagents, "+" signs, wedges,
// hashes, dashed partial bonds, brackets and captions.
// Anything that cannot be read with confidence returns null, and the caller keeps the picture.
import type { Anchor, ArrowItem, ArrowMark, Atom, Bond, BondStyle, BracketItem, FigItem, Mark, MolItem, PlusItem, SymbolMark, TextItem } from '../types'
import { BOND_PX, isElement, lonePairAngles, ruleH, uid } from '../chem/model'
import { GLYPH_ROWS } from './glyphs'

type P = { x: number; y: number }
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y)
const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export interface PanelStats {
  molecules: number
  atoms: number
  arrows: number
  earrows: number
}

export interface SvgPanel {
  items: FigItem[]
  marks: Mark[]
  /** Size of the panel in figure px (items are placed from 0,0). */
  w: number
  h: number
  stats: PanelStats
}

// ---------- SVG geometry ----------
export interface PathInfo {
  letters: string
  subs: P[][]
  pts: P[]
  ctrls: P[]
  closed: boolean
}

/** Absolute points of an SVG path (M L H V Q C A Z, absolute or relative). */
export function parsePath(d: string): PathInfo {
  const toks = d.match(/[A-Za-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) ?? []
  let i = 0
  let cmd = ''
  let letters = ''
  let closed = false
  let cur: P = { x: 0, y: 0 }
  let start: P = { x: 0, y: 0 }
  const subs: P[][] = []
  const ctrls: P[] = []
  let sub: P[] | null = null
  const isCmd = (t: string) => /^[A-Za-z]$/.test(t)
  const n = () => parseFloat(toks[i++])
  const push = (p: P) => {
    cur = p
    if (!sub) {
      sub = [p]
      subs.push(sub)
    } else sub.push(p)
  }
  while (i < toks.length) {
    if (isCmd(toks[i])) {
      cmd = toks[i++]
      letters += cmd.toUpperCase()
      if (cmd === 'Z' || cmd === 'z') {
        closed = true
        cur = start
        sub = null
      }
      continue
    }
    if (!cmd || cmd === 'Z' || cmd === 'z') {
      i++
      continue
    }
    const rel = cmd === cmd.toLowerCase()
    const abs = (x: number, y: number): P => (rel ? { x: cur.x + x, y: cur.y + y } : { x, y })
    switch (cmd.toUpperCase()) {
      case 'M': {
        const p = abs(n(), n())
        sub = [p]
        subs.push(sub)
        cur = p
        start = p
        cmd = rel ? 'l' : 'L'
        break
      }
      case 'L':
        push(abs(n(), n()))
        break
      case 'H': {
        const x = n()
        push({ x: rel ? cur.x + x : x, y: cur.y })
        break
      }
      case 'V': {
        const y = n()
        push({ x: cur.x, y: rel ? cur.y + y : y })
        break
      }
      case 'Q': {
        const c = abs(n(), n())
        const e = abs(n(), n())
        ctrls.push(c)
        push(e)
        break
      }
      case 'C': {
        const c1 = abs(n(), n())
        const c2 = abs(n(), n())
        const e = abs(n(), n())
        ctrls.push(c1, c2)
        push(e)
        break
      }
      case 'A': {
        i += 5
        push(abs(n(), n()))
        break
      }
      default:
        i++
    }
  }
  return { letters, subs, pts: subs.flat(), ctrls, closed }
}

function bounds(pts: P[]) {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const p of pts) {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }
}

function num(el: Element, name: string, fallback = 0): number {
  const v = parseFloat(el.getAttribute(name) ?? '')
  return Number.isFinite(v) ? v : fallback
}

/** fill / stroke from attributes or the style attribute. */
function paint(el: Element, prop: 'fill' | 'stroke'): string {
  const st = el.getAttribute('style') ?? ''
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(st)
  return (m ? m[1] : el.getAttribute(prop) ?? '').trim()
}

function strokeWidth(el: Element): number {
  const st = el.getAttribute('style') ?? ''
  const m = /stroke-width\s*:\s*([\d.]+)/.exec(st)
  return m ? parseFloat(m[1]) : num(el, 'stroke-width', 1)
}

const isNone = (c: string) => !c || c === 'none' || c === 'transparent'
/** Muted grays and the page background count as "not ink". */
const isMuted = (c: string) => /muted|#5a6475|#6a645a|#888|gray|grey/i.test(c)

// ---------- atom labels ----------
interface GlyphRef {
  ch: string
  relH: number
  pts: [number, number][]
}
let glyphTable: Map<string, GlyphRef[]> | null = null
function glyphs(): Map<string, GlyphRef[]> {
  if (glyphTable) return glyphTable
  glyphTable = new Map()
  for (const [ch, letters, relH, , pts] of GLYPH_ROWS) {
    const list = glyphTable.get(letters) ?? []
    list.push({ ch, relH, pts: pts.split(' ').map((s) => s.split(',').map(Number) as [number, number]) })
    glyphTable.set(letters, list)
  }
  return glyphTable
}

interface Glyph {
  ch: string | null
  box: ReturnType<typeof bounds>
}

function glyphOutline(d: string) {
  const nums = (d.match(/[-+]?(?:\d*\.\d+|\d+\.?)/g) ?? []).map(Number)
  const pts: P[] = []
  for (let k = 0; k + 1 < nums.length; k += 2) pts.push({ x: nums[k], y: nums[k + 1] })
  const letters = (d.match(/[A-Za-z]/g) ?? []).join('').toUpperCase()
  return { pts, letters, box: bounds(pts) }
}

function classifyGlyph(d: string, capH: number): Glyph {
  const { pts, letters, box } = glyphOutline(d)
  const h = box.h || 1
  const cands = (glyphs().get(letters) ?? []).filter((g) => g.pts.length === pts.length)
  let best: string | null = null
  let bestScore = Infinity
  for (const c of cands) {
    let s = 0
    for (let k = 0; k < pts.length; k++) s += Math.hypot((pts[k].x - box.x0) / h - c.pts[k][0], (pts[k].y - box.y0) / h - c.pts[k][1])
    const score = s / pts.length + 0.6 * Math.abs(h / capH - c.relH)
    if (score < bestScore) {
      bestScore = score
      best = c.ch
    }
  }
  return { ch: bestScore < 0.6 ? best : null, box }
}

export interface Label {
  el: string
  center: P
  charge: number
  hCount: number
}

/** "HO", "H3C", "Br", "NH2", "R′"… → the element at the atom (centered on its first letter). */
export function readLabel(gs: Glyph[], capH: number): Label | null {
  const sorted = [...gs].sort((a, b) => a.box.x0 - b.box.x0)
  type Tok = { sym: string; g: Glyph; count: number }
  const toks: Tok[] = []
  let charge = 0
  let prev: Glyph | null = null
  let digits = ''
  for (const g of sorted) {
    let ch = g.ch
    if (!ch) return null
    const small = g.box.h < capH * 0.8
    // a plain bar: I, the l of Cl, a prime, or a minus sign
    if (ch === 'I' || ch === 'l' || ch === "'" || ch === '-' || ch === '1') {
      if (g.box.w > g.box.h * 1.4) ch = '-'
      else if (g.box.h < capH * 0.5) ch = "'"
      else if (prev?.ch === 'C' && g.box.x0 - prev.box.x1 < capH * 0.5) ch = 'l'
      else if (small) ch = '1'
      else ch = 'I'
    }
    if ((ch === 'O' || ch === 'o') && small && prev) ch = '0'
    if (/^[0-9]$/.test(ch)) {
      digits += ch
      prev = g
      continue
    }
    if (digits) {
      if (toks.length) toks[toks.length - 1].count = parseInt(digits, 10)
      digits = ''
    }
    if (ch === '+' || ch === '-') {
      charge += ch === '+' ? 1 : -1
    } else if (/^[A-Z]$/.test(ch)) {
      toks.push({ sym: ch, g, count: 1 })
    } else if (/^[a-z]$/.test(ch)) {
      const last = toks[toks.length - 1]
      if (!last || last.sym.length !== 1 || !isElement(last.sym + ch)) return null
      last.sym += ch
    } else if (ch === "'") {
      const last = toks[toks.length - 1]
      if (!last) return null
      last.sym += '′'
    } else return null
    prev = g
  }
  if (digits && toks.length) {
    // a trailing number after a charge sign is a charge size ("2+"); otherwise an H count
    toks[toks.length - 1].count = parseInt(digits, 10)
  }
  if (!toks.length) return null
  const main = toks.find((t) => t.sym !== 'H') ?? toks[0]
  const hCount = toks.filter((t) => t !== main && t.sym === 'H').reduce((s, t) => s + t.count, 0)
  return { el: main.sym, center: { x: main.g.box.cx, y: main.g.box.cy }, charge, hCount }
}

// ---------- text ----------
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉', '+': '₊', '-': '₋', '−': '₋', a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', n: 'ₙ', R: 'ᵣ' }
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '+': '⁺', '-': '⁻', '−': '⁻', n: 'ⁿ', i: 'ⁱ', '•': '•', '·': '·' }
export const toSub = (s: string) => [...s].map((c) => SUB[c] ?? c).join('')
export const toSup = (s: string) => [...s].map((c) => SUP[c] ?? c).join('')

/** Text of an SVG <text>, with sub/superscript tspans turned into Unicode sub/superscripts. */
export function svgText(el: Element): string {
  let out = ''
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) out += n.textContent ?? ''
    else if (n.nodeType === 1) {
      const e = n as Element
      const shift = e.getAttribute('baseline-shift') ?? ''
      const dy = parseFloat(e.getAttribute('dy') ?? '0')
      const inner = svgText(e)
      if (shift === 'sub' || dy > 0) out += toSub(inner)
      else if (shift === 'super' || dy < 0) out += toSup(inner)
      else out += inner
    }
  })
  return out.replace(/\s+/g, ' ')
}

/** Rough width of a line of text in px (sans-serif). */
export function textWidth(s: string, fontSize: number): number {
  let w = 0
  for (const c of s) {
    if (/[ilIj.,:;'|!·′()[\]\s]/.test(c)) w += 0.3
    else if (/[mwMW]/.test(c)) w += 0.85
    else if (/[A-Z]/.test(c)) w += 0.66
    else if (/[0-9]/.test(c)) w += 0.56
    else if (/[₀-₉⁰-⁹₊₋⁺⁻ₐₑₒₓₙ]/.test(c)) w += 0.38
    else if (/\p{Script=Han}/u.test(c)) w += 1
    else w += 0.53
  }
  return w * fontSize
}

// ---------- the reader ----------
interface Seg {
  a: P
  b: P
  curved: boolean
  filled: boolean
  pts: P[]
}
interface RawBond {
  idx: number
  a: number
  b: number
  segs: Seg[]
}
interface LineEl {
  a: P
  b: P
  w: number
  dashed: boolean
  used?: boolean
}
interface Poly {
  pts: P[]
  color: string
  rel: boolean
}
interface Curve {
  p0: P
  c: P
  p1: P
  color: string
}
interface TextEl {
  x: number
  y: number
  text: string
  size: number
  anchor: string
  bold: boolean
  muted: boolean
  color: string
}

export interface ReadOptions {
  /** Largest width of the panel in figure px; wider drawings are scaled down. */
  maxWidth?: number
}

/** Read one RDKit-style SVG drawing. Returns null when it is not a structure drawing we can read. */
export function readChemSvg(svg: Element, opts: ReadOptions = {}): SvgPanel | null {
  const maxWidth = opts.maxWidth ?? 790
  const bondRaw = new Map<number, RawBond>()
  const glyphPaths = new Map<number, string[]>()
  const labelTexts = new Map<number, string>()
  const lines: LineEl[] = []
  const dots: { c: P; r: number }[] = []
  const rings: { c: P; r: number }[] = []
  const polys: Poly[] = []
  const curves: Curve[] = []
  const brackets: P[][] = []
  const texts: TextEl[] = []

  const all = svg.querySelectorAll('*')
  for (const el of Array.from(all)) {
    const tag = el.localName
    const cls = el.getAttribute('class') ?? ''
    const bm = /\bbond-(\d+)\s+atom-(\d+)\s+atom-(\d+)/.exec(cls)
    const am = /^\s*atom-(\d+)\s*$/.exec(cls)
    if (tag === 'path' && bm) {
      const info = parsePath(el.getAttribute('d') ?? '')
      if (!info.pts.length) continue
      const idx = +bm[1]
      const rb = bondRaw.get(idx) ?? { idx, a: +bm[2], b: +bm[3], segs: [] }
      rb.segs.push({ a: info.pts[0], b: info.pts[info.pts.length - 1], curved: info.ctrls.length > 0, filled: !isNone(paint(el, 'fill')) && info.closed, pts: info.pts })
      bondRaw.set(idx, rb)
      continue
    }
    if (am && tag === 'path') {
      const list = glyphPaths.get(+am[1]) ?? []
      list.push(el.getAttribute('d') ?? '')
      glyphPaths.set(+am[1], list)
      continue
    }
    if (am && tag === 'text') {
      labelTexts.set(+am[1], (labelTexts.get(+am[1]) ?? '') + svgText(el))
      continue
    }
    if (tag === 'line') {
      const dash = el.getAttribute('stroke-dasharray') ?? /stroke-dasharray\s*:\s*([^;]+)/.exec(el.getAttribute('style') ?? '')?.[1] ?? ''
      lines.push({ a: { x: num(el, 'x1'), y: num(el, 'y1') }, b: { x: num(el, 'x2'), y: num(el, 'y2') }, w: strokeWidth(el), dashed: !!dash && dash !== 'none' })
      continue
    }
    if (tag === 'circle') {
      const r = num(el, 'r')
      const c = { x: num(el, 'cx'), y: num(el, 'cy') }
      const fill = paint(el, 'fill')
      const stroke = paint(el, 'stroke')
      if (r <= 2.4 && !isNone(fill)) dots.push({ c, r })
      else if (r > 2.4 && r < 9 && !isNone(stroke)) rings.push({ c, r })
      continue
    }
    if (tag === 'text') {
      if (el.closest('text') !== el) continue
      const fill = paint(el, 'fill') || 'currentColor'
      texts.push({
        x: num(el, 'x'),
        y: num(el, 'y'),
        text: svgText(el).trim(),
        size: num(el, 'font-size', 12),
        anchor: el.getAttribute('text-anchor') ?? 'start',
        bold: /^(bold|[6-9]00)$/.test(el.getAttribute('font-weight') ?? ''),
        muted: isMuted(fill),
        color: fill,
      })
      continue
    }
    if (tag === 'path') {
      const d = el.getAttribute('d') ?? ''
      const info = parsePath(d)
      if (info.pts.length < 2) continue
      const fill = paint(el, 'fill')
      const stroke = paint(el, 'stroke')
      if (!isNone(fill) && info.closed && info.pts.length <= 5) {
        polys.push({ pts: info.pts, color: fill, rel: /[lhv]/.test(d) })
        continue
      }
      if (isNone(fill) && info.ctrls.length === 1 && info.letters.startsWith('MQ')) {
        curves.push({ p0: info.pts[0], c: info.ctrls[0], p1: info.pts[info.pts.length - 1], color: stroke })
        continue
      }
      if (isNone(fill) && info.pts.length === 4 && !info.ctrls.length && /H|V/.test(info.letters)) {
        brackets.push(info.pts)
        continue
      }
    }
  }

  if (!bondRaw.size && !glyphPaths.size && !labelTexts.size) return null

  // ---- labels ----
  const allGlyphs: { atom: number; d: string; h: number }[] = []
  for (const [atom, ds] of glyphPaths) for (const d of ds) allGlyphs.push({ atom, d, h: glyphOutline(d).box.h })
  const hs = allGlyphs.map((g) => g.h).sort((a, b) => a - b)
  const capH = hs.length ? hs[Math.min(hs.length - 1, Math.floor(hs.length * 0.75))] : 10
  const labels = new Map<number, Label>()
  for (const [atom, ds] of glyphPaths) {
    const lab = readLabel(
      ds.map((d) => classifyGlyph(d, capH)),
      capH,
    )
    if (!lab) return null
    labels.set(atom, lab)
  }
  for (const [atom, t] of labelTexts) {
    // older RDKit: labels are <text> elements; place the atom at the text's center later
    const m = /^(H\d*)?([A-Z][a-z]?′?)(H\d*)?([+-−]?)$/.exec(t.replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))))
    if (!m) return null
    const node = Array.from(all).find((e) => e.localName === 'text' && /^\s*atom-(\d+)\s*$/.exec(e.getAttribute('class') ?? '')?.[1] === String(atom))!
    labels.set(atom, { el: m[2], center: { x: num(node, 'x'), y: num(node, 'y') - num(node, 'font-size', 12) * 0.35 }, charge: m[4] ? (m[4] === '+' ? 1 : -1) : 0, hCount: 0 })
  }

  // ---- atom positions ----
  const atomIds = new Set<number>()
  for (const rb of bondRaw.values()) {
    atomIds.add(rb.a)
    atomIds.add(rb.b)
  }
  for (const a of labels.keys()) atomIds.add(a)
  const pos = new Map<number, P>()
  for (const [a, lab] of labels) pos.set(a, lab.center)
  for (const a of atomIds) {
    if (pos.has(a)) continue
    const exact: P[] = []
    const main: P[] = []
    const soft: P[] = []
    for (const rb of bondRaw.values()) {
      if (rb.a !== a && rb.b !== a) continue
      const end = (s: Seg) => (rb.a === a ? s.a : s.b)
      const segs = rb.segs.filter((s) => !s.filled)
      if (!segs.length) {
        // a filled wedge: its narrow end sits on the begin atom
        const w = rb.segs[0]
        if (w && rb.a === a) soft.push(narrowEnd(w.pts).tip)
        continue
      }
      if (segs.length === 1) {
        exact.push(end(segs[0]))
        continue
      }
      const lens = segs.map((s) => dist(s.a, s.b))
      const maxL = Math.max(...lens)
      const longest = segs.filter((_, k) => lens[k] >= maxL - 0.8)
      if (longest.length === 1) main.push(end(longest[0]))
      else if (segs.length === 3) {
        const ends = segs.map(end).sort((p, q) => p.x - q.x || p.y - q.y)
        main.push(ends[1])
      } else soft.push({ x: segs.reduce((s, g) => s + end(g).x, 0) / segs.length, y: segs.reduce((s, g) => s + end(g).y, 0) / segs.length })
    }
    const use = exact.length ? exact : main.length ? main : soft
    if (!use.length) return null
    pos.set(a, { x: use.reduce((s, p) => s + p.x, 0) / use.length, y: use.reduce((s, p) => s + p.y, 0) / use.length })
  }

  // ---- bonds from tagged paths ----
  type B = { a: number; b: number; order: 1 | 2 | 3; stereo: BondStyle | null }
  const bonds: B[] = []
  const lens: number[] = []
  for (const rb of bondRaw.values()) {
    const A = pos.get(rb.a)
    const Bp = pos.get(rb.b)
    if (!A || !Bp) return null
    const L = dist(A, Bp) || 1
    lens.push(L)
    const ux = (Bp.x - A.x) / L
    const uy = (Bp.y - A.y) / L
    const filled = rb.segs.find((s) => s.filled)
    if (filled) {
      const { tip } = narrowEnd(filled.pts)
      bonds.push(dist(tip, A) <= dist(tip, Bp) ? { a: rb.a, b: rb.b, order: 1, stereo: 'wedge' } : { a: rb.b, b: rb.a, order: 1, stereo: 'wedge' })
      continue
    }
    if (rb.segs.some((s) => s.curved)) {
      bonds.push({ a: rb.a, b: rb.b, order: 1, stereo: 'wavy' })
      continue
    }
    const shortSegs = rb.segs.filter((s) => dist(s.a, s.b) < L * 0.4)
    if (rb.segs.length >= 4 && shortSegs.length === rb.segs.length) {
      // RDKit's own hashed wedge: short strokes across the bond, narrow at the begin atom
      const near = rb.segs.reduce((m, s) => (dist(mid(s.a, s.b), A) < dist(mid(m.a, m.b), A) ? s : m))
      const far = rb.segs.reduce((m, s) => (dist(mid(s.a, s.b), A) > dist(mid(m.a, m.b), A) ? s : m))
      const narrowAtA = dist(near.a, near.b) <= dist(far.a, far.b)
      bonds.push(narrowAtA ? { a: rb.a, b: rb.b, order: 1, stereo: 'hash' } : { a: rb.b, b: rb.a, order: 1, stereo: 'hash' })
      continue
    }
    // count parallel lines (a bond split in two halves still counts once)
    const offs: number[] = []
    for (const s of rb.segs) {
      const m = mid(s.a, s.b)
      const off = (m.x - A.x) * -uy + (m.y - A.y) * ux
      if (!offs.some((o) => Math.abs(o - off) < 1.2)) offs.push(off)
    }
    bonds.push({ a: rb.a, b: rb.b, order: Math.min(3, Math.max(1, offs.length)) as 1 | 2 | 3, stereo: null })
  }
  lens.sort((a, b) => a - b)
  const bondLen = lens.length ? lens[Math.floor(lens.length / 2)] : capH * 2.8

  // atoms created on the fly (the far end of a drawn wedge with no label)
  let nextAtom = Math.max(-1, ...atomIds) + 1
  const elOf = new Map<number, string>()
  const showLabel = new Set<number>()
  for (const a of atomIds) {
    const lab = labels.get(a)
    elOf.set(a, lab ? lab.el : 'C')
    if (lab && lab.el === 'C') showLabel.add(a)
  }
  const nearestAtom = (p: P, maxD: number, except = -1): number | null => {
    let best: number | null = null
    let bd = maxD
    for (const [a, q] of pos) {
      if (a === except) continue
      const d = dist(p, q)
      if (d < bd) {
        bd = d
        best = a
      }
    }
    return best
  }
  /** The atom a stereo bond points at: just beyond its wide end, or a new carbon there. */
  const farAtom = (from: number, tip: P, end: P): number => {
    const L = dist(tip, end) || 1
    const ux = (end.x - tip.x) / L
    const uy = (end.y - tip.y) / L
    let best: number | null = null
    let bt = Infinity
    for (const [a, q] of pos) {
      if (a === from) continue
      const t = (q.x - tip.x) * ux + (q.y - tip.y) * uy
      const off = Math.abs((q.x - tip.x) * -uy + (q.y - tip.y) * ux)
      if (off < bondLen * 0.18 && t > L - bondLen * 0.25 && t < L + bondLen * 0.6 && t < bt) {
        bt = t
        best = a
      }
    }
    if (best !== null) return best
    const id = nextAtom++
    pos.set(id, end)
    elOf.set(id, 'C')
    return id
  }

  // ---- drawn wedges (filled triangles) ----
  for (const pl of polys) {
    if (pl.pts.length !== 3) continue
    const e = [dist(pl.pts[0], pl.pts[1]), dist(pl.pts[1], pl.pts[2]), dist(pl.pts[2], pl.pts[0])]
    if (Math.max(...e) < bondLen * 0.4) continue // a small arrowhead
    const { tip, end } = narrowEnd(pl.pts)
    const a = nearestAtom(tip, bondLen * 0.3)
    if (a === null) continue
    const b = farAtom(a, tip, end)
    bonds.push({ a, b, order: 1, stereo: 'wedge' })
    ;(pl as Poly & { used?: boolean }).used = true
  }

  // ---- circled charges (their strokes are not hashes) ----
  const charges = new Map<number, number>()
  for (const r of rings) {
    const inner = lines.filter((l) => !l.used && dist(l.a, r.c) <= r.r + 0.6 && dist(l.b, r.c) <= r.r + 0.6)
    if (!inner.length) continue
    inner.forEach((l) => (l.used = true))
    const sign = inner.length >= 2 ? 1 : -1
    const a = nearestAtom(r.c, bondLen * 0.75)
    if (a !== null) charges.set(a, (charges.get(a) ?? 0) + sign)
  }

  // ---- drawn hashed wedges (short parallel strokes) ----
  const shortLines = lines.filter((l) => !l.used && !l.dashed && dist(l.a, l.b) < bondLen * 0.36)
  const groups: LineEl[][] = []
  const seen = new Set<LineEl>()
  for (const l of shortLines) {
    if (seen.has(l)) continue
    const g: LineEl[] = [l]
    seen.add(l)
    for (let k = 0; k < g.length; k++) {
      const c = mid(g[k].a, g[k].b)
      for (const o of shortLines) {
        if (seen.has(o)) continue
        const oc = mid(o.a, o.b)
        const d1 = { x: g[k].b.x - g[k].a.x, y: g[k].b.y - g[k].a.y }
        const d2 = { x: o.b.x - o.a.x, y: o.b.y - o.a.y }
        const cross = Math.abs(d1.x * d2.y - d1.y * d2.x) / ((Math.hypot(d1.x, d1.y) || 1) * (Math.hypot(d2.x, d2.y) || 1))
        if (dist(c, oc) < bondLen * 0.17 && cross < 0.3) {
          g.push(o)
          seen.add(o)
        }
      }
    }
    if (g.length >= 3) groups.push(g)
  }
  for (const g of groups) {
    const centers = g.map((l) => ({ c: mid(l.a, l.b), len: dist(l.a, l.b) }))
    const shortest = centers.reduce((m, x) => (x.len < m.len ? x : m))
    const longest = centers.reduce((m, x) => (x.len > m.len ? x : m))
    const L = dist(shortest.c, longest.c) || 1
    const ux = (longest.c.x - shortest.c.x) / L
    const uy = (longest.c.y - shortest.c.y) / L
    const step = L / Math.max(1, g.length - 1)
    const tip = { x: shortest.c.x - ux * step, y: shortest.c.y - uy * step }
    const a = nearestAtom(tip, bondLen * 0.3)
    if (a === null) continue
    const b = farAtom(a, tip, longest.c)
    bonds.push({ a, b, order: 1, stereo: 'hash' })
    g.forEach((l) => (l.used = true))
  }

  // ---- dashed partial bonds ----
  for (const l of lines) {
    if (l.used || !l.dashed) continue
    const a = nearestAtom(l.a, bondLen * 0.6)
    const b = a === null ? null : nearestAtom(l.b, bondLen * 0.6, a)
    if (a === null || b === null) continue
    if (bonds.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))) continue
    bonds.push({ a, b, order: 1, stereo: 'dashed' })
    l.used = true
  }

  // ---- lone pairs and radicals ----
  const lpCount = new Map<number, number>()
  const lpCenters: { atom: number; c: P }[] = []
  const radicals: number[] = []
  const free = [...dots]
  const paired = new Set<number>()
  for (let k = 0; k < free.length; k++) {
    if (paired.has(k)) continue
    let best = -1
    let bd = bondLen * 0.32
    for (let j = 0; j < free.length; j++) {
      if (j === k || paired.has(j)) continue
      const d = dist(free[k].c, free[j].c)
      if (d < bd) {
        bd = d
        best = j
      }
    }
    if (best >= 0) {
      paired.add(k)
      paired.add(best)
      const c = mid(free[k].c, free[best].c)
      const a = nearestAtom(c, bondLen * 0.65)
      if (a !== null) {
        lpCount.set(a, (lpCount.get(a) ?? 0) + 1)
        lpCenters.push({ atom: a, c })
      }
    }
  }
  for (let k = 0; k < free.length; k++) {
    if (paired.has(k)) continue
    const a = nearestAtom(free[k].c, bondLen * 0.6)
    if (a !== null) radicals.push(a)
  }

  // ---- molecules (connected pieces) ----
  const parent = new Map<number, number>()
  const find = (x: number): number => {
    let r = x
    while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!
    return r
  }
  for (const a of pos.keys()) parent.set(a, a)
  for (const b of bonds) parent.set(find(b.a), find(b.b))

  // scale: bonds become BOND_PX long; very wide drawings are scaled to fit
  const vb = viewBox(svg)
  let s = BOND_PX / bondLen
  if (vb.w * s > maxWidth) s = maxWidth / vb.w
  const T = (p: P): P => ({ x: (p.x - vb.x) * s, y: (p.y - vb.y) * s })

  const molOf = new Map<number, MolItem>()
  const atomIdOf = new Map<number, string>()
  const items: FigItem[] = []
  const pieces = new Map<number, number[]>()
  for (const a of pos.keys()) {
    const r = find(a)
    pieces.set(r, [...(pieces.get(r) ?? []), a])
  }
  for (const members of pieces.values()) {
    const mol: MolItem = { kind: 'mol', id: uid('m'), atoms: [], bonds: [] }
    for (const a of members) {
      const p = T(pos.get(a)!)
      const id = uid('a')
      atomIdOf.set(a, id)
      const lab = labels.get(a)
      const atom: Atom = { id, el: elOf.get(a) ?? 'C', x: p.x, y: p.y, charge: (charges.get(a) ?? 0) + (lab?.charge ?? 0) }
      if (showLabel.has(a)) atom.showLabel = true
      if (lpCount.get(a)) atom.lp = lpCount.get(a)
      mol.atoms.push(atom)
      molOf.set(a, mol)
    }
    items.push(mol)
  }
  for (const b of bonds) {
    const m = molOf.get(b.a)!
    const bond: Bond = { id: uid('b'), a: atomIdOf.get(b.a)!, b: atomIdOf.get(b.b)!, order: b.order }
    if (b.stereo) bond.stereo = b.stereo
    m.bonds.push(bond)
  }
  for (const [a, lab] of labels) {
    const m = molOf.get(a)!
    const at = m.atoms.find((x) => x.id === atomIdOf.get(a))!
    // keep the hydrogens as drawn (exercises often leave charges out on purpose)
    if (glyphPaths.has(a) && lab.el !== 'H' && ruleH(m, at) !== lab.hCount) at.h = lab.hCount
    // label sides: keep "HO" on the left when the drawing had it there
    if (!lab.hCount) continue
    const gl = (glyphPaths.get(a) ?? []).map((d) => glyphOutline(d).box)
    if (gl.length) at.hLeft = Math.min(...gl.map((g) => g.x0)) < lab.center.x - capH * 0.6
  }

  const marks: Mark[] = []
  for (const a of radicals) {
    const m = molOf.get(a)!
    marks.push({ kind: 'symbol', id: uid('k'), symbol: 'radical', target: { t: 'atom', mol: m.id, atom: atomIdOf.get(a)! }, role: null } as SymbolMark)
  }

  // ---- anchors for electron arrows ----
  type Cand = { anchor: Anchor; p: P; kind: 'atom' | 'bond' | 'lp' }
  const cands: Cand[] = []
  for (const [a, p] of pos) {
    const m = molOf.get(a)!
    cands.push({ anchor: { t: 'atom', mol: m.id, atom: atomIdOf.get(a)! }, p, kind: 'atom' })
  }
  for (const b of bonds) {
    const m = molOf.get(b.a)!
    const bond = m.bonds.find((x) => (x.a === atomIdOf.get(b.a) && x.b === atomIdOf.get(b.b)) || (x.b === atomIdOf.get(b.a) && x.a === atomIdOf.get(b.b)))
    if (bond) cands.push({ anchor: { t: 'bond', mol: m.id, bond: bond.id }, p: mid(pos.get(b.a)!, pos.get(b.b)!), kind: 'bond' })
  }
  for (const lc of lpCenters) {
    const m = molOf.get(lc.atom)!
    const at = m.atoms.find((x) => x.id === atomIdOf.get(lc.atom))!
    // which of Benzene's lone-pair slots points the same way as the drawn pair
    const angs = lonePairAngles(m, at, at.lp ?? 1)
    const want = Math.atan2(-(lc.c.y - pos.get(lc.atom)!.y), lc.c.x - pos.get(lc.atom)!.x)
    let bi = 0
    let bd = Infinity
    angs.forEach((t, i) => {
      let d = Math.abs(t - want) % (2 * Math.PI)
      if (d > Math.PI) d = 2 * Math.PI - d
      if (d < bd) {
        bd = d
        bi = i
      }
    })
    cands.push({ anchor: { t: 'lp', mol: m.id, atom: at.id, i: bi }, p: lc.c, kind: 'lp' })
  }
  const nearestCand = (p: P, kinds: Cand['kind'][]): Cand | null => {
    let best: Cand | null = null
    let bd = Infinity
    for (const c of cands) {
      if (!kinds.includes(c.kind)) continue
      const d = dist(p, c.p) * (c.kind === 'lp' ? 0.8 : 1)
      if (d < bd) {
        bd = d
        best = c
      }
    }
    return best
  }

  let earrows = 0
  const arrowHeads = polys.filter((pl) => !(pl as Poly & { used?: boolean }).used && !pl.rel)
  for (const cv of curves) {
    const head = arrowHeads.find((h) => h.color === cv.color && h.pts.some((q) => dist(q, cv.p1) < 3))
    const tip = head ? head.pts[0] : cv.p1
    const from = nearestCand(cv.p0, ['lp', 'bond', 'atom'])
    const to = nearestCand(tip, ['atom', 'bond'])
    if (!from || !to || JSON.stringify(from.anchor) === JSON.stringify(to.anchor)) continue
    const p0 = from.p
    const p1 = to.p
    const len = dist(p0, p1) || 1
    const nx = -(p1.y - p0.y) / len
    const ny = (p1.x - p0.x) / len
    const m0 = mid(p0, p1)
    let bend = ((cv.c.x - m0.x) * nx + (cv.c.y - m0.y) * ny) / Math.max(len, 28 / s)
    bend = Math.max(-1.4, Math.min(1.4, bend))
    if (Math.abs(bend) < 0.12) bend = bend < 0 ? -0.2 : 0.2
    marks.push({ kind: 'earrow', id: uid('k'), role: 'electronFlow', from: from.anchor, to: to.anchor, head: head && head.pts.length === 3 ? 'half' : 'full', bend } as ArrowMark)
    earrows++
  }

  // ---- reaction arrows ----
  const heads = polys
    .filter((pl) => pl.rel || (!(pl as Poly & { used?: boolean }).used && pl.pts.length <= 4 && bounds(pl.pts).w < bondLen * 0.45 && bounds(pl.pts).h < bondLen * 0.45))
    .filter((pl) => !curves.some((cv) => cv.color === pl.color))
    .map((pl) => {
      const tip = pl.pts[0]
      const rest = pl.pts.slice(1)
      const c = { x: rest.reduce((s2, q) => s2 + q.x, 0) / rest.length, y: rest.reduce((s2, q) => s2 + q.y, 0) / rest.length }
      return { tip, dir: { x: tip.x - c.x, y: tip.y - c.y }, half: pl.pts.length === 3 }
    })
  const shafts = lines.filter((l) => !l.used && !l.dashed && dist(l.a, l.b) >= bondLen * 0.8)
  type Shaft = { l: LineEl; headA?: (typeof heads)[number]; headB?: (typeof heads)[number] }
  const sh: Shaft[] = shafts.map((l) => ({ l }))
  for (const h of heads) {
    let best: { s: Shaft; end: 'A' | 'B'; d: number } | null = null
    for (const s2 of sh) {
      for (const end of ['A', 'B'] as const) {
        const e = end === 'A' ? s2.l.a : s2.l.b
        const d = dist(e, h.tip)
        if (d < bondLen * 0.45 && (!best || d < best.d)) best = { s: s2, end, d }
      }
    }
    if (best) best.end === 'A' ? (best.s.headA = h) : (best.s.headB = h)
  }
  const arrows: ArrowItem[] = []
  const usedShaft = new Set<Shaft>()
  for (const s2 of sh) {
    if (usedShaft.has(s2) || (!s2.headA && !s2.headB)) continue
    const half = (s2.headA ?? s2.headB)!.half
    if (half) {
      // equilibrium: two parallel shafts with half heads at opposite ends
      const mate = sh.find((o) => o !== s2 && !usedShaft.has(o) && (o.headA ?? o.headB)?.half && parallelNear(o.l, s2.l, bondLen * 0.35))
      if (!mate) continue
      usedShaft.add(s2)
      usedShaft.add(mate)
      // along the pair's direction, from the tail of the upper half-arrow to its tip
      const pair = [s2, mate]
      const upper = pair.reduce((u, x) => ((x.l.a.y + x.l.b.y) / 2 < (u.l.a.y + u.l.b.y) / 2 ? x : u))
      const hd = (upper.headB ?? upper.headA)!
      const pts = pair.flatMap((x) => [x.l.a, x.l.b, (x.headA ?? x.headB)!.tip])
      // the shaft gives the direction; the upper half-head says which way it points
      const L = dist(upper.l.a, upper.l.b) || 1
      let ux = (upper.l.b.x - upper.l.a.x) / L
      let uy = (upper.l.b.y - upper.l.a.y) / L
      if (ux * hd.dir.x + uy * hd.dir.y < 0) {
        ux = -ux
        uy = -uy
      }
      const c = { x: pts.reduce((q, p) => q + p.x, 0) / pts.length, y: pts.reduce((q, p) => q + p.y, 0) / pts.length }
      const ts = pts.map((p) => (p.x - c.x) * ux + (p.y - c.y) * uy)
      const t0 = Math.min(...ts)
      const t1 = Math.max(...ts)
      arrows.push({ kind: 'arrow', id: uid('r'), ...xy(T({ x: c.x + ux * t0, y: c.y + uy * t0 }), T({ x: c.x + ux * t1, y: c.y + uy * t1 })), type: 'equilibrium' })
      continue
    }
    usedShaft.add(s2)
    if (s2.headA && s2.headB) {
      arrows.push({ kind: 'arrow', id: uid('r'), ...xy(T(s2.headA.tip), T(s2.headB.tip)), type: 'resonance' })
    } else if (s2.headB) arrows.push({ kind: 'arrow', id: uid('r'), ...xy(T(s2.l.a), T(s2.headB.tip)), type: 'forward' })
    else if (s2.headA) arrows.push({ kind: 'arrow', id: uid('r'), ...xy(T(s2.l.b), T(s2.headA.tip)), type: 'forward' })
  }

  // ---- brackets ----
  const sides = brackets.map((pts) => {
    const xs = pts.map((p) => p.x)
    const ys = pts.map((p) => p.y)
    const spine = (pts[1].x + pts[2].x) / 2
    return { left: spine < (pts[0].x + pts[3].x) / 2, spine, y0: Math.min(...ys), y1: Math.max(...ys), xs }
  })
  for (const L of sides.filter((x) => x.left)) {
    const R = sides.filter((x) => !x.left && x.spine > L.spine && x.y0 < L.y1 && x.y1 > L.y0).sort((p, q) => p.spine - q.spine)[0]
    if (!R) continue
    const tl = T({ x: L.spine, y: Math.min(L.y0, R.y0) })
    const br = T({ x: R.spine, y: Math.max(L.y1, R.y1) })
    const ts = texts.findIndex((t) => t.text === '‡' && Math.abs(t.x - R.spine) < bondLen && t.y < Math.min(L.y0, R.y0) + bondLen * 0.6)
    if (ts >= 0) texts.splice(ts, 1)
    items.push({ kind: 'bracket', id: uid('br'), x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y, style: ts >= 0 ? 'ts' : 'square' } as BracketItem)
  }

  // ---- texts: "+" signs, reagents on arrows, captions ----
  const aboveOf = new Map<ArrowItem, { y: number; t: string }[]>()
  const belowOf = new Map<ArrowItem, { y: number; t: string }[]>()
  for (const t of texts) {
    if (!t.text) continue
    const at = T({ x: t.x, y: t.y })
    if ((t.text === '+' || t.text === '⊕') && t.size >= 14) {
      items.push({ kind: 'plus', id: uid('p'), x: at.x, y: at.y - t.size * s * 0.36 } as PlusItem)
      continue
    }
    const tw = textWidth(t.text, t.size) * s
    const cx = t.anchor === 'middle' ? at.x : t.anchor === 'end' ? at.x - tw / 2 : at.x + tw / 2
    // reagents: ink-colored text centered over (or under) a horizontal arrow
    if (!t.muted) {
      const ar = arrows.find((a) => Math.abs(a.y2 - a.y1) < 4 && cx > Math.min(a.x1, a.x2) - 12 && cx < Math.max(a.x1, a.x2) + 12 && at.y < a.y1 && a.y1 - at.y < 40 * s)
      if (ar) {
        aboveOf.set(ar, [...(aboveOf.get(ar) ?? []), { y: at.y, t: t.bold ? `**${t.text}**` : t.text }])
        continue
      }
      const br = arrows.find((a) => Math.abs(a.y2 - a.y1) < 4 && cx > Math.min(a.x1, a.x2) - 12 && cx < Math.max(a.x1, a.x2) + 12 && at.y > a.y1 && at.y - a.y1 < 42 * s)
      if (br) {
        belowOf.set(br, [...(belowOf.get(br) ?? []), { y: at.y, t: t.bold ? `**${t.text}**` : t.text }])
        continue
      }
    }
    const style: TextItem['style'] = t.muted ? 'label' : 'note'
    const fs = style === 'label' ? 11.5 : 13
    const w = Math.max(24, Math.ceil(textWidth(t.text, fs) + 14))
    const blue = !t.muted && !/ink|#1b2230|#1e1d1b|#000|black|currentColor/i.test(t.color)
    items.push({
      kind: 'text',
      id: uid('t'),
      x: Math.round(cx - w / 2),
      y: Math.round(at.y - fs * 1.2 - 1),
      w,
      text: t.bold ? `**${t.text}**` : t.text,
      style,
      role: blue ? 'label' : null,
      pointer: null,
      align: 'center',
    } as TextItem)
  }
  for (const a of arrows) {
    const ab = aboveOf.get(a)
    const be = belowOf.get(a)
    if (ab) a.above = ab.sort((p, q) => p.y - q.y).map((x) => x.t).join('\n')
    if (be) a.below = be.sort((p, q) => p.y - q.y).map((x) => x.t).join('\n')
  }
  items.push(...arrows)

  const mols = items.filter((i) => i.kind === 'mol') as MolItem[]
  return {
    items,
    marks,
    w: Math.ceil(vb.w * s),
    h: Math.ceil(vb.h * s),
    stats: { molecules: mols.length, atoms: mols.reduce((n, m) => n + m.atoms.length, 0), arrows: arrows.length, earrows },
  }
}

function xy(a: P, b: P) {
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
}

function parallelNear(l1: LineEl, l2: LineEl, maxOff: number): boolean {
  const d1 = { x: l1.b.x - l1.a.x, y: l1.b.y - l1.a.y }
  const L1 = Math.hypot(d1.x, d1.y) || 1
  const d2 = { x: l2.b.x - l2.a.x, y: l2.b.y - l2.a.y }
  const L2 = Math.hypot(d2.x, d2.y) || 1
  if (Math.abs(d1.x * d2.y - d1.y * d2.x) / (L1 * L2) > 0.1) return false
  const m2 = mid(l2.a, l2.b)
  const off = Math.abs((m2.x - l1.a.x) * (-d1.y / L1) + (m2.y - l1.a.y) * (d1.x / L1))
  return off < maxOff && off > 0.5
}

/** Narrow vertex of a wedge triangle and the middle of its wide end. */
function narrowEnd(pts: P[]): { tip: P; end: P } {
  if (pts.length < 3) return { tip: pts[0], end: pts[pts.length - 1] }
  const tri = pts.slice(0, 3)
  let bestK = 0
  let bestLen = Infinity
  for (let k = 0; k < 3; k++) {
    const e = dist(tri[(k + 1) % 3], tri[(k + 2) % 3]) // edge opposite vertex k
    if (e < bestLen) {
      bestLen = e
      bestK = k
    }
  }
  return { tip: tri[bestK], end: mid(tri[(bestK + 1) % 3], tri[(bestK + 2) % 3]) }
}

export function viewBox(svg: Element): { x: number; y: number; w: number; h: number } {
  const vb = (svg.getAttribute('viewBox') ?? svg.getAttribute('viewbox') ?? '').trim().split(/[\s,]+/).map(Number)
  if (vb.length === 4 && vb.every((v) => Number.isFinite(v)) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] }
  return { x: 0, y: 0, w: num(svg, 'width', 300), h: num(svg, 'height', 150) }
}
