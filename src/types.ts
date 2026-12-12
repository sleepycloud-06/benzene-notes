// Core data types. Every structure is data (atoms, bonds, coordinates),
// and every mark points at the thing it annotates (an atom, bond, lone pair, mark or item).

export type RoleKey = 'electronFlow' | 'participates' | 'bondFormed' | 'leavingGroup' | 'label'

export interface Role {
  key: RoleKey
  name: string
  color: string
}

export interface Atom {
  id: string
  el: string
  x: number // figure coordinates, px
  y: number
  charge: number
  /** Number of lone pairs to draw. undefined = not shown. */
  lp?: number
  /** Force the H of a label like "HO" to the left (true) or right (false). */
  hLeft?: boolean
  /** Write the element symbol even for a carbon (e.g. "H3C", or the C of C≡O). */
  showLabel?: boolean
  /** Hydrogens drawn on this atom when they differ from the valence rules (e.g. an exercise
   *  that leaves formal charges out). undefined = follow the rules. */
  h?: number
}

/** Drawing style of a single bond. wedge/hash/wavy carry stereo meaning; dashed (partial) and bold are display styles. */
export type BondStyle = 'wedge' | 'hash' | 'dashed' | 'wavy' | 'bold'

export interface Bond {
  id: string
  a: string // begin atom (narrow end for wedges/hashes)
  b: string
  order: 1 | 2 | 3
  stereo?: BondStyle | null
}

export interface MolItem {
  kind: 'mol'
  id: string
  atoms: Atom[]
  bonds: Bond[]
  name?: string
  showCIP?: boolean
  /** Cached R/S labels by atom id (computed by RDKit). */
  cip?: Record<string, 'R' | 'S'>
  /** Cached E/Z labels by bond id (computed by RDKit). */
  ez?: Record<string, 'E' | 'Z'>
}

export type TextStyle = 'label' | 'note' | 'reagent'

export interface TextItem {
  kind: 'text'
  id: string
  x: number
  y: number
  w: number
  text: string
  style: TextStyle
  role?: RoleKey | null
  pointer?: Anchor | null
  /** Centered lines (captions under structures). Default: left-aligned. */
  align?: 'center'
}

export type ArrowType = 'forward' | 'equilibrium' | 'resonance' | 'retro'

export interface ArrowItem {
  kind: 'arrow'
  id: string
  x1: number
  y1: number
  x2: number
  y2: number
  type: ArrowType
  /** Reagents written above the arrow (text box syntax: $\ce{…}$, **bold**, one step per line). */
  above?: string
  /** Conditions written below the arrow (solvent, temperature, time…). */
  below?: string
}

/** A picture on a figure: an imported drawing or a spectrum. `src` is a data: URL. */
export interface ImageItem {
  kind: 'image'
  id: string
  x: number
  y: number
  w: number
  h: number
  src: string
  alt?: string
}

export interface PlusItem {
  kind: 'plus'
  id: string
  x: number
  y: number
}

export type BracketStyle = 'square' | 'round' | 'ts'

export interface BracketItem {
  kind: 'bracket'
  id: string
  x: number
  y: number
  w: number
  h: number
  style: BracketStyle
}

export type FigItem = MolItem | TextItem | ArrowItem | PlusItem | BracketItem | ImageItem

export type Anchor =
  | { t: 'atom'; mol: string; atom: string }
  | { t: 'bond'; mol: string; bond: string }
  | { t: 'lp'; mol: string; atom: string; i: number }
  | { t: 'mark'; mark: string }
  | { t: 'item'; item: string }

export interface ColorMark {
  kind: 'color'
  id: string
  role: RoleKey
  target: Anchor // atom, bond or lone pair
}

export interface ArrowMark {
  kind: 'earrow'
  id: string
  role: RoleKey
  from: Anchor
  to: Anchor
  head: 'full' | 'half'
  bend: number // signed; negative bends to the left of the from→to direction
}

export type SymbolKind = 'dplus' | 'dminus' | 'radical'

/** δ+, δ− or a radical dot drawn next to an atom (display only; it does not change valence). */
export interface SymbolMark {
  kind: 'symbol'
  id: string
  symbol: SymbolKind
  target: Anchor
  role?: RoleKey | null
}

export type Mark = ColorMark | ArrowMark | SymbolMark

export interface Figure {
  id: string
  height: number
  items: FigItem[]
  marks: Mark[]
}

export type GridStyle = 'squares' | 'dots' | 'lines' | 'blank'

export interface Page {
  id: string
  title: string
  markdown: string
  figures: Record<string, Figure>
  updatedAt: number
}

export interface Notebook {
  version: 1
  id: string
  title: string
  pages: Page[]
  legend: Role[]
  grid: GridStyle
  printGrid: boolean
}

/** What the start page shows about a notebook without loading it. */
export interface NotebookMeta {
  id: string
  title: string
  updatedAt: number
  pageCount: number
  figureCount: number
  snippet: string
  thumb?: MolItem | null
}
