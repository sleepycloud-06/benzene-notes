// The figure tool palette. It floats over the page and can be dragged anywhere by its
// grip; dropped beside the page it docks there and turns vertical (two columns, like
// ChemDraw). Buttons with a small corner triangle hold a family of tools: choose the
// tool, then click it again (or press and hold, or right-click) to open the family.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Eraser, GraduationCap, GripVertical, Hexagon, Magnet, MousePointer2, Redo, Trash2, Undo } from 'lucide-react'
import type { ArrowType, BracketStyle, Role, RoleKey, TextStyle } from '../types'
import { useTools, type Dock, type ToolId, type ToolPrefs } from './toolStore'
import { BOND_KINDS, BOND_NAMES, RING_KINDS, RING_NAMES, type BondKind, type ChargeKind, type RingKind } from './edit'
import {
  AutoLonePairsIcon,
  BondIcon,
  BracketIcon,
  ChainIcon,
  ChargeIcon,
  EArrowIcon,
  ElementIcon,
  LonePairIcon,
  RingIcon,
  RoleIcon,
  RxnIcon,
  TextStyleIcon,
} from './icons'

export const TOOL_HINTS: Record<ToolId, string> = {
  select: 'Select: click to select, Shift-click to add, drag on empty space for a box selection, drag to move. ⌘C/⌘V copy and paste, ⌘D duplicates.',
  erase: 'Eraser: click or drag over atoms, bonds, lone pairs, marks and items to delete them.',
  bond: 'Bond: click empty space for a bond, click an atom to add one, drag from an atom to aim it (snaps to 15°), click a bond to change it. Hover an atom and type O, N, S, F, Cl (l), Br (r)…',
  chain: 'Chain: drag from an atom or from empty space to draw a zigzag chain; the count shows as you drag.',
  ring: 'Ring: click empty space to place it, click an atom to attach it there, click a bond to fuse a ring onto it.',
  element: 'Element: click an atom to change it, or click empty space to place a lone atom.',
  text: 'Text box: click to add one, then type. It wraps on its own; drag the side handles to change the width.',
  charge: 'Charges: click an atom to add the charge or symbol; click again to remove it.',
  lp: 'Lone pairs: click an atom to add a lone pair (cycles 1–4, then off).',
  earrow: 'Electron arrow: drag from a lone pair, bond or atom to the atom or bond the electrons go to.',
  rxn: 'Reaction arrows: drag to draw one, then type its reagents (Shift+Enter for the next step); plus sign: click to place.',
  bracket: 'Brackets: drag a box, or click a molecule to bracket it. Select a bracket to resize it from its corner.',
  role: 'Color by role: click atoms, bonds, lone pairs or text boxes. Click again to remove.',
}

type Variant = { value: string; title: string; icon: React.ReactNode }

interface Props {
  legend: Role[]
  canUndo: boolean
  canRedo: boolean
  practiceOn: boolean
  practiceAvailable: boolean
  onUndo: () => void
  onRedo: () => void
  onInsertMolecule: () => void
  onAutoLonePairs: () => void
  onPractice: () => void
  onDeleteFigure: () => void
  onToolChosen: (t: ToolId) => void
  refocus: () => void
}

const ELEMENTS = ['C', 'H', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'B', 'Si']
const CHARGES: { value: ChargeKind; title: string }[] = [
  { value: 'plus', title: 'Positive charge' },
  { value: 'minus', title: 'Negative charge' },
  { value: 'dplus', title: 'Partial positive (δ+)' },
  { value: 'dminus', title: 'Partial negative (δ−)' },
  { value: 'radical', title: 'Radical (unpaired electron)' },
]
const RXNS: { value: ArrowType | 'plus'; title: string }[] = [
  { value: 'forward', title: 'Reaction arrow' },
  { value: 'equilibrium', title: 'Equilibrium arrows' },
  { value: 'resonance', title: 'Resonance arrow' },
  { value: 'retro', title: 'Retrosynthesis arrow' },
  { value: 'plus', title: 'Plus sign' },
]
const BRACKETS: { value: BracketStyle; title: string }[] = [
  { value: 'square', title: 'Square brackets' },
  { value: 'round', title: 'Parentheses' },
  { value: 'ts', title: 'Transition state [ ]‡' },
]
const TEXTS: { value: TextStyle; title: string }[] = [
  { value: 'label', title: 'Label (small, italic)' },
  { value: 'note', title: 'Note' },
  { value: 'reagent', title: 'Reagent (centered, over an arrow)' },
]

interface GroupDef {
  id: ToolId
  title: string
  pref?: keyof ToolPrefs
  variants?: Variant[]
  cols?: number
  icon: (t: ToolPrefs, legend: Role[]) => React.ReactNode
}

function groups(legend: Role[]): GroupDef[] {
  return [
    { id: 'select', title: 'Select and move (V)', icon: () => <MousePointer2 size={17} /> },
    { id: 'erase', title: 'Eraser (X)', icon: () => <Eraser size={17} /> },
    {
      id: 'bond',
      title: 'Bonds (B)',
      pref: 'bond',
      cols: 4,
      variants: BOND_KINDS.map((k) => ({ value: k, title: BOND_NAMES[k], icon: <BondIcon kind={k} /> })),
      icon: (t) => <BondIcon kind={t.bond} />,
    },
    { id: 'chain', title: 'Chain (drag to draw a zigzag chain)', icon: () => <ChainIcon /> },
    {
      id: 'ring',
      title: 'Rings (R)',
      pref: 'ring',
      cols: 5,
      variants: RING_KINDS.map((k) => ({ value: k, title: RING_NAMES[k], icon: <RingIcon kind={k} /> })),
      icon: (t) => <RingIcon kind={t.ring} />,
    },
    {
      id: 'element',
      title: 'Elements',
      pref: 'element',
      cols: 4,
      variants: ELEMENTS.map((el) => ({ value: el, title: el, icon: <ElementIcon el={el} /> })),
      icon: (t) => <ElementIcon el={t.element} />,
    },
    {
      id: 'text',
      title: 'Text box (T)',
      pref: 'textStyle',
      cols: 3,
      variants: TEXTS.map((s) => ({ value: s.value, title: s.title, icon: <TextStyleIcon style={s.value} /> })),
      icon: (t) => <TextStyleIcon style={t.textStyle} />,
    },
    {
      id: 'charge',
      title: 'Charges and partial charges',
      pref: 'charge',
      cols: 5,
      variants: CHARGES.map((c) => ({ value: c.value, title: c.title, icon: <ChargeIcon kind={c.value} /> })),
      icon: (t) => <ChargeIcon kind={t.charge} />,
    },
    { id: 'lp', title: 'Lone pairs', icon: () => <LonePairIcon /> },
    {
      id: 'earrow',
      title: 'Electron arrows (A)',
      pref: 'earrow',
      cols: 2,
      variants: [
        { value: 'full', title: 'Electron pair (full head)', icon: <EArrowIcon /> },
        { value: 'half', title: 'Single electron (fishhook)', icon: <EArrowIcon half /> },
      ],
      icon: (t) => <EArrowIcon half={t.earrow === 'half'} />,
    },
    {
      id: 'rxn',
      title: 'Reaction arrows and plus',
      pref: 'rxn',
      cols: 5,
      variants: RXNS.map((r) => ({ value: r.value, title: r.title, icon: <RxnIcon kind={r.value} /> })),
      icon: (t) => <RxnIcon kind={t.rxn} />,
    },
    {
      id: 'bracket',
      title: 'Brackets',
      pref: 'bracket',
      cols: 3,
      variants: BRACKETS.map((b) => ({ value: b.value, title: b.title, icon: <BracketIcon style={b.value} /> })),
      icon: (t) => <BracketIcon style={t.bracket} />,
    },
    {
      id: 'role',
      title: 'Color by role',
      pref: 'role',
      cols: 1,
      variants: legend.map((r) => ({
        value: r.key,
        title: r.name,
        icon: (
          <span className="fly-role">
            <span className="dot" style={{ background: r.color }} />
            {r.name}
          </span>
        ),
      })),
      icon: (t, lg) => <RoleIcon color={lg.find((r) => r.key === t.role)?.color ?? '#888'} />,
    },
  ]
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v))
}

type Placed = { x: number; y: number; side: 'left' | 'right' | null }

function placement(dock: Dock, w: number, h: number): Placed {
  const page = document.querySelector('.page')?.getBoundingClientRect()
  const main = document.querySelector('.main')?.getBoundingClientRect()
  const topbar = document.querySelector('.topbar')?.getBoundingClientRect()
  const minX = (main?.left ?? 0) + 6
  const maxX = Math.max(minX, window.innerWidth - w - 6)
  const minY = (topbar?.bottom ?? 0) + 8
  const maxY = Math.max(minY, window.innerHeight - h - 6)
  let x = dock.x
  let side: Placed['side'] = null
  if (page && dock.mode !== 'float') {
    const leftX = page.left - w - 12
    const rightX = page.right + 12
    const leftFits = leftX >= minX
    const rightFits = rightX + w <= window.innerWidth - 6
    // use the chosen side; if it has no room but the other side does, go there
    if (dock.mode === 'left') side = leftFits || !rightFits ? 'left' : 'right'
    else side = rightFits || !leftFits ? 'right' : 'left'
    x = side === 'left' ? leftX : rightX
  }
  return { x: clamp(x, minX, maxX), y: clamp(dock.y, minY, maxY), side }
}

export function ToolPalette(p: Props) {
  const tools = useTools()
  const [open, setOpen] = useState<ToolId | null>(null)
  const [live, setLive] = useState<{ x: number; y: number } | null>(null)
  const [zone, setZone] = useState<'left' | 'right' | null>(null)
  const [pos, setPos] = useState<Placed | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dx: number; dy: number } | null>(null)
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; long: boolean }>({ timer: null, long: false })
  const vertical = tools.dock.mode !== 'float'
  const defs = groups(p.legend)

  // place the palette (and keep it placed when the window changes size)
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current
      if (!el) return
      setPos(placement(tools.dock, el.offsetWidth, el.offsetHeight))
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [tools.dock, vertical, p.legend.length])

  // close an open family on outside clicks and Escape
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(null)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(null)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const choose = (id: ToolId) => {
    tools.set({ tool: id })
    p.onToolChosen(id)
  }

  const onGroupClick = (g: GroupDef) => {
    if (press.current.long) {
      press.current.long = false
      return
    }
    const active = tools.tool === g.id
    if (active && g.variants?.length) setOpen(open === g.id ? null : g.id)
    else {
      choose(g.id)
      setOpen(null)
    }
    p.refocus()
  }

  const pickVariant = (g: GroupDef, v: string) => {
    if (g.pref) tools.set({ [g.pref]: v } as Partial<ToolPrefs>)
    choose(g.id)
    setOpen(null)
    p.refocus()
  }

  const otherElement = () => {
    const s = window.prompt('Element symbol (for example Na, Mg, Se):', '')
    const el = s?.trim()
    if (!el) return
    const sym = el.charAt(0).toUpperCase() + el.slice(1).toLowerCase()
    if (!/^[A-Z][a-z]?$/.test(sym)) return
    tools.set({ element: sym })
    choose('element')
    setOpen(null)
  }

  // ---------- dragging by the grip ----------
  const onGripDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    const r = ref.current!.getBoundingClientRect()
    drag.current = { dx: e.clientX - r.left, dy: e.clientY - r.top }
    setOpen(null)
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onGripMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    setLive({ x: e.clientX - d.dx, y: e.clientY - d.dy })
    const page = document.querySelector('.page')?.getBoundingClientRect()
    if (!page) return setZone(null)
    if (e.clientX < page.left + 28) setZone('left')
    else if (e.clientX > page.right - 28) setZone('right')
    else setZone(null)
  }
  const onGripUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    try {
      ;(e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId)
    } catch {
      /* not captured */
    }
    if (!d || !live) {
      setLive(null)
      setZone(null)
      return
    }
    const next: Dock = zone ? { mode: zone, x: 0, y: live.y } : { mode: 'float', x: live.x, y: live.y }
    setLive(null)
    setZone(null)
    tools.set({ dock: next })
    p.refocus()
  }

  const dockSide = pos?.side ?? (tools.dock.mode === 'float' ? null : tools.dock.mode)
  const flySide = dockSide === 'left' ? 'right' : dockSide === 'right' ? 'left' : (pos?.y ?? 0) > window.innerHeight - 260 ? 'up' : 'down'

  const groupButton = (g: GroupDef, index: number) => {
    const active = tools.tool === g.id
    const has = !!g.variants?.length
    const cur = g.pref ? String(tools[g.pref]) : ''
    return (
      <div key={g.id} className={`ft-cell col${index % 2}`}>
        <button
          type="button"
          tabIndex={-1}
          className={`ft-btn${active ? ' active' : ''}${has ? ' group' : ''}${open === g.id ? ' open' : ''}`}
          title={has ? `${g.title} · click again for more` : g.title}
          aria-label={g.title}
          data-tool={g.id}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={() => {
            if (!has) return
            press.current.long = false
            if (press.current.timer) clearTimeout(press.current.timer)
            press.current.timer = setTimeout(() => {
              press.current.long = true
              choose(g.id)
              setOpen(g.id)
            }, 420)
          }}
          onPointerUp={() => press.current.timer && clearTimeout(press.current.timer)}
          onPointerLeave={() => press.current.timer && clearTimeout(press.current.timer)}
          onContextMenu={(e) => {
            if (!has) return
            e.preventDefault()
            choose(g.id)
            setOpen(g.id)
          }}
          onClick={() => onGroupClick(g)}
        >
          {g.icon(tools, p.legend)}
        </button>
        {open === g.id && g.variants && (
          <div
            className={`ft-flyout fly-${flySide}${g.id === 'role' ? ' list' : ''}`}
            style={{ gridTemplateColumns: `repeat(${g.cols ?? 4}, auto)` }}
            role="menu"
            data-flyout={g.id}
          >
            {g.variants.map((v) => (
              <button
                key={v.value}
                type="button"
                tabIndex={-1}
                className={`ft-btn${cur === v.value ? ' active' : ''}${g.id === 'role' ? ' wide' : ''}`}
                title={v.title}
                aria-label={v.title}
                data-variant={v.value}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickVariant(g, v.value)}
              >
                {v.icon}
              </button>
            ))}
            {g.id === 'element' && (
              <button type="button" tabIndex={-1} className="ft-btn" title="Other element…" onMouseDown={(e) => e.preventDefault()} onClick={otherElement}>
                <span className="glyph small">…</span>
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const action = (key: string, title: string, icon: React.ReactNode, onClick: () => void, opts: { disabled?: boolean; on?: boolean } = {}) => (
    <div key={key} className="ft-cell action">
      <button
        type="button"
        tabIndex={-1}
        className={`ft-btn${opts.on ? ' active' : ''}`}
        title={title}
        aria-label={title}
        data-action={key}
        disabled={opts.disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          onClick()
          p.refocus()
        }}
      >
        {icon}
      </button>
    </div>
  )

  const at = live ?? pos ?? { x: -9999, y: -9999 }
  const page = zone ? document.querySelector('.page')?.getBoundingClientRect() : null
  const topbarBottom = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0

  return createPortal(
    <>
      {zone && page && (
        <div
          className="dock-zone"
          style={{
            left: zone === 'left' ? page.left - 8 : page.right + 2,
            top: Math.max(page.top, topbarBottom),
            height: Math.min(page.bottom, window.innerHeight) - Math.max(page.top, topbarBottom),
          }}
        />
      )}
      <div
        ref={ref}
        className={`tool-palette ${vertical ? 'vertical' : 'horizontal'}${live ? ' dragging' : ''}`}
        style={{ left: at.x, top: at.y, maxWidth: vertical ? undefined : Math.max(240, window.innerWidth - at.x - 8) }}
        onPointerDown={(e) => e.stopPropagation()}
        data-dock={tools.dock.mode}
      >
        <div
          className="ft-grip"
          title="Drag to move. Drop beside the page to dock it there."
          onPointerDown={onGripDown}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onMouseDown={(e) => e.preventDefault()}
        >
          <GripVertical size={14} />
        </div>
        <div className="ft-tools">{defs.map(groupButton)}</div>
        <div className="ft-divider" />
        <div className="ft-tools">
          {action('insert', 'Insert molecule by name or SMILES (M)', <Hexagon size={17} />, p.onInsertMolecule)}
          {action('autolp', 'Show or hide lone pairs from valence rules', <AutoLonePairsIcon />, p.onAutoLonePairs)}
          {action(
            'practice',
            p.practiceAvailable || p.practiceOn ? 'Practice: hide the electron arrows and draw them yourself' : 'Practice needs electron arrows in this figure',
            <GraduationCap size={17} />,
            p.onPractice,
            { on: p.practiceOn, disabled: !p.practiceAvailable && !p.practiceOn },
          )}
          {action('snap', 'Snap to grid', <Magnet size={16} />, () => tools.set({ snap: !tools.snap }), { on: tools.snap })}
          {action('undo', 'Undo (⌘Z)', <Undo size={16} />, p.onUndo, { disabled: !p.canUndo })}
          {action('redo', 'Redo (⇧⌘Z)', <Redo size={16} />, p.onRedo, { disabled: !p.canRedo })}
          {action('delete', 'Delete this figure', <Trash2 size={16} />, p.onDeleteFigure)}
        </div>
      </div>
    </>,
    document.body,
  )
}

export type { BondKind, ChargeKind, RingKind, RoleKey }
