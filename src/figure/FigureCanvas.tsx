// The figure canvas: a free-form chemistry area inside the page.
// Molecules are data; marks (role colors, electron arrows, δ symbols) and text boxes point at
// atoms, bonds and lone pairs by ID, so they follow the structure when it moves.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { Anchor, ArrowItem, ArrowMark, BracketItem, BracketStyle, ColorMark, FigItem, Figure, Mark, MolItem, TextItem, TextStyle } from '../types'
import { useStore } from '../store'
import MoleculeView, { type TargetRef } from '../chem/MoleculeView'
import {
  ELEMENT_KEYS,
  angleTo,
  atomById,
  autoLonePairs,
  bbox,
  centroid,
  chargeText,
  deleteAtom,
  formula,
  newBondPosition,
  structureKey,
  toMolblock,
  translateMol,
  uid,
} from '../chem/model'
import { cleanUp, molFromMolfile, molInfo, smilesToMol, type MolInfo } from '../chem/rdkit'
import { FIG_W, MARGIN_X, anchorPoint, curveBetween, defaultBend, earrowGeometry, findMol, pruneFigure, sameAnchor, symbolPosition, textPointer, type Pt } from './geometry'
import * as E from './edit'
import { TOOL_HINTS, ToolPalette } from './FigureToolbar'
import { useTools, type ToolId } from './toolStore'
import { TextBox } from './TextBox'
import { ArrowShape, BracketShape, SymbolShape } from './shapes'
import { InsertMoleculeDialog } from '../ui/InsertMolecule'
import { download } from '../persist'
import { renderInline } from '../ui/richText'
import { addStep, fitArrow, isHorizontal, labelAnchor, tidyScheme } from './scheme'

/** Reagents above / conditions below a reaction arrow (rendered as HTML so formulas typeset). */
function ArrowLabels({ it, selected }: { it: ArrowItem; selected: boolean }) {
  const out: React.ReactNode[] = []
  for (const side of ['above', 'below'] as const) {
    const text = it[side]
    if (!text) continue
    const a = labelAnchor(it, side)
    out.push(
      <div
        key={side}
        className={`alabel alabel-${a.align}${selected ? ' sel' : ''}`}
        style={{ left: a.x, top: a.y }}
        data-hit="item"
        data-item={it.id}
        data-side={side}
        dangerouslySetInnerHTML={{ __html: renderInline(text) }}
      />,
    )
  }
  return <>{out}</>
}

/** A one-line field that grows; Enter saves, Shift+Enter adds a line (a new step), Esc cancels. */
function LabelField({ value, placeholder, focus, onCommit }: { value?: string; placeholder: string; focus: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value ?? '')
  const ref = useRef<HTMLTextAreaElement>(null)
  const skip = useRef(false)
  useEffect(() => setV(value ?? ''), [value])
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [v])
  useEffect(() => {
    if (focus) ref.current?.focus()
  }, [focus])
  return (
    <textarea
      ref={ref}
      className="ctx-field"
      rows={1}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          ;(e.target as HTMLTextAreaElement).blur()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          skip.current = true
          setV(value ?? '')
          ;(e.target as HTMLTextAreaElement).blur()
        }
      }}
      onBlur={() => {
        if (skip.current) {
          skip.current = false
          return
        }
        if (v !== (value ?? '')) onCommit(v)
      }}
    />
  )
}

type Hit =
  | { kind: 'atom'; mol: string; atom: string }
  | { kind: 'bond'; mol: string; bond: string }
  | { kind: 'lp'; mol: string; atom: string; i: number }
  | { kind: 'item'; item: string }
  | { kind: 'arrowEnd'; item: string; end: 1 | 2 }
  | { kind: 'bracketResize'; item: string }
  | { kind: 'imageResize'; item: string }
  | { kind: 'mark'; mark: string }

interface Sel {
  items: string[]
  mark: string | null
}
const NOSEL: Sel = { items: [], mark: null }

type Drag =
  | { type: 'move'; ids: string[]; clicked: string; shift: boolean; sx: number; sy: number; origs: FigItem[]; moved: boolean; pointerId: number }
  | { type: 'marquee'; sx: number; sy: number; x: number; y: number; base: string[] }
  | { type: 'arrowEnd'; id: string; end: 1 | 2; moved: boolean }
  | { type: 'newArrow'; sx: number; sy: number; x: number; y: number }
  | { type: 'bond'; mol: string | null; atom: string | null; sx: number; sy: number; x: number; y: number; moved: boolean }
  | { type: 'chain'; mol: string | null; atom: string | null; sx: number; sy: number; x: number; y: number; moved: boolean }
  | { type: 'bracket'; sx: number; sy: number; x: number; y: number }
  | { type: 'bracketResize'; id: string; moved: boolean }
  | { type: 'imageResize'; id: string; ratio: number; moved: boolean }
  | { type: 'erase'; started: boolean }
  | { type: 'moveAtom'; mol: string; atom: string; moved: boolean }
  | { type: 'resizeText'; id: string; side: 'l' | 'r'; sx: number; orig: TextItem; moved: boolean }
  | { type: 'pointerText'; id: string; x: number; y: number }
  | { type: 'figHeight'; sy: number; orig: number; moved: boolean }

interface Practice {
  attempts: ArrowMark[]
  result: E.PracticeResult | null
  reveal: boolean
}

/** One clipboard for all figures (copy in one figure, paste in another). */
let clipboard: { items: FigItem[]; marks: Mark[]; text: string; pastes: number } | null = null

function hitFrom(el: Element | null): Hit | null {
  const h = el?.closest?.('[data-hit]') as HTMLElement | null
  if (!h) return null
  const d = h.dataset
  switch (d.hit) {
    case 'atom':
      return { kind: 'atom', mol: d.mol!, atom: d.atom! }
    case 'bond':
      return { kind: 'bond', mol: d.mol!, bond: d.bond! }
    case 'lp':
      return { kind: 'lp', mol: d.mol!, atom: d.atom!, i: Number(d.i) }
    case 'item':
      return { kind: 'item', item: d.item! }
    case 'arrowEnd':
      return { kind: 'arrowEnd', item: d.item!, end: d.end === '2' ? 2 : 1 }
    case 'bracketResize':
      return { kind: 'bracketResize', item: d.item! }
    case 'imageResize':
      return { kind: 'imageResize', item: d.item! }
    case 'mark':
      return { kind: 'mark', mark: d.mark! }
  }
  return null
}

function sameHit(a: Hit | null, b: Hit | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function anchorOf(h: Hit | null): Anchor | null {
  if (!h) return null
  switch (h.kind) {
    case 'atom':
      return { t: 'atom', mol: h.mol, atom: h.atom }
    case 'bond':
      return { t: 'bond', mol: h.mol, bond: h.bond }
    case 'lp':
      return { t: 'lp', mol: h.mol, atom: h.atom, i: h.i }
    case 'mark':
      return { t: 'mark', mark: h.mark }
    case 'item':
    case 'arrowEnd':
    case 'bracketResize':
    case 'imageResize':
      return { t: 'item', item: h.item }
  }
}

/** The figure after erasing whatever `h` points at. */
function eraseFig(f: Figure, h: Hit | null): Figure {
  if (!h) return f
  switch (h.kind) {
    case 'atom':
      return E.updateMol(f, h.mol, (m) => deleteAtom(m, h.atom))
    case 'bond':
      return E.updateMol(f, h.mol, (m) => ({ ...m, bonds: m.bonds.filter((b) => b.id !== h.bond) }))
    case 'lp':
      return E.updateMol(f, h.mol, (m) => ({ ...m, atoms: m.atoms.map((a) => (a.id === h.atom ? { ...a, lp: a.lp && a.lp > 1 ? a.lp - 1 : undefined } : a)) }))
    case 'mark':
      return { ...f, marks: f.marks.filter((m) => m.id !== h.mark) }
    default:
      return { ...f, items: f.items.filter((it) => it.id !== h.item) }
  }
}

const OK_COLOR = '#2f9e44'
const WRONG_COLOR = '#e03131'

interface Props {
  pageId: string
  figureId: string
  onDelete: () => void
}

export function FigureCanvas({ pageId, figureId, onDelete }: Props) {
  const fig = useStore((s) => s.notebook?.pages.find((p) => p.id === pageId)?.figures[figureId])
  const legend = useStore((s) => s.notebook?.legend ?? [])
  const hideMarks = useStore((s) => s.ui.hideMarks)
  const activeFigure = useStore((s) => s.ui.activeFigure)
  const focusReq = useStore((s) => s.ui.focusFigure)
  const setFigureStore = useStore((s) => s.setFigure)
  const setUI = useStore((s) => s.setUI)
  const tools = useTools()
  const tool = tools.tool

  const [sel, setSel] = useState<Sel>(NOSEL)
  const [hover, setHover] = useState<Hit | null>(null)
  const [ghostPt, setGhostPt] = useState<Pt | null>(null)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [pending, setPendingState] = useState<{ from: Anchor; x: number; y: number } | null>(null)
  const pendingRef = useRef<{ from: Anchor; x: number; y: number } | null>(null)
  const setPending = (p: { from: Anchor; x: number; y: number } | null) => {
    pendingRef.current = p
    setPendingState(p)
  }
  const [dialog, setDialog] = useState<null | 'insert' | 'replace'>(null)
  const [textHeights, setTextHeights] = useState<Record<string, number>>({})
  const [info, setInfo] = useState<{ key: string; data: MolInfo } | null>(null)
  const [practice, setPractice] = useState<Practice | null>(null)
  /** Which arrow label field to focus (after drawing an arrow or double-clicking one). */
  const [editLabel, setEditLabel] = useState<{ id: string; side: 'above' | 'below'; n: number } | null>(null)
  const [, force] = useState(0)
  const [, setHist] = useState(0)

  const figRef = useRef<Figure | undefined>(fig)
  figRef.current = fig
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const hoverRef = useRef<Hit | null>(null)
  const lastPoint = useRef<Pt | null>(null)
  const undoRef = useRef<Figure[]>([])
  const redoRef = useRef<Figure[]>([])
  const pasteHandled = useRef(false)

  const roleColor = (r?: string | null) => (r ? legend.find((x) => x.key === r)?.color : undefined)

  const showMarks = !hideMarks && !practice
  const colorMap = useMemo(() => {
    const m = new Map<string, string>()
    if (!fig || !showMarks) return m
    for (const mk of fig.marks) {
      if (mk.kind !== 'color') continue
      const c = roleColor(mk.role)
      if (!c) continue
      const t = mk.target
      if (t.t === 'atom') m.set(`a:${t.mol}:${t.atom}`, c)
      else if (t.t === 'bond') m.set(`b:${t.mol}:${t.bond}`, c)
      else if (t.t === 'lp') m.set(`l:${t.mol}:${t.atom}:${t.i}`, c)
    }
    return m
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fig?.marks, showMarks, legend])

  const selItems = fig ? sel.items.filter((id) => fig.items.some((i) => i.id === id)) : []
  const selMol = selItems.length === 1 && fig ? findMol(fig, selItems[0]) : undefined
  const selKey = selMol ? structureKey(selMol) : ''

  useEffect(() => {
    if (!selMol) return
    let alive = true
    molInfo(selMol)
      .then((d) => alive && setInfo({ key: selKey, data: d }))
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey])

  useEffect(() => {
    if (!selMol || !info || info.key !== selKey || !selMol.showCIP) return
    const same = JSON.stringify(selMol.cip ?? {}) === JSON.stringify(info.data.cip) && JSON.stringify(selMol.ez ?? {}) === JSON.stringify(info.data.ez)
    if (!same) {
      const f = figRef.current
      if (f) setFig(E.updateMol(f, selMol.id, (m) => ({ ...m, cip: info.data.cip, ez: info.data.ez })))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info, selKey, selMol?.showCIP])

  // a search result asked to show this figure
  useEffect(() => {
    if (focusReq !== figureId) return
    rootRef.current?.scrollIntoView?.({ block: 'center' })
    setUI({ activeFigure: figureId, focusFigure: null })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusReq])

  if (!fig) {
    return (
      <div className="fig-missing">
        This figure's data is missing.{' '}
        <button className="btn" onClick={() => setFigureStore(pageId, { id: figureId, height: 192, items: [], marks: [] })}>
          Create an empty figure
        </button>
      </div>
    )
  }

  // ---------- state helpers ----------
  function setFig(next: Figure) {
    figRef.current = next
    setFigureStore(pageId, next)
  }
  function commit(next: Figure, prune = true) {
    const cur = figRef.current
    if (cur) {
      undoRef.current.push(cur)
      if (undoRef.current.length > 200) undoRef.current.shift()
      redoRef.current = []
    }
    setFig(prune ? pruneFigure(next) : next)
    setHist((h) => h + 1)
  }
  function beginLive() {
    const cur = figRef.current
    if (cur) {
      undoRef.current.push(cur)
      redoRef.current = []
      setHist((h) => h + 1)
    }
  }
  function live(next: Figure) {
    setFig(next)
  }
  function undo() {
    if (practice) {
      setPractice({ ...practice, attempts: practice.attempts.slice(0, -1), result: null })
      return
    }
    const prev = undoRef.current.pop()
    const cur = figRef.current
    if (!prev || !cur) return
    redoRef.current.push(cur)
    setFig(prev)
    setHist((h) => h + 1)
  }
  function redo() {
    const next = redoRef.current.pop()
    const cur = figRef.current
    if (!next || !cur) return
    undoRef.current.push(cur)
    setFig(next)
    setHist((h) => h + 1)
  }
  const snap = tools.snap
  const snapV = (v: number) => (snap ? Math.round(v / 12) * 12 : v)
  const snapPt = (p: Pt) => ({ x: snapV(p.x), y: snapV(p.y) })
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvasRef.current!.getBoundingClientRect()
    // works when the page is zoomed: convert screen px back to figure coordinates
    const sx = r.width ? FIG_W / r.width : 1
    const sy = r.height ? (figRef.current?.height ?? r.height) / r.height : sx
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy }
  }
  const cur = () => figRef.current!
  const select = (items: string[], mark: string | null = null) => setSel({ items, mark })

  // ---------- chemistry edits ----------
  function toggleColor(target: Anchor) {
    const f = cur()
    const role = tools.role
    const ex = f.marks.find((m) => m.kind === 'color' && sameAnchor(m.target, target)) as ColorMark | undefined
    let marks: Mark[]
    if (ex && ex.role === role) marks = f.marks.filter((m) => m !== ex)
    else if (ex) marks = f.marks.map((m) => (m === ex ? { ...ex, role } : m))
    else marks = [...f.marks, { kind: 'color', id: uid('k'), role, target }]
    commit({ ...f, marks })
  }
  function editMol(molId: string, fn: (m: MolItem) => MolItem) {
    commit(E.updateMol(cur(), molId, fn))
  }
  function cycleLonePairs(molId: string, atomId: string) {
    editMol(molId, (m) => ({
      ...m,
      atoms: m.atoms.map((a) =>
        a.id === atomId ? { ...a, lp: a.lp === undefined ? Math.max(1, autoLonePairs(m, a)) : a.lp >= 4 ? undefined : a.lp + 1 } : a,
      ),
    }))
  }
  function changeCharge(molId: string, atomId: string, delta: number) {
    editMol(molId, (m) => ({
      ...m,
      atoms: m.atoms.map((a) => (a.id === atomId ? { ...a, charge: Math.max(-3, Math.min(3, a.charge + delta)), h: undefined } : a)),
    }))
  }
  function setElement(molId: string, atomId: string, el: string) {
    editMol(molId, (m) => ({ ...m, atoms: m.atoms.map((a) => (a.id === atomId ? { ...a, el, h: undefined, showLabel: undefined } : a)), cip: undefined, ez: undefined }))
  }
  function setBondKind(molId: string, bondId: string, kind: E.BondKind, cycle = true) {
    editMol(molId, (m) => {
      if (cycle) return E.applyBondKind(m, bondId, kind)
      return { ...m, bonds: m.bonds.map((b) => (b.id === bondId ? { ...b, ...E.bondProps(kind) } : b)) }
    })
  }
  /** Bond between two atoms, merging their molecules if needed. */
  function connectAtoms(molA: string, atomA: string, molB: string, atomB: string, kind: E.BondKind) {
    let f = cur()
    if (molA !== molB) f = E.mergeMols(f, molA, molB)
    commit(E.updateMol(f, molA, (m) => E.connect(m, atomA, atomB, kind)))
  }
  function deleteItems(ids: string[]) {
    const f = cur()
    commit({ ...f, items: f.items.filter((it) => !ids.includes(it.id)) })
    setSel(NOSEL)
  }
  function deleteMark(id: string) {
    const f = cur()
    commit({ ...f, marks: f.marks.filter((m) => m.id !== id) })
    setSel(NOSEL)
  }
  function updateMark(id: string, fn: (m: Mark) => Mark) {
    const f = cur()
    commit({ ...f, marks: f.marks.map((m) => (m.id === id ? fn(m) : m)) })
  }
  // ---------- reaction schemes ----------
  function setArrowLabel(id: string, side: 'above' | 'below', text: string) {
    const t = text.replace(/\s+$/g, '').replace(/^\s+/g, '')
    const f = E.updateItem(cur(), id, (it) => (it.kind === 'arrow' ? { ...it, [side]: t || undefined } : it))
    commit(fitArrow(f, id))
  }
  function focusLabel(id: string, side: 'above' | 'below' = 'above') {
    setEditLabel({ id, side, n: Date.now() })
  }
  function addStepAfter(ids: string[]) {
    const r = addStep(cur(), ids)
    if (!r) return
    commit(r.fig)
    select([r.arrowId])
    focusLabel(r.arrowId)
  }
  /** Line up the selected items, or the whole row an arrow sits in. */
  function lineUp(ids: string[]) {
    const f = cur()
    let pick = ids
    if (ids.length === 1) {
      const a = f.items.find((i) => i.id === ids[0])
      if (a?.kind === 'arrow') {
        const y = (a.y1 + a.y2) / 2
        pick = f.items
          .filter((it) => {
            const b = E.itemBox(it, textHeights[it.id])
            return it.kind !== 'text' && b.y < y + 60 && b.y + b.h > y - 60
          })
          .map((it) => it.id)
      }
    }
    commit(tidyScheme(f, pick, textHeights))
  }

  function autoLonePairsAction() {
    const f = cur()
    const mols = (selItems.length ? selItems.map((id) => findMol(f, id)).filter(Boolean) : f.items.filter((i) => i.kind === 'mol')) as MolItem[]
    let allShown = true
    for (const m of mols) for (const a of m.atoms) if (autoLonePairs(m, a) > 0 && a.lp === undefined) allShown = false
    let next = f
    for (const mol of mols) {
      next = E.updateMol(next, mol.id, (m) => ({
        ...m,
        atoms: m.atoms.map((a) => {
          const n = autoLonePairs(m, a)
          if (allShown) return { ...a, lp: undefined }
          return n > 0 ? { ...a, lp: n } : a
        }),
      }))
    }
    commit(next)
  }

  // ---------- clipboard ----------
  function copySelection(cut = false) {
    const f = cur()
    const items = f.items.filter((it) => selItems.includes(it.id))
    if (!items.length) return
    const mols = items.filter((i) => i.kind === 'mol') as MolItem[]
    const text = mols.length === 1 ? toMolblock(mols[0]) : ''
    clipboard = { items: JSON.parse(JSON.stringify(items)), marks: JSON.parse(JSON.stringify(f.marks)), text, pastes: 0 }
    if (text) navigator.clipboard?.writeText(text).catch(() => undefined)
    if (cut) deleteItems(items.map((i) => i.id))
  }
  function pasteInternal() {
    if (!clipboard) return
    clipboard.pastes += 1
    const off = 24 * clipboard.pastes
    const { items, marks } = E.cloneItems(clipboard.items, clipboard.marks, off, off)
    const f = cur()
    commit({ ...f, items: [...f.items, ...items], marks: [...f.marks, ...marks] })
    select(items.map((i) => i.id))
  }
  function duplicateSelection() {
    const f = cur()
    const items = f.items.filter((it) => selItems.includes(it.id))
    if (!items.length) return
    const out = E.cloneItems(items, f.marks, 24, 24)
    commit({ ...f, items: [...f.items, ...out.items], marks: [...f.marks, ...out.marks] })
    select(out.items.map((i) => i.id))
  }
  function insertMolAt(m: MolItem, at?: Pt) {
    const f = cur()
    const p = at ?? lastPoint.current ?? { x: MARGIN_X / 2, y: f.height / 2 }
    const c = centroid(m)
    const placed = translateMol(m, snapV(p.x) - c.x, snapV(p.y) - c.y)
    commit({ ...f, items: [...f.items, placed] })
    select([placed.id])
  }
  const onPaste = (e: React.ClipboardEvent) => {
    if (editingText || practice) return
    const target = e.target as HTMLElement
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable || target.closest?.('.modal')) return
    const text = e.clipboardData?.getData('text/plain') ?? ''
    e.preventDefault()
    pasteHandled.current = true
    if (clipboard && (text === clipboard.text || !text.trim())) return pasteInternal()
    if (/V2000/.test(text)) {
      const m = molFromMolfile(text)
      if (m) insertMolAt(m)
      return
    }
    const s = text.trim()
    if (s && !/\s/.test(s) && s.length < 500) {
      smilesToMol(s, 0, 0).then((m) => {
        if (m) insertMolAt(m)
        else if (clipboard) pasteInternal()
      })
    } else if (clipboard) pasteInternal()
  }

  // ---------- practice ----------
  const answerArrows = fig.marks.filter((m) => m.kind === 'earrow') as ArrowMark[]
  const togglePractice = () => {
    if (practice) setPractice(null)
    else if (answerArrows.length) {
      setPractice({ attempts: [], result: null, reveal: false })
      setSel(NOSEL)
      setPending(null)
    }
  }

  // ---------- pointer handling ----------
  const focusFigure = () => {
    rootRef.current?.focus({ preventScroll: true })
    if (activeFigure !== figureId) setUI({ activeFigure: figureId })
  }

  const startMove = (e: React.PointerEvent, id: string, p: Pt, captureNow: boolean) => {
    const f = cur()
    let ids = selItems
    if (e.shiftKey) {
      ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
      select(ids)
      if (!ids.includes(id)) return
    } else if (!ids.includes(id)) {
      ids = [id]
      select(ids)
    } else if (sel.mark) select(ids)
    const origs = ids.map((i) => f.items.find((it) => it.id === i)).filter(Boolean) as FigItem[]
    dragRef.current = { type: 'move', ids, clicked: id, shift: e.shiftKey, sx: p.x, sy: p.y, origs, moved: false, pointerId: e.pointerId }
    if (captureNow) canvasRef.current?.setPointerCapture?.(e.pointerId)
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    focusFigure()
    const f = cur()
    const p = local(e)
    lastPoint.current = p
    const hit = hitFrom(e.target as Element)
    const capture = () => canvasRef.current?.setPointerCapture?.(e.pointerId)

    if (practice) {
      const a = anchorOf(hit)
      if (a && (a.t === 'atom' || a.t === 'bond' || a.t === 'lp')) {
        setPending({ from: a, x: p.x, y: p.y })
        capture()
      }
      return
    }
    if (e.altKey && hit?.kind === 'atom') {
      dragRef.current = { type: 'moveAtom', mol: hit.mol, atom: hit.atom, moved: false }
      capture()
      return
    }
    if (hit?.kind === 'bracketResize') {
      dragRef.current = { type: 'bracketResize', id: hit.item, moved: false }
      capture()
      return
    }
    if (hit?.kind === 'imageResize') {
      const im = f.items.find((i) => i.id === hit.item)
      if (im?.kind === 'image') {
        dragRef.current = { type: 'imageResize', id: im.id, ratio: im.h / (im.w || 1), moved: false }
        capture()
      }
      return
    }
    if (hit?.kind === 'arrowEnd') {
      dragRef.current = { type: 'arrowEnd', id: hit.item, end: hit.end, moved: false }
      capture()
      return
    }
    switch (tool) {
      case 'select': {
        if (!hit) {
          dragRef.current = { type: 'marquee', sx: p.x, sy: p.y, x: p.x, y: p.y, base: e.shiftKey ? selItems : [] }
          if (!e.shiftKey) setSel(NOSEL)
          capture()
          return
        }
        if (hit.kind === 'mark') {
          select([], hit.mark)
          return
        }
        const id = hit.kind === 'item' ? hit.item : hit.mol
        startMove(e, id, p, true)
        return
      }
      case 'erase': {
        dragRef.current = { type: 'erase', started: false }
        if (hit) {
          beginLive()
          ;(dragRef.current as { started: boolean }).started = true
          live(pruneFigure(eraseFig(f, hit)))
        }
        capture()
        return
      }
      case 'bond': {
        if (hit?.kind === 'atom') {
          dragRef.current = { type: 'bond', mol: hit.mol, atom: hit.atom, sx: p.x, sy: p.y, x: p.x, y: p.y, moved: false }
          capture()
          return
        }
        if (hit?.kind === 'bond') {
          setBondKind(hit.mol, hit.bond, tools.bond)
          return
        }
        if (!hit || hit.kind === 'lp') {
          const q = snapPt(p)
          dragRef.current = { type: 'bond', mol: null, atom: null, sx: q.x, sy: q.y, x: p.x, y: p.y, moved: false }
          capture()
        }
        return
      }
      case 'chain': {
        if (hit?.kind === 'atom') {
          dragRef.current = { type: 'chain', mol: hit.mol, atom: hit.atom, sx: p.x, sy: p.y, x: p.x, y: p.y, moved: false }
          capture()
        } else if (!hit) {
          const q = snapPt(p)
          dragRef.current = { type: 'chain', mol: null, atom: null, sx: q.x, sy: q.y, x: p.x, y: p.y, moved: false }
          capture()
        }
        return
      }
      case 'ring': {
        if (hit?.kind === 'atom') editMol(hit.mol, (m) => E.attachRingAtAtom(m, hit.atom, tools.ring))
        else if (hit?.kind === 'bond') editMol(hit.mol, (m) => E.fuseRingOnBond(m, hit.bond, tools.ring))
        else if (!hit) {
          const ring = E.placeRing(tools.ring, snapPt(p))
          commit(E.addItems(f, ring))
        }
        return
      }
      case 'element': {
        if (hit?.kind === 'atom') setElement(hit.mol, hit.atom, tools.element)
        else if (!hit) commit(E.addItems(f, E.newAtomMol(snapPt(p), tools.element)))
        return
      }
      case 'charge': {
        if (hit?.kind !== 'atom') return
        const k = tools.charge
        if (k === 'plus' || k === 'minus') editMol(hit.mol, (m) => E.setChargeKind(m, hit.atom, k))
        else commit(E.toggleSymbol(f, { t: 'atom', mol: hit.mol, atom: hit.atom }, k))
        return
      }
      case 'lp':
        if (hit?.kind === 'atom' || hit?.kind === 'lp') cycleLonePairs(hit.mol, hit.atom)
        return
      case 'role': {
        const a = anchorOf(hit)
        if (a && (a.t === 'atom' || a.t === 'bond' || a.t === 'lp')) toggleColor(a)
        else if (hit?.kind === 'mark') updateMark(hit.mark, (m) => (m.kind === 'symbol' ? { ...m, role: m.role === tools.role ? null : tools.role } : m.kind === 'earrow' ? m : { ...m, role: tools.role }))
        return
      }
      case 'earrow': {
        const a = anchorOf(hit)
        if (a && (a.t === 'atom' || a.t === 'bond' || a.t === 'lp')) {
          setPending({ from: a, x: p.x, y: p.y })
          capture()
        }
        return
      }
      case 'text': {
        const style = tools.textStyle
        const w = style === 'reagent' ? 96 : style === 'label' ? 150 : 190
        const q = snapPt(p)
        const item: TextItem = {
          kind: 'text',
          id: uid('t'),
          x: style === 'reagent' ? q.x - w / 2 : q.x,
          y: q.y - 10,
          w,
          text: '',
          style,
          role: style === 'label' ? 'label' : null,
          pointer: null,
        }
        commit(E.addItems(f, item))
        select([item.id])
        setEditingText(item.id)
        return
      }
      case 'rxn': {
        const q = snapPt(p)
        if (tools.rxn === 'plus') {
          commit(E.addItems(f, { kind: 'plus', id: uid('p'), x: q.x, y: q.y }))
          return
        }
        dragRef.current = { type: 'newArrow', sx: q.x, sy: q.y, x: q.x, y: q.y }
        capture()
        return
      }
      case 'bracket': {
        if (hit?.kind === 'atom' || hit?.kind === 'bond' || hit?.kind === 'lp') {
          const m = findMol(f, hit.mol)
          if (m) {
            const br = E.bracketAround(m, tools.bracket)
            commit(E.addItems(f, br))
            select([br.id])
          }
          return
        }
        if (!hit) {
          const q = snapPt(p)
          dragRef.current = { type: 'bracket', sx: q.x, sy: q.y, x: q.x, y: q.y }
          capture()
        }
        return
      }
    }
  }

  const onTextBodyPointerDown = (e: React.PointerEvent, item: TextItem) => {
    e.stopPropagation()
    focusFigure()
    if (practice) return
    if (tool === 'erase') {
      deleteItems([item.id])
      return
    }
    if (tool === 'role') {
      commit(E.updateItem(cur(), item.id, (it) => (it.kind === 'text' ? { ...it, role: it.role === tools.role ? null : tools.role } : it)))
      return
    }
    if (tool === 'text') {
      select([item.id])
      setEditingText(item.id)
      return
    }
    startMove(e, item.id, local(e), false)
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const p = local(e)
    const d = dragRef.current
    const under = () => hitFrom(document.elementFromPoint(e.clientX, e.clientY))
    const pend = pendingRef.current
    if (pend) {
      const h = under()
      hoverRef.current = h
      setHover(h)
      setPending({ ...pend, x: p.x, y: p.y })
      return
    }
    if (!d) {
      const h = under()
      if (!sameHit(h, hoverRef.current)) {
        hoverRef.current = h
        setHover(h)
      }
      if (tool === 'ring' && !practice) setGhostPt(h ? null : p)
      return
    }
    const f = cur()
    switch (d.type) {
      case 'move': {
        const dx = p.x - d.sx
        const dy = p.y - d.sy
        if (!d.moved) {
          if (Math.hypot(dx, dy) < 3) return
          d.moved = true
          beginLive()
          canvasRef.current?.setPointerCapture?.(d.pointerId)
        }
        const sdx = snap ? Math.round(dx / 6) * 6 : dx
        const sdy = snap ? Math.round(dy / 6) * 6 : dy
        const moved = new Map(d.origs.map((o) => [o.id, E.moveItemBy(o, sdx, sdy)]))
        live({ ...f, items: f.items.map((it) => moved.get(it.id) ?? it) })
        return
      }
      case 'marquee':
      case 'newArrow':
      case 'bracket': {
        const q = d.type === 'marquee' ? p : snapPt(p)
        d.x = q.x
        d.y = q.y
        force((n) => n + 1)
        return
      }
      case 'bond':
      case 'chain': {
        d.x = p.x
        d.y = p.y
        if (Math.hypot(p.x - d.sx, p.y - d.sy) > 6) d.moved = true
        const h = under()
        hoverRef.current = h
        setHover(h)
        force((n) => n + 1)
        return
      }
      case 'erase': {
        const h = under()
        if (!h) return
        if (!d.started) {
          d.started = true
          beginLive()
        }
        live(pruneFigure(eraseFig(f, h)))
        return
      }
      case 'arrowEnd': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        const q = snapPt(p)
        live(E.updateItem(f, d.id, (it) => (it.kind === 'arrow' ? (d.end === 1 ? { ...it, x1: q.x, y1: q.y } : { ...it, x2: q.x, y2: q.y }) : it)))
        return
      }
      case 'bracketResize': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        const q = snapPt(p)
        live(E.updateItem(f, d.id, (it) => (it.kind === 'bracket' ? { ...it, w: Math.max(24, q.x - it.x), h: Math.max(24, q.y - it.y) } : it)))
        return
      }
      case 'imageResize': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        live(
          E.updateItem(f, d.id, (it) => {
            if (it.kind !== 'image') return it
            const w = Math.max(24, Math.round(p.x - it.x))
            return { ...it, w, h: Math.round(w * d.ratio) }
          }),
        )
        return
      }
      case 'moveAtom': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        live(E.updateMol(f, d.mol, (m) => ({ ...m, atoms: m.atoms.map((a) => (a.id === d.atom ? { ...a, x: p.x, y: p.y } : a)) })))
        return
      }
      case 'resizeText': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        const dx = p.x - d.sx
        live(
          E.updateItem(f, d.id, (it) => {
            if (it.kind !== 'text') return it
            if (d.side === 'r') return { ...it, w: Math.max(40, Math.round(d.orig.w + dx)) }
            const w = Math.max(40, Math.round(d.orig.w - dx))
            return { ...it, x: d.orig.x + (d.orig.w - w), w }
          }),
        )
        return
      }
      case 'pointerText': {
        d.x = p.x
        d.y = p.y
        const h = under()
        hoverRef.current = h
        setHover(h)
        force((n) => n + 1)
        return
      }
      case 'figHeight': {
        if (!d.moved) {
          d.moved = true
          beginLive()
        }
        const h = Math.max(96, Math.round((d.orig + (e.clientY - d.sy)) / 24) * 24)
        live({ ...f, height: h })
        return
      }
    }
  }

  /** End point of a bond drawn from `a` toward p: fixed length, angle snapped to 15°. */
  const bondEnd = (a: Pt, p: Pt): Pt => E.pointAt(a, E.snapAngle(angleTo(a, p), 15))

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current
    dragRef.current = null
    try {
      canvasRef.current?.releasePointerCapture?.(e.pointerId)
    } catch {
      /* not captured */
    }
    const f = cur()
    const p = local(e)
    const under = () => hitFrom(document.elementFromPoint(e.clientX, e.clientY))
    const pend = pendingRef.current
    if (pend) {
      const to = anchorOf(under())
      const from = pend.from
      setPending(null)
      if (!to || (to.t !== 'atom' && to.t !== 'bond') || sameAnchor(to, from)) return
      if (from.t === 'lp' && to.t === 'atom' && to.atom === from.atom) return
      const p0 = anchorPoint(f, from)
      const p1 = anchorPoint(f, to)
      if (!p0 || !p1) return
      const mark: ArrowMark = {
        kind: 'earrow',
        id: uid('k'),
        role: 'electronFlow',
        from,
        to,
        head: tools.earrow,
        bend: defaultBend(f, from, p0, p1),
      }
      if (practice) {
        setPractice({ ...practice, attempts: [...practice.attempts, mark], result: null })
        return
      }
      commit({ ...f, marks: [...f.marks, mark] })
      select([], mark.id)
      return
    }
    if (!d) return
    switch (d.type) {
      case 'move': {
        if (!d.moved && !d.shift && d.ids.length > 1) select([d.clicked])
        force((n) => n + 1)
        return
      }
      case 'marquee': {
        const r = { x: Math.min(d.sx, d.x), y: Math.min(d.sy, d.y), w: Math.abs(d.x - d.sx), h: Math.abs(d.y - d.sy) }
        if (r.w < 3 && r.h < 3) {
          force((n) => n + 1)
          return
        }
        const ids = E.itemsInRect(f, r, textHeights)
        select([...new Set([...d.base, ...ids])])
        return
      }
      case 'newArrow': {
        let { x, y } = d
        const { sx, sy } = d
        if (Math.hypot(x - sx, y - sy) < 12) {
          x = sx + 72
          y = sy
        }
        if (Math.abs(y - sy) < 10) y = sy
        const type = tools.rxn === 'plus' ? 'forward' : tools.rxn
        const it: ArrowItem = { kind: 'arrow', id: uid('r'), x1: sx, y1: sy, x2: x, y2: y, type }
        commit(E.addItems(f, it))
        select([it.id])
        // type the reagents right away (Esc to skip)
        if (type !== 'resonance') focusLabel(it.id)
        return
      }
      case 'bond': {
        const kind = tools.bond
        const h = d.moved ? under() : null
        if (d.mol && d.atom) {
          const m = findMol(f, d.mol)
          const a = m && atomById(m, d.atom)
          if (!m || !a) return
          if (!d.moved) {
            editMol(d.mol, (mm) => E.addBondFromAtom(mm, d.atom!, newBondPosition(mm, a), kind))
            return
          }
          if (h?.kind === 'atom' && h.atom !== d.atom) {
            connectAtoms(d.mol, d.atom, h.mol, h.atom, kind)
            return
          }
          editMol(d.mol, (mm) => E.addBondFromAtom(mm, d.atom!, bondEnd(a, p), kind))
          return
        }
        const start = { x: d.sx, y: d.sy }
        if (d.moved && h?.kind === 'atom') {
          // from empty space onto an existing atom: the new atom joins that molecule
          const id = uid('a')
          commit(
            E.updateMol(f, h.mol, (mm) => ({
              ...mm,
              atoms: [...mm.atoms, { id, el: 'C', x: start.x, y: start.y, charge: 0 }],
              bonds: [...mm.bonds, { id: uid('b'), a: id, b: h.atom, ...E.bondProps(kind) }],
            })),
          )
          return
        }
        const angle = d.moved ? E.snapAngle(angleTo(start, p), 15) : Math.PI / 6
        commit(E.addItems(f, E.newBondMol(start, angle, kind)))
        return
      }
      case 'chain': {
        if (d.mol && d.atom) {
          const m = findMol(f, d.mol)
          const a = m && atomById(m, d.atom)
          if (!m || !a) return
          if (!d.moved) {
            editMol(d.mol, (mm) => E.addBondFromAtom(mm, d.atom!, newBondPosition(mm, a), 'single'))
            return
          }
          editMol(d.mol, (mm) => E.addChain(mm, d.atom, { x: a.x, y: a.y }, p))
          return
        }
        const start = { x: d.sx, y: d.sy }
        const end = d.moved ? p : { x: start.x + 78, y: start.y }
        commit(E.addItems(f, E.addChain(null, null, start, end)))
        return
      }
      case 'bracket': {
        let a = { x: d.sx, y: d.sy }
        let b = { x: d.x, y: d.y }
        if (Math.abs(b.x - a.x) < 12 && Math.abs(b.y - a.y) < 12) {
          a = { x: d.sx - 60, y: d.sy - 42 }
          b = { x: d.sx + 60, y: d.sy + 42 }
        }
        const br = E.newBracket(a, b, tools.bracket)
        commit(E.addItems(f, br))
        select([br.id])
        return
      }
      case 'erase': {
        if (d.started) setFig(pruneFigure(cur()))
        return
      }
      case 'pointerText': {
        const a = anchorOf(under())
        const ok = a && !(a.t === 'item' && a.item === d.id)
        commit(E.updateItem(f, d.id, (it) => (it.kind === 'text' ? { ...it, pointer: ok ? a : null } : it)))
        return
      }
      default:
        force((n) => n + 1)
    }
  }

  const onDoubleClick = (e: React.MouseEvent) => {
    if (tool !== 'select' || practice) return
    const h = hitFrom(e.target as Element)
    if (h?.kind === 'item') {
      // double-click an arrow (or its label) to write its reagents
      const it = cur().items.find((i) => i.id === h.item)
      if (it?.kind === 'arrow') {
        const side = (e.target as HTMLElement).closest?.('[data-side]')?.getAttribute('data-side') === 'below' ? 'below' : 'above'
        select([it.id])
        focusLabel(it.id, side)
      }
      return
    }
    if (h) return
    const p = snapPt(local(e))
    const item: TextItem = { kind: 'text', id: uid('t'), x: p.x, y: p.y - 10, w: 180, text: '', style: 'note', role: null, pointer: null }
    commit(E.addItems(cur(), item))
    select([item.id])
    setEditingText(item.id)
  }

  const chooseTool = (t: ToolId) => {
    tools.set({ tool: t })
    setPending(null)
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (editingText) return
    const target = e.target as HTMLElement
    // ignore typing inside inputs and text boxes (the editor around the figure is contenteditable, so check the target itself)
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) return
    if (target.closest?.('.modal')) return
    const mod = e.metaKey || e.ctrlKey
    const k = e.key
    const lower = k.toLowerCase()
    if (mod && lower === 'z') {
      e.preventDefault()
      e.shiftKey ? redo() : undo()
      return
    }
    if (mod && lower === 'y') {
      e.preventDefault()
      redo()
      return
    }
    if (practice) {
      if (k === 'Escape') setPending(null)
      return
    }
    if (mod && lower === 'c') {
      if (selItems.length) {
        e.preventDefault()
        copySelection()
      }
      return
    }
    if (mod && lower === 'x') {
      if (selItems.length) {
        e.preventDefault()
        copySelection(true)
      }
      return
    }
    if (mod && lower === 'v') {
      // the paste event follows; if the browser doesn't send one, paste our own clipboard
      pasteHandled.current = false
      setTimeout(() => {
        if (!pasteHandled.current && clipboard) pasteInternal()
      }, 60)
      return
    }
    if (mod && lower === 'd') {
      e.preventDefault()
      duplicateSelection()
      return
    }
    if (mod && lower === 'a') {
      e.preventDefault()
      select(cur().items.map((i) => i.id))
      return
    }
    if (mod || e.altKey) return
    if (k === 'Escape') {
      setPending(null)
      setSel(NOSEL)
      dragRef.current = null
      return
    }
    const h = hoverRef.current
    if (tool !== 'text' && h?.kind === 'atom') {
      const el = k === 'L' ? 'Cl' : k === 'R' ? 'Br' : ELEMENT_KEYS[lower]
      if (el) {
        e.preventDefault()
        setElement(h.mol, h.atom, el)
        return
      }
      if (k === '+' || k === '=') {
        e.preventDefault()
        changeCharge(h.mol, h.atom, 1)
        return
      }
      if (k === '-' || k === '_') {
        e.preventDefault()
        changeCharge(h.mol, h.atom, -1)
        return
      }
      if (k === 'Delete' || k === 'Backspace') {
        e.preventDefault()
        commit(eraseFig(cur(), h))
        return
      }
    }
    if (tool !== 'text' && h?.kind === 'bond') {
      if (k === '1' || k === '2' || k === '3') {
        e.preventDefault()
        setBondKind(h.mol, h.bond, k === '1' ? 'single' : k === '2' ? 'double' : 'triple', false)
        return
      }
      if (lower === 'w' || lower === 'h') {
        e.preventDefault()
        setBondKind(h.mol, h.bond, lower === 'w' ? 'wedge' : 'hash')
        return
      }
      if (k === 'Delete' || k === 'Backspace') {
        e.preventDefault()
        commit(eraseFig(cur(), h))
        return
      }
    }
    if (k === 'Delete' || k === 'Backspace') {
      e.preventDefault()
      if (selItems.length) deleteItems(selItems)
      else if (sel.mark) deleteMark(sel.mark)
      return
    }
    if (k.startsWith('Arrow') && selItems.length) {
      e.preventDefault()
      const step = e.shiftKey ? 12 : 1
      const dx = k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0
      const dy = k === 'ArrowUp' ? -step : k === 'ArrowDown' ? step : 0
      const f = cur()
      commit({ ...f, items: f.items.map((it) => (selItems.includes(it.id) ? E.moveItemBy(it, dx, dy) : it)) }, false)
      return
    }
    if (sel.mark) {
      const mk = cur().marks.find((m) => m.id === sel.mark)
      if (mk?.kind === 'earrow' && lower === 'f') {
        updateMark(mk.id, (m) => (m.kind === 'earrow' ? { ...m, bend: -m.bend } : m))
        return
      }
      if (mk?.kind === 'earrow' && lower === 'h') {
        updateMark(mk.id, (m) => (m.kind === 'earrow' ? { ...m, head: m.head === 'full' ? ('half' as const) : ('full' as const) } : m))
        return
      }
    }
    if (k === '1' || k === '2' || k === '3') {
      tools.set({ tool: 'bond', bond: k === '1' ? 'single' : k === '2' ? 'double' : 'triple' })
      return
    }
    const toolKeys: Record<string, ToolId> = { v: 'select', b: 'bond', d: 'bond', r: 'ring', t: 'text', a: 'earrow', x: 'erase', e: 'erase' }
    if (toolKeys[lower]) {
      chooseTool(toolKeys[lower])
      return
    }
    if (lower === 'm') setDialog('insert')
  }

  // ---------- dialogs ----------
  const onInsertMolecule = (m: MolItem) => {
    const f = cur()
    if (dialog === 'replace' && selMol) {
      const c = centroid(selMol)
      const mc = centroid(m)
      const moved = translateMol({ ...m, id: selMol.id, name: m.name }, c.x - mc.x, c.y - mc.y)
      commit(E.updateItem(f, selMol.id, () => moved))
    } else {
      insertMolAt(m)
      tools.set({ tool: 'select' })
    }
    setDialog(null)
  }

  // ---------- render ----------
  const active = activeFigure === figureId
  const d = dragRef.current
  const ink = 'var(--ink)'
  const accent = 'var(--accent)'
  const drawingTools: ToolId[] = ['bond', 'chain', 'ring', 'element', 'charge', 'lp', 'earrow', 'role', 'erase', 'bracket']

  const hoverOverlay = () => {
    if (!hover || (!drawingTools.includes(tool) && !practice)) return null
    if (hover.kind === 'atom') {
      const m = findMol(fig, hover.mol)
      const a = m && atomById(m, hover.atom)
      return a ? <circle cx={a.x} cy={a.y} r={9.5} className={`hover-ring${tool === 'erase' ? ' erase' : ''}`} /> : null
    }
    if (hover.kind === 'bond') {
      const m = findMol(fig, hover.mol)
      const b = m?.bonds.find((x) => x.id === hover.bond)
      const A = b && m && atomById(m, b.a)
      const B = b && m && atomById(m, b.b)
      return A && B ? <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} className={`hover-bond${tool === 'erase' ? ' erase' : ''}`} /> : null
    }
    if (hover.kind === 'lp') {
      const pt = anchorPoint(fig, { t: 'lp', mol: hover.mol, atom: hover.atom, i: hover.i })
      return pt ? <circle cx={pt.x} cy={pt.y} r={5.5} className="hover-ring" /> : null
    }
    return null
  }

  /** Faint preview of what a click would add (rings and bonds). */
  const ghost = (): React.ReactNode => {
    if (!active || d || pending || practice) return null
    const lines = (before: MolItem | null | undefined, after: MolItem | null | undefined) => {
      if (!after) return null
      const old = new Set(before?.bonds.map((b) => b.id) ?? [])
      return (
        <g className="ghost">
          {after.bonds
            .filter((b) => !old.has(b.id))
            .map((b) => {
              const A = atomById(after, b.a)
              const B = atomById(after, b.b)
              return A && B ? <line key={b.id} x1={A.x} y1={A.y} x2={B.x} y2={B.y} /> : null
            })}
        </g>
      )
    }
    if (tool === 'ring') {
      if (hover?.kind === 'atom') {
        const m = findMol(fig, hover.mol)
        return m ? lines(m, E.attachRingAtAtom(m, hover.atom, tools.ring)) : null
      }
      if (hover?.kind === 'bond') {
        const m = findMol(fig, hover.mol)
        return m ? lines(m, E.fuseRingOnBond(m, hover.bond, tools.ring)) : null
      }
      if (!hover && ghostPt) return lines(null, E.placeRing(tools.ring, snapPt(ghostPt)))
    }
    if ((tool === 'bond' || tool === 'chain') && hover?.kind === 'atom') {
      const m = findMol(fig, hover.mol)
      const a = m && atomById(m, hover.atom)
      if (m && a) {
        const q = newBondPosition(m, a)
        return (
          <g className="ghost">
            <line x1={a.x} y1={a.y} x2={q.x} y2={q.y} />
          </g>
        )
      }
    }
    return null
  }

  const selectionOverlay = () => {
    const out: React.ReactNode[] = []
    for (const id of selItems) {
      const it = fig.items.find((i) => i.id === id)
      if (!it) continue
      if (it.kind === 'mol') {
        const b = bbox(it, 16)
        out.push(<rect key={id} x={b.x} y={b.y} width={b.w} height={b.h} rx={6} className="sel-box" />)
      } else if (it.kind === 'plus') out.push(<rect key={id} x={it.x - 10} y={it.y - 11} width={20} height={22} rx={4} className="sel-box" />)
      else if (it.kind === 'image')
        out.push(
          <g key={id}>
            <rect x={it.x - 3} y={it.y - 3} width={it.w + 6} height={it.h + 6} rx={4} className="sel-box" />
            <rect x={it.x + it.w - 4} y={it.y + it.h - 4} width={8} height={8} className="handle resize" data-hit="imageResize" data-item={it.id} />
          </g>,
        )
    }
    if (d?.type === 'marquee') {
      out.push(<rect key="marquee" x={Math.min(d.sx, d.x)} y={Math.min(d.sy, d.y)} width={Math.abs(d.x - d.sx)} height={Math.abs(d.y - d.sy)} className="marquee" />)
    }
    return out
  }

  const molContext = (it: MolItem) => {
    const fm = formula(it)
    const inf = info && info.key === selKey ? info.data : null
    return (
      <div className="fig-context">
        <span className="ctx-title">
          {fm.text}
          {fm.charge ? ` (${chargeText(fm.charge)})` : ''}
        </span>
        {inf?.mw != null && <span className="muted">MW {inf.mw.toFixed(2)}</span>}
        {inf && !inf.valid && <span className="warn">Check valences</span>}
        {inf?.smiles && (
          <code className="smiles" title="SMILES">
            {inf.smiles}
          </code>
        )}
        <button className="chip" disabled={!inf?.smiles} onClick={() => inf?.smiles && navigator.clipboard?.writeText(inf.smiles)}>
          Copy SMILES
        </button>
        <button className="chip" onClick={() => navigator.clipboard?.writeText(toMolblock(it))} title="Copy as a MOL file (paste into ChemDraw and others)">
          Copy MOL
        </button>
        <button className="chip" onClick={() => download(`${it.name || fm.text || 'molecule'}.mol`, toMolblock(it), 'chemical/x-mdl-molfile')}>
          .mol
        </button>
        <button
          className={`chip${it.showCIP ? ' on' : ''}`}
          title="Show R/S and E/Z labels"
          onClick={() => commit(E.updateMol(cur(), it.id, (m) => ({ ...m, showCIP: !m.showCIP, cip: inf?.cip ?? m.cip, ez: inf?.ez ?? m.ez })))}
        >
          R/S · E/Z
        </button>
        <button
          className="chip"
          onClick={async () => {
            const nm = await cleanUp(it)
            if (nm) commit(E.updateItem(cur(), it.id, () => nm))
          }}
        >
          Clean up
        </button>
        <button className="chip" onClick={() => setDialog('replace')}>
          Replace…
        </button>
        <button className="chip" title="Draw a reaction arrow after this structure and type its reagents" onClick={() => addStepAfter([it.id])}>
          Add step →
        </button>
        <button className="chip danger" onClick={() => deleteItems([it.id])}>
          Delete
        </button>
      </div>
    )
  }

  const practiceBar = (pr: Practice) => (
    <div className="fig-context practice">
      <span className="ctx-title">Practice</span>
      {pr.result ? (
        <span className={pr.result.correct === pr.result.total && !Object.values(pr.result.verdict).includes('wrong') ? 'ok' : 'warn'}>
          {pr.result.correct} of {pr.result.total} arrows right
          {Object.values(pr.result.verdict).filter((v) => v === 'wrong').length
            ? ` · ${Object.values(pr.result.verdict).filter((v) => v === 'wrong').length} wrong (red)`
            : ''}
          {pr.result.missing.length && !pr.reveal ? ` · ${pr.result.missing.length} missing (gray)` : ''}
        </span>
      ) : (
        <span className="muted">Draw the electron arrows from where the electrons start to where they go ({answerArrows.length} in the answer).</span>
      )}
      <button className="chip on" disabled={!pr.attempts.length} onClick={() => setPractice({ ...pr, result: E.checkArrows(answerArrows, pr.attempts) })}>
        Check
      </button>
      <button className="chip" onClick={() => setPractice({ ...pr, reveal: !pr.reveal })}>
        {pr.reveal ? 'Hide answer' : 'Show answer'}
      </button>
      <button className="chip" onClick={() => setPractice({ attempts: [], result: null, reveal: false })}>
        Reset
      </button>
      <button className="chip" onClick={() => setPractice(null)}>
        Done
      </button>
    </div>
  )

  const contextRow = () => {
    if (practice) return practiceBar(practice)
    if (sel.mark) {
      const mk = fig.marks.find((m) => m.id === sel.mark)
      if (!mk) return null
      if (mk.kind === 'symbol') {
        return (
          <div className="fig-context">
            <span className="ctx-title">{mk.symbol === 'radical' ? 'Radical' : mk.symbol === 'dplus' ? 'δ+' : 'δ−'}</span>
            {legend.map((r) => (
              <button
                key={r.key}
                className={`swatch${mk.role === r.key ? ' on' : ''}`}
                style={{ background: r.color }}
                title={r.name}
                onClick={() => updateMark(mk.id, (m) => (m.kind === 'symbol' ? { ...m, role: m.role === r.key ? null : r.key } : m))}
              />
            ))}
            <button className="chip danger" onClick={() => deleteMark(mk.id)}>
              Delete
            </button>
          </div>
        )
      }
      return (
        <div className="fig-context">
          <span className="ctx-title">Electron arrow</span>
          {mk.kind === 'earrow' && (
            <>
              <button className="chip" onClick={() => updateMark(mk.id, (m) => (m.kind === 'earrow' ? { ...m, bend: -m.bend } : m))}>
                Flip curve (F)
              </button>
              <button className="chip" onClick={() => updateMark(mk.id, (m) => (m.kind === 'earrow' ? { ...m, head: m.head === 'full' ? ('half' as const) : ('full' as const) } : m))}>
                {mk.head === 'full' ? 'Make fishhook (H)' : 'Make full arrow (H)'}
              </button>
            </>
          )}
          <button className="chip danger" onClick={() => deleteMark(mk.id)}>
            Delete
          </button>
        </div>
      )
    }
    if (selItems.length > 1) {
      return (
        <div className="fig-context">
          <span className="ctx-title">{selItems.length} selected</span>
          <button className="chip" title="Center the structures on one line, space them evenly and size the arrows to their reagents" onClick={() => lineUp(selItems)}>
            Line up scheme
          </button>
          <button className="chip" title="Draw a reaction arrow after the selection" onClick={() => addStepAfter(selItems)}>
            Add step →
          </button>
          <button className="chip" onClick={() => copySelection()}>
            Copy (⌘C)
          </button>
          <button className="chip" onClick={duplicateSelection}>
            Duplicate (⌘D)
          </button>
          <button className="chip danger" onClick={() => deleteItems(selItems)}>
            Delete
          </button>
        </div>
      )
    }
    if (selItems.length === 1) {
      const it = fig.items.find((i) => i.id === selItems[0])
      if (!it) return null
      if (it.kind === 'mol') return molContext(it)
      if (it.kind === 'text') {
        return (
          <div className="fig-context">
            <span className="ctx-title">Text box</span>
            {(['label', 'note', 'reagent'] as TextStyle[]).map((s) => (
              <button key={s} className={`chip${it.style === s ? ' on' : ''}`} onClick={() => commit(E.updateItem(cur(), it.id, (x) => ({ ...(x as TextItem), style: s })))}>
                {s === 'label' ? 'Label' : s === 'note' ? 'Note' : 'Reagent'}
              </button>
            ))}
            <span className="ctx-sep" />
            {legend.map((r) => (
              <button
                key={r.key}
                className={`swatch${it.role === r.key ? ' on' : ''}`}
                style={{ background: r.color }}
                title={r.name}
                onClick={() => commit(E.updateItem(cur(), it.id, (x) => ({ ...(x as TextItem), role: (x as TextItem).role === r.key ? null : r.key })))}
              />
            ))}
            {it.pointer && (
              <button className="chip" onClick={() => commit(E.updateItem(cur(), it.id, (x) => ({ ...(x as TextItem), pointer: null })))}>
                Detach pointer
              </button>
            )}
            <button className="chip" onClick={() => setEditingText(it.id)}>
              Edit text
            </button>
            <button className="chip danger" onClick={() => deleteItems([it.id])}>
              Delete
            </button>
          </div>
        )
      }
      if (it.kind === 'arrow') {
        const focusSide = editLabel && editLabel.id === it.id ? editLabel.side : null
        return (
          <div className="fig-context">
            <span className="ctx-title">Reaction arrow</span>
            {(['forward', 'equilibrium', 'resonance', 'retro'] as const).map((t) => (
              <button key={t} className={`chip${it.type === t ? ' on' : ''}`} onClick={() => commit(E.updateItem(cur(), it.id, (x) => ({ ...(x as ArrowItem), type: t })))}>
                {t === 'forward' ? '→' : t === 'equilibrium' ? '⇌' : t === 'resonance' ? '↔' : '⇒'}
              </button>
            ))}
            {it.type !== 'resonance' && (
              <>
                <span className="ctx-sep" />
                <label className="ctx-label" title={isHorizontal(it) ? 'Reagents, written above the arrow' : 'Reagents, written to the right'}>
                  Reagents
                  <LabelField
                    key={'a' + it.id}
                    value={it.above}
                    placeholder="e.g. 1. BH₃·THF ⇧↵ 2. H₂O₂, NaOH"
                    focus={focusSide === 'above'}
                    onCommit={(v) => setArrowLabel(it.id, 'above', v)}
                  />
                </label>
                <label className="ctx-label" title={isHorizontal(it) ? 'Conditions, written below the arrow' : 'Conditions, written to the left'}>
                  Conditions
                  <LabelField key={'b' + it.id} value={it.below} placeholder="solvent, heat…" focus={focusSide === 'below'} onCommit={(v) => setArrowLabel(it.id, 'below', v)} />
                </label>
                <button className="chip" title="Line up the structures and arrows in this row" onClick={() => lineUp([it.id])}>
                  Line up row
                </button>
              </>
            )}
            <button className="chip danger" onClick={() => deleteItems([it.id])}>
              Delete
            </button>
          </div>
        )
      }
      if (it.kind === 'image') {
        return (
          <div className="fig-context">
            <span className="ctx-title">Picture</span>
            <span className="muted">Drag the corner to resize; draw arrows and text boxes on top to annotate it.</span>
            <button className="chip danger" onClick={() => deleteItems([it.id])}>
              Delete
            </button>
          </div>
        )
      }
      if (it.kind === 'bracket') {
        return (
          <div className="fig-context">
            <span className="ctx-title">Bracket</span>
            {(['square', 'round', 'ts'] as BracketStyle[]).map((s) => (
              <button key={s} className={`chip${it.style === s ? ' on' : ''}`} onClick={() => commit(E.updateItem(cur(), it.id, (x) => ({ ...(x as BracketItem), style: s })))}>
                {s === 'square' ? '[ ]' : s === 'round' ? '( )' : '[ ]‡'}
              </button>
            ))}
            <button className="chip danger" onClick={() => deleteItems([it.id])}>
              Delete
            </button>
          </div>
        )
      }
      return (
        <div className="fig-context">
          <button className="chip danger" onClick={() => deleteItems([it.id])}>
            Delete
          </button>
        </div>
      )
    }
    return <div className="fig-context hint">{TOOL_HINTS[tool]}</div>
  }

  const previews = () => {
    const out: React.ReactNode[] = []
    if (pending) {
      const p0 = anchorPoint(fig, pending.from)
      if (p0) {
        const g = curveBetween(p0, { x: pending.x, y: pending.y }, 0.3, 4, 0, tools.earrow === 'half')
        out.push(<path key="pend" d={g.d} className="preview-curve" />)
      }
    }
    if (d?.type === 'bond' && d.moved) {
      if (d.mol && d.atom) {
        const m = findMol(fig, d.mol)
        const a = m && atomById(m, d.atom)
        if (a) {
          const onAtom = hover?.kind === 'atom' && hover.atom !== d.atom ? anchorPoint(fig, { t: 'atom', mol: hover.mol, atom: hover.atom }) : null
          const q = onAtom ?? bondEnd(a, { x: d.x, y: d.y })
          out.push(<line key="dfa" x1={a.x} y1={a.y} x2={q.x} y2={q.y} className="preview-line" />)
        }
      } else {
        const s = { x: d.sx, y: d.sy }
        const q = bondEnd(s, { x: d.x, y: d.y })
        out.push(<line key="dfe" x1={s.x} y1={s.y} x2={q.x} y2={q.y} className="preview-line" />)
      }
    }
    if (d?.type === 'chain' && d.moved) {
      const m = d.mol ? findMol(fig, d.mol) : null
      const a = m && d.atom ? atomById(m, d.atom) : null
      const start = a ? { x: a.x, y: a.y } : { x: d.sx, y: d.sy }
      const pts = E.chainPoints(start, { x: d.x, y: d.y })
      const all = [start, ...pts]
      out.push(
        <g key="chain">
          <polyline points={all.map((q) => `${q.x},${q.y}`).join(' ')} className="preview-line" fill="none" />
          <text x={d.x + 10} y={d.y - 10} className="chain-count">
            {pts.length}
          </text>
        </g>,
      )
    }
    if (d?.type === 'newArrow') {
      out.push(
        <g key="na" opacity={0.6}>
          <ArrowShape it={{ kind: 'arrow', id: 'preview', x1: d.sx, y1: d.sy, x2: d.x, y2: d.y, type: tools.rxn === 'plus' ? 'forward' : tools.rxn }} ink={accent} />
        </g>,
      )
    }
    if (d?.type === 'bracket') {
      out.push(<rect key="brk" x={Math.min(d.sx, d.x)} y={Math.min(d.sy, d.y)} width={Math.abs(d.x - d.sx)} height={Math.abs(d.y - d.sy)} className="marquee" />)
    }
    if (d?.type === 'pointerText') {
      const t = fig.items.find((i) => i.id === d.id)
      if (t && t.kind === 'text') {
        const h = textHeights[t.id] ?? 20
        out.push(<line key="pt" x1={t.x + t.w / 2} y1={t.y + h} x2={d.x} y2={d.y} className="preview-line" />)
      }
    }
    return out
  }

  const drawArrow = (mk: ArrowMark, color: string, opts: { selected?: boolean; dashed?: boolean; hit?: boolean } = {}) => {
    const g = earrowGeometry(fig, mk)
    if (!g) return null
    return (
      <g key={mk.id} data-hit={opts.hit ? 'mark' : undefined} data-mark={opts.hit ? mk.id : undefined} className="earrow">
        {opts.selected && <path d={g.d} stroke={color} strokeOpacity={0.25} strokeWidth={7} fill="none" />}
        <path d={g.d} stroke={color} strokeWidth={1.5} fill="none" strokeLinecap="round" strokeDasharray={opts.dashed ? '4 3' : undefined} />
        <polygon points={g.head} fill={color} opacity={opts.dashed ? 0.7 : 1} />
        {opts.hit && <path d={g.d} stroke="transparent" strokeWidth={10} fill="none" style={{ pointerEvents: 'stroke' }} />}
      </g>
    )
  }

  const marksLayer = () => {
    const out: React.ReactNode[] = []
    const flow = roleColor('electronFlow') ?? '#c2255c'
    if (practice) {
      for (const at of practice.attempts) {
        const v = practice.result?.verdict[at.id]
        out.push(drawArrow(at, v === 'ok' ? OK_COLOR : v === 'wrong' ? WRONG_COLOR : flow))
      }
      if (practice.reveal) for (const an of answerArrows) out.push(drawArrow({ ...an, id: 'ans-' + an.id }, roleColor(an.role) ?? flow, { dashed: true }))
      else if (practice.result) for (const id of practice.result.missing) {
        const an = answerArrows.find((x) => x.id === id)
        if (an) out.push(drawArrow({ ...an, id: 'miss-' + an.id }, '#868e96', { dashed: true }))
      }
    } else if (showMarks) {
      for (const mk of fig.marks) {
        if (mk.kind !== 'earrow') continue
        out.push(drawArrow(mk, roleColor(mk.role) ?? flow, { selected: sel.mark === mk.id, hit: true }))
      }
    }
    if (!hideMarks) {
      for (const mk of fig.marks) {
        if (mk.kind !== 'symbol') continue
        const pos = symbolPosition(fig, mk)
        if (!pos) continue
        out.push(<SymbolShape key={mk.id} mk={mk} at={pos} color={roleColor(mk.role) ?? ink} selected={sel.mark === mk.id} />)
      }
    }
    return out
  }

  const answerCount = answerArrows.length

  return (
    <div
      ref={rootRef}
      className={`figure${active ? ' active' : ''}${practice ? ' practicing' : ''}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      onFocus={() => activeFigure !== figureId && setUI({ activeFigure: figureId })}
      data-fig-root={figureId}
    >
      {active && (
        <>
          <ToolPalette
            legend={legend}
            canUndo={practice ? practice.attempts.length > 0 : undoRef.current.length > 0}
            canRedo={!practice && redoRef.current.length > 0}
            practiceOn={!!practice}
            practiceAvailable={answerCount > 0}
            onUndo={undo}
            onRedo={redo}
            onInsertMolecule={() => setDialog('insert')}
            onAutoLonePairs={autoLonePairsAction}
            onPractice={togglePractice}
            onDeleteFigure={() => {
              if (window.confirm('Delete this figure?')) onDelete()
            }}
            onToolChosen={() => setPending(null)}
            refocus={() => rootRef.current?.focus({ preventScroll: true })}
          />
          {contextRow()}
        </>
      )}
      <div
        ref={canvasRef}
        className={`fig-canvas tool-${practice ? 'earrow' : tool}`}
        style={{ width: FIG_W, height: fig.height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => {
          if (!dragRef.current && !pendingRef.current) {
            hoverRef.current = null
            setHover(null)
            setGhostPt(null)
          }
        }}
        onDoubleClick={onDoubleClick}
      >
        <svg width={FIG_W} height={fig.height} className="fig-svg">
          <line x1={MARGIN_X} y1={0} x2={MARGIN_X} y2={fig.height} className="margin-rule" />
          {fig.items.map((it) =>
            it.kind === 'image' ? (
              <g key={it.id} className="fig-image">
                <image href={it.src} x={it.x} y={it.y} width={it.w} height={it.h} preserveAspectRatio="none">
                  {it.alt && <title>{it.alt}</title>}
                </image>
                <rect x={it.x} y={it.y} width={it.w} height={it.h} fill="transparent" data-hit="item" data-item={it.id} style={{ pointerEvents: 'all' }} />
              </g>
            ) : null,
          )}
          {fig.items.map((it) => {
            if (it.kind === 'mol') {
              return (
                <MoleculeView
                  key={it.id}
                  mol={it}
                  ink={ink}
                  colorOf={(t: TargetRef) =>
                    t.t === 'atom' ? colorMap.get(`a:${it.id}:${t.atom}`) : t.t === 'bond' ? colorMap.get(`b:${it.id}:${t.bond}`) : colorMap.get(`l:${it.id}:${t.atom}:${t.i}`)
                  }
                />
              )
            }
            const isSel = selItems.includes(it.id)
            if (it.kind === 'arrow') return <ArrowShape key={it.id} it={it} ink={ink} selected={isSel} />
            if (it.kind === 'bracket') return <BracketShape key={it.id} it={it} ink={ink} selected={isSel} />
            if (it.kind === 'plus')
              return (
                <g key={it.id}>
                  <text x={it.x} y={it.y} fontSize={18} textAnchor="middle" dominantBaseline="central" fill={ink}>
                    +
                  </text>
                  <circle cx={it.x} cy={it.y} r={10} fill="transparent" data-hit="item" data-item={it.id} style={{ pointerEvents: 'all' }} />
                </g>
              )
            return null
          })}
          {marksLayer()}
          {fig.items.map((it) => {
            if (it.kind !== 'text' || !it.pointer) return null
            const ptr = textPointer(fig, it, textHeights[it.id] ?? 20)
            if (!ptr) return null
            const c = roleColor(it.role) ?? 'var(--muted)'
            return (
              <g key={'ptr' + it.id} className="pointer-line">
                <line x1={ptr.from.x} y1={ptr.from.y} x2={ptr.to.x} y2={ptr.to.y} stroke={c} strokeWidth={0.9} strokeDasharray={it.style === 'label' ? '2 2' : undefined} />
                <circle cx={ptr.to.x} cy={ptr.to.y} r={1.9} fill={c} />
              </g>
            )
          })}
          {hoverOverlay()}
          {ghost()}
          {selectionOverlay()}
          {previews()}
        </svg>
        {fig.items.map((it) =>
          it.kind === 'text' ? (
            <TextBox
              key={it.id}
              item={it}
              color={roleColor(it.role) ?? (it.style === 'label' ? 'var(--muted)' : 'var(--ink)')}
              selected={selItems.includes(it.id)}
              editing={editingText === it.id}
              onBodyPointerDown={onTextBodyPointerDown}
              onStartEdit={(t) => {
                if (practice) return
                select([t.id])
                setEditingText(t.id)
              }}
              onCommitText={(t, text) => {
                setEditingText(null)
                const f = cur()
                if (!text.trim()) commit({ ...f, items: f.items.filter((x) => x.id !== t.id) })
                else if (text !== t.text) commit(E.updateItem(f, t.id, (x) => ({ ...(x as TextItem), text })))
              }}
              onResizeStart={(e, t, side) => {
                e.stopPropagation()
                focusFigure()
                dragRef.current = { type: 'resizeText', id: t.id, side, sx: local(e).x, orig: t, moved: false }
                canvasRef.current?.setPointerCapture?.(e.pointerId)
              }}
              onPointerHandleStart={(e, t) => {
                e.stopPropagation()
                focusFigure()
                const p = local(e)
                dragRef.current = { type: 'pointerText', id: t.id, x: p.x, y: p.y }
                canvasRef.current?.setPointerCapture?.(e.pointerId)
              }}
              onMeasure={(id, h) => setTextHeights((m) => (m[id] === h ? m : { ...m, [id]: h }))}
            />
          ) : null,
        )}
        {fig.items.map((it) => (it.kind === 'arrow' && (it.above || it.below) ? <ArrowLabels key={'lab' + it.id} it={it} selected={selItems.includes(it.id)} /> : null))}
      </div>
      <div
        className="fig-resize"
        title="Drag to change the figure's height"
        onPointerDown={(e) => {
          e.stopPropagation()
          focusFigure()
          dragRef.current = { type: 'figHeight', sy: e.clientY, orig: fig.height, moved: false }
          canvasRef.current?.setPointerCapture?.(e.pointerId)
        }}
      />
      {dialog && (
        <InsertMoleculeDialog title={dialog === 'replace' ? 'Replace molecule' : 'Insert molecule'} onClose={() => setDialog(null)} onInsert={onInsertMolecule} />
      )}
    </div>
  )
}
