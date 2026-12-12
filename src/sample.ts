// The notebook you see on first launch: a welcome page, an annotated SN2 page and a two-step synthesis.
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
    { kind: 'arrow', id: 'r1', x1: 264, y1: 100, x2: 334, y2: 100, type: 'forward', above: 'DMSO' },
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


const alkyneFigure: Figure = {
  id: 'fig-alkyne',
  height: 216,
  items: [
    { kind: 'mol', id: 'm-py', name: 'propyne', atoms: [{ id: 'py0', el: 'C', x: 40.0, y: 60.0, charge: 0 }, { id: 'py1', el: 'C', x: 70.0, y: 60.0, charge: 0 }, { id: 'py2', el: 'C', x: 100.0, y: 60.0, charge: 0 }], bonds: [{ id: 'pyb0', a: 'py0', b: 'py1', order: 1 }, { id: 'pyb1', a: 'py1', b: 'py2', order: 3 }] },
    { kind: 'mol', id: 'm-pn', name: '2-pentyne', atoms: [{ id: 'pn0', el: 'C', x: 273.0, y: 64.8, charge: 0 }, { id: 'pn1', el: 'C', x: 302.5, y: 59.6, charge: 0 }, { id: 'pn2', el: 'C', x: 332.1, y: 54.4, charge: 0 }, { id: 'pn3', el: 'C', x: 361.6, y: 49.1, charge: 0 }, { id: 'pn4', el: 'C', x: 380.9, y: 72.1, charge: 0 }], bonds: [{ id: 'pnb0', a: 'pn0', b: 'pn1', order: 1 }, { id: 'pnb1', a: 'pn1', b: 'pn2', order: 3 }, { id: 'pnb2', a: 'pn2', b: 'pn3', order: 1 }, { id: 'pnb3', a: 'pn3', b: 'pn4', order: 1 }] },
    { kind: 'mol', id: 'm-zp', name: '(Z)-2-pentene', atoms: [{ id: 'zp0', el: 'C', x: 650.1, y: 43.8, charge: 0 }, { id: 'zp1', el: 'C', x: 638.9, y: 71.7, charge: 0 }, { id: 'zp2', el: 'C', x: 609.2, y: 75.9, charge: 0 }, { id: 'zp3', el: 'C', x: 590.7, y: 52.2, charge: 0 }, { id: 'zp4', el: 'C', x: 561.0, y: 56.4, charge: 0 }], bonds: [{ id: 'zpb0', a: 'zp0', b: 'zp1', order: 1 }, { id: 'zpb1', a: 'zp1', b: 'zp2', order: 2 }, { id: 'zpb2', a: 'zp2', b: 'zp3', order: 1 }, { id: 'zpb3', a: 'zp3', b: 'zp4', order: 1 }] },
    { kind: 'mol', id: 'm-pq', name: '2-pentyne', atoms: [{ id: 'pq0', el: 'C', x: 273.0, y: 172.8, charge: 0 }, { id: 'pq1', el: 'C', x: 302.5, y: 167.6, charge: 0 }, { id: 'pq2', el: 'C', x: 332.1, y: 162.4, charge: 0 }, { id: 'pq3', el: 'C', x: 361.6, y: 157.1, charge: 0 }, { id: 'pq4', el: 'C', x: 380.9, y: 180.1, charge: 0 }], bonds: [{ id: 'pqb0', a: 'pq0', b: 'pq1', order: 1 }, { id: 'pqb1', a: 'pq1', b: 'pq2', order: 3 }, { id: 'pqb2', a: 'pq2', b: 'pq3', order: 1 }, { id: 'pqb3', a: 'pq3', b: 'pq4', order: 1 }] },
    { kind: 'mol', id: 'm-ep', name: '(E)-2-pentene', atoms: [{ id: 'ep0', el: 'C', x: 558.0, y: 174.0, charge: 0 }, { id: 'ep1', el: 'C', x: 584.0, y: 159.0, charge: 0 }, { id: 'ep2', el: 'C', x: 610.0, y: 174.0, charge: 0 }, { id: 'ep3', el: 'C', x: 636.0, y: 159.0, charge: 0 }, { id: 'ep4', el: 'C', x: 662.0, y: 174.0, charge: 0 }], bonds: [{ id: 'epb0', a: 'ep0', b: 'ep1', order: 1 }, { id: 'epb1', a: 'ep1', b: 'ep2', order: 2 }, { id: 'epb2', a: 'ep2', b: 'ep3', order: 1 }, { id: 'epb3', a: 'ep3', b: 'ep4', order: 1 }] },
    { kind: 'arrow', id: 'r-alk1', x1: 122, y1: 60, x2: 252, y2: 60, type: 'forward', above: '1. NaNH₂\n2. CH₃CH₂Br' },
    { kind: 'arrow', id: 'r-alk2', x1: 400, y1: 60, x2: 540, y2: 60, type: 'forward', above: 'H₂', below: 'Lindlar catalyst' },
    { kind: 'arrow', id: 'r-alk3', x1: 400, y1: 168, x2: 540, y2: 168, type: 'forward', above: 'Na, NH₃(l)', below: '−33 °C' },
    { kind: 'text', id: 't-py', x: 30, y: 74, w: 80, text: 'propyne', style: 'label', role: null, pointer: null, align: 'center' },
    { kind: 'text', id: 't-pn', x: 282, y: 84, w: 90, text: '2-pentyne', style: 'label', role: null, pointer: null, align: 'center' },
    { kind: 'text', id: 't-zp', x: 548, y: 88, w: 116, text: '(Z)-2-pentene (cis)', style: 'label', role: null, pointer: null, align: 'center' },
    { kind: 'text', id: 't-pq', x: 282, y: 192, w: 90, text: '2-pentyne', style: 'label', role: null, pointer: null, align: 'center' },
    { kind: 'text', id: 't-ep', x: 546, y: 186, w: 128, text: '(E)-2-pentene (trans)', style: 'label', role: null, pointer: null, align: 'center' },
  ],
  marks: [],
}

const WELCOME_MD = `This is **Benzene v0.3**, your chemistry notebook. Everything you type is saved automatically in this browser.

## Try it

- Write normally. Markdown works as you type: \`## \` starts a heading, \`**bold**\`, \`==highlight==\`, and \`$\\ce{H2SO4}$\` becomes $\\ce{H2SO4}$.
- Press **⌘M** (Ctrl+M on Windows) or the hexagon button to insert a molecule by name or SMILES, such as \`aspirin\` or \`CC(C)(C)Br\`.
- Click a figure to bring up the tool palette. Drag it by its grip; drop it beside the page and it docks there. Buttons with a small corner triangle hold more tools: click once to choose, click again to open the family.
- Draw a reaction arrow and type its reagents straight away; they sit above the arrow and the arrow grows to fit. **Add step →** (select a structure first) continues a multi-step scheme.
- **Reagent index** (in the sidebar) lists every reagent written on an arrow, with the reactions that use it.
- Press **⌘E** (Ctrl+E) to see the Markdown behind this page.
- Go back to the start page (the house button in the sidebar) to switch notebooks, start a new one, import an HTML or Markdown file, or search all your notes, including by structure.

![Practice](figure:fig-practice)

> [!key] See annotated examples
> Open **SN2 reactions** (electron arrows) and **Alkyne synthesis** (a two-step scheme) in the sidebar.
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

const ALKYNE_MD = `A two-step synthesis written as a scheme. The reagents sit on the arrows, so they also show up in the **Reagent index** (sidebar), next to every other reaction that uses them.

![Alkyne synthesis](figure:fig-alkyne)

> [!key] Try it
> Click a structure, then **Add step →** in the bar above the figure: a new arrow appears and you can type its reagents (Shift+Enter starts the next numbered step). Select several items and press **Line up scheme** to straighten a messy row.

> [!question]- Why Lindlar for the cis alkene but Na in NH₃ for the trans one?
> Lindlar's poisoned palladium delivers both H atoms to the same face (syn) and stops at the alkene. Sodium in liquid ammonia adds one electron at a time; the radical anion and the vinyl anion take the less crowded trans geometry before they are protonated.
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
      { id: 'p-alkyne', title: 'Alkyne synthesis', markdown: ALKYNE_MD, figures: { 'fig-alkyne': alkyneFigure }, updatedAt: now },
    ],
  }
}
