// The figure tool palette's state. It is shared by every figure (like ChemDraw's
// palette) and remembered between visits in localStorage.
import { create } from 'zustand'
import type { ArrowType, BracketStyle, RoleKey, TextStyle } from '../types'
import type { BondKind, ChargeKind, RingKind } from './edit'

export type ToolId = 'select' | 'erase' | 'bond' | 'chain' | 'ring' | 'element' | 'text' | 'charge' | 'lp' | 'earrow' | 'rxn' | 'bracket' | 'role'
export type RxnKind = ArrowType | 'plus'
export type DockMode = 'float' | 'left' | 'right'

export interface Dock {
  mode: DockMode
  /** Viewport position of the palette's top-left corner (x is ignored when docked). */
  x: number
  y: number
}

export interface ToolPrefs {
  tool: ToolId
  bond: BondKind
  ring: RingKind
  element: string
  charge: ChargeKind
  earrow: 'full' | 'half'
  rxn: RxnKind
  bracket: BracketStyle
  textStyle: TextStyle
  role: RoleKey
  snap: boolean
  dock: Dock
}

interface ToolState extends ToolPrefs {
  set: (p: Partial<ToolPrefs>) => void
}

const STORAGE_KEY = 'benzene:tools'

export const DEFAULT_TOOLS: ToolPrefs = {
  tool: 'select',
  bond: 'single',
  ring: 'benzene',
  element: 'O',
  charge: 'plus',
  earrow: 'full',
  rxn: 'forward',
  bracket: 'square',
  textStyle: 'label',
  role: 'participates',
  snap: true,
  dock: { mode: 'left', x: 0, y: 132 },
}

function load(): ToolPrefs {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_TOOLS
    const saved = JSON.parse(raw)
    return { ...DEFAULT_TOOLS, ...saved, dock: { ...DEFAULT_TOOLS.dock, ...(saved.dock ?? {}) } }
  } catch {
    return DEFAULT_TOOLS
  }
}

export const useTools = create<ToolState>((set, get) => ({
  ...load(),
  set: (p) => {
    set(p)
    try {
      const { set: _ignored, ...prefs } = get()
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
      /* storage unavailable: keep the choice for this session only */
    }
  },
}))
