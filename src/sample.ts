// The notebook you see on first launch: a welcome page and an annotated SN2 page.
import type { Figure, Notebook, Role } from './types'
import { uid } from './chem/model'

export const DEFAULT_LEGEND: Role[] = [
  { key: 'electronFlow', name: 'Electron flow', color: '#c2255c' },
  { key: 'participates', name: 'Participates', color: '#1864ab' },
  { key: 'bondFormed', name: 'Bond formed', color: '#2f9e44' },
  { key: 'leavingGroup', name: 'Leaving group', color: '#e8590c' },
  { key: 'label', name: 'Label', color: '#5a6475' },
]

const practiceFigure: Figure = {
  id: 'fig-practice',
  height: 168,
  items: [
    {
      kind: 'mol',
      id: 'm-benz',
      name: 'benzene',
      atoms: [
        { id: 'z0', el: 'C', x: 150, y: 54, charge: 0 },
        { id: 'z1', el: 'C', x: 176, y: 69, charge: 0 },
        { id: 'z2', el: 'C', x: 176, y: 99, charge: 0 },
        { id: 'z3', el: 'C', x: 150, y: 114, charge: 0 },
        { id: 'z4', el: 'C', x: 124, y: 99, charge: 0 },
        { id: 'z5', el: 'C', x: 124, y: 69, charge: 0 },
      ],
      bonds: [
        { id: 'zb0', a: 'z0', b: 'z1', order: 2 },
        { id: 'zb1', a: 'z1', b: 'z2', order: 1 },
        { id: 'zb2', a: 'z2', b: 'z3', order: 2 },
        { id: 'zb3', a: 'z3', b: 'z4', order: 1 },
        { id: 'zb4', a: 'z4', b: 'z5', order: 2 },
        { id: 'zb5', a: 'z5', b: 'z0', order: 1 },
      ],
    },
    {
      kind: 'text',
      id: 't-try',
      x: 228,
      y: 44,
      w: 330,
      style: 'note',
      role: null,
      pointer: null,
      text: 'Try it: click this figure and the tool palette appears beside the page. Pick the bond tool and click a ring atom to grow a chain; hover an atom and press O, N or l (Cl). Click a ring button twice to see more rings.',
    },
  ],
  marks: [],
}

const sn2Figure: Figure = {
  id: 'fig-sn2',
  height: 192,
  items: [
    { kind: 'mol', id: 'm-oh', name: 'hydroxide', atoms: [{ id: 'o1', el: 'O', x: 80, y: 100, charge: -1, lp: 3, hLeft: true }], bonds: [] },
    {
      kind: 'mol',
      id: 'm-sub',
      name: '(S)-2-bromobutane',
      atoms: [
        { id: 'c2', el: 'C', x: 190, y: 100, charge: 0 },
        { id: 'br', el: 'Br', x: 226, y: 100, charge: 0 },
        { id: 'h', el: 'H', x: 176.5, y: 71, charge: 0 },
        { id: 'c1', el: 'C', x: 159.9, y: 110.9, charge: 0 },
        { id: 'c3', el: 'C', x: 179.1, y: 130.1, charge: 0 },
        { id: 'c4', el: 'C', x: 199.7, y: 154.6, charge: 0 },
      ],
      bonds: [
        { id: 'b-cbr', a: 'c2', b: 'br', order: 1 },
        { id: 'b-ch', a: 'c2', b: 'h', order: 1 },
        { id: 'b-c1', a: 'c2', b: 'c1', order: 1, stereo: 'hash' },
        { id: 'b-c3', a: 'c2', b: 'c3', order: 1, stereo: 'wedge' },
        { id: 'b-c34', a: 'c3', b: 'c4', order: 1 },
      ],
    },
    { kind: 'arrow', id: 'r1', x1: 264, y1: 100, x2: 334, y2: 100, type: 'forward' },
    {
      kind: 'mol',
      id: 'm-prod',
      name: '(R)-butan-2-ol',
      atoms: [
        { id: 'pc2', el: 'C', x: 440, y: 100, charge: 0 },
        { id: 'po', el: 'O', x: 404, y: 100, charge: 0 },
        { id: 'ph', el: 'H', x: 453.5, y: 71, charge: 0 },
        { id: 'pc1', el: 'C', x: 470.1, y: 110.9, charge: 0 },
        { id: 'pc3', el: 'C', x: 450.9, y: 130.1, charge: 0 },
        { id: 'pc4', el: 'C', x: 430.3, y: 154.6, charge: 0 },
      ],
      bonds: [
        { id: 'b-co', a: 'pc2', b: 'po', order: 1 },
        { id: 'b-ph', a: 'pc2', b: 'ph', order: 1 },
        { id: 'b-pc1', a: 'pc2', b: 'pc1', order: 1, stereo: 'hash' },
        { id: 'b-pc3', a: 'pc2', b: 'pc3', order: 1, stereo: 'wedge' },
        { id: 'b-pc34', a: 'pc3', b: 'pc4', order: 1 },
      ],
    },
    { kind: 'plus', id: 'plus1', x: 500, y: 100 },
    { kind: 'mol', id: 'm-br', name: 'bromide', atoms: [{ id: 'b1', el: 'Br', x: 540, y: 100, charge: -1, lp: 4 }], bonds: [] },
    {
      kind: 'text',
      id: 't-label',
      x: 88,
      y: 10,
      w: 118,
      style: 'label',
      role: 'label',
      text: 'SN2 · concerted · backside attack',
      pointer: { t: 'mark', mark: 'k-e1' },
    },
    { kind: 'text', id: 't-dmso', x: 254, y: 76, w: 90, style: 'reagent', role: null, text: 'DMSO', pointer: null },
    {
      kind: 'text',
      id: 't-trap',
      x: 612,
      y: 36,
      w: 190,
      style: 'note',
      role: null,
      text: 'Trap: inversion only shows up at a stereocenter.',
      pointer: { t: 'atom', mol: 'm-prod', atom: 'pc2' },
    },
  ],
  marks: [
    { kind: 'color', id: 'k-lp', role: 'participates', target: { t: 'lp', mol: 'm-oh', atom: 'o1', i: 0 } },
    { kind: 'color', id: 'k-cbr', role: 'participates', target: { t: 'bond', mol: 'm-sub', bond: 'b-cbr' } },
    { kind: 'color', id: 'k-co', role: 'bondFormed', target: { t: 'bond', mol: 'm-prod', bond: 'b-co' } },
    { kind: 'color', id: 'k-lg1', role: 'leavingGroup', target: { t: 'atom', mol: 'm-sub', atom: 'br' } },
    { kind: 'color', id: 'k-lg2', role: 'leavingGroup', target: { t: 'atom', mol: 'm-br', atom: 'b1' } },
    {
      kind: 'earrow',
      id: 'k-e1',
      role: 'electronFlow',
      from: { t: 'lp', mol: 'm-oh', atom: 'o1', i: 0 },
      to: { t: 'atom', mol: 'm-sub', atom: 'c2' },
      head: 'full',
      bend: -0.42,
    },
    {
      kind: 'earrow',
      id: 'k-e2',
      role: 'electronFlow',
      from: { t: 'bond', mol: 'm-sub', bond: 'b-cbr' },
      to: { t: 'atom', mol: 'm-sub', atom: 'br' },
      head: 'full',
      bend: -0.8,
    },
  ],
}

const WELCOME_MD = `This is **Benzene v0.2**, your chemistry notebook. Everything you type is saved automatically in this browser.

## Try it

- Write normally. Markdown works as you type: \`## \` starts a heading, \`**bold**\`, \`==highlight==\`, and \`$\\ce{H2SO4}$\` becomes $\\ce{H2SO4}$.
- Press **⌘M** (Ctrl+M on Windows) or the hexagon button to insert a molecule by name or SMILES, such as \`aspirin\` or \`CC(C)(C)Br\`.
- Click a figure to bring up the tool palette. Drag it by its grip; drop it beside the page and it docks there. Buttons with a small corner triangle hold more tools: click once to choose, click again to open the family.
- Press **⌘E** (Ctrl+E) to see the Markdown behind this page.
- Go back to the start page (the house button in the sidebar) to switch notebooks, start a new one, or search all your notes, including by structure.

![Practice](figure:fig-practice)

> [!key] See an annotated example
> Open the **SN2 reactions** page in the sidebar.
`

const SN2_MD = `Backside attack in one step; the configuration ==inverts (Walden inversion)==.

## Mechanism

![SN2 step](figure:fig-sn2)

Rate = k[RX][$\\ce{Nu-}$]: second order, so the reaction happens in one step. Steric hindrance at the carbon slows it down, so methyl ($\\ce{CH3X}$) and primary substrates react fastest; tertiary substrates don't react by SN2.

> [!trap] Inversion is easy to miss
> It only shows up when the carbon being attacked is a stereocenter.

## Practice

> [!question]- Predict the product of (S)-2-bromobutane with NaCN in DMSO.
> (R)-2-methylbutanenitrile, by SN2 with inversion: CN takes bromine's place from the back side.
`

export function blankNotebook(title = 'Untitled notebook'): Notebook {
  return {
    version: 1,
    id: uid('nb'),
    title,
    legend: DEFAULT_LEGEND,
    grid: 'squares',
    printGrid: false,
    pages: [{ id: uid('p'), title: 'Untitled page', markdown: '', figures: {}, updatedAt: Date.now() }],
  }
}

export function sampleNotebook(): Notebook {
  const now = Date.now()
  return {
    version: 1,
    id: 'nb-chem220',
    title: 'Chem 220',
    legend: DEFAULT_LEGEND,
    grid: 'squares',
    printGrid: false,
    pages: [
      { id: 'p-welcome', title: 'Welcome', markdown: WELCOME_MD, figures: { 'fig-practice': practiceFigure }, updatedAt: now },
      { id: 'p-sn2', title: 'SN2 reactions', markdown: SN2_MD, figures: { 'fig-sn2': sn2Figure }, updatedAt: now },
    ],
  }
}
