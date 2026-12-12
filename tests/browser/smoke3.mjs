// v0.2 features in jsdom: dockable palette and tool families, rings, chains, elements,
// charges and δ symbols, brackets, reaction arrows, box selection, copy/paste, MOL/SMILES paste,
// practice mode, E/Z labels, and the start page (new, rename, duplicate, delete, search).
import { get } from 'idb-keyval'
import { startApp } from './env.mjs'

const PAGE = { left: 240, right: 900, top: 60, bottom: 1400 }
const t = await startApp({ pageRect: PAGE })
const { window, $, $$, sleep, check, click, tap, drag, key, pe, setInput } = t
await t.openNotebook('nb-chem220')

const figEl = (id) => $(`[data-figure-id="${id}"]`)
let FIG = 'fig-practice'
const fig = () => figEl(FIG)
const canvas = () => $('.fig-canvas', fig())
const root = () => $('.figure', fig())
const atoms = () => $$('[data-hit="atom"]', fig())
const bonds = () => $$('[data-hit="bond"]', fig())
const pal = () => $('.tool-palette')
const tool = (id) => $(`.tool-palette [data-tool="${id}"]`)
const action = (id) => $(`.tool-palette [data-action="${id}"]`)
const ctxText = () => $('.fig-context', fig())?.textContent ?? ''
const chip = (label) => $$('.fig-context .chip', fig()).find((b) => b.textContent.includes(label))
async function pick(group, variant) {
  if (!tool(group).classList.contains('active')) click(tool(group))
  await sleep(40)
  click(tool(group))
  await sleep(60)
  click($(`[data-flyout="${group}"] [data-variant="${variant}"]`))
  await sleep(60)
}
async function savedFigure(pageId, figId) {
  await sleep(900)
  const nb = await get('benzene:nb:nb-chem220')
  return nb?.pages.find((p) => p.id === pageId)?.figures[figId]
}
const molsOf = (f) => f.items.filter((i) => i.kind === 'mol')

tap(canvas(), 700, 150, null)
await sleep(200)

// ---------- palette: docking ----------
check('palette starts docked left and vertical', pal()?.dataset.dock === 'left' && pal().classList.contains('vertical'))
check('docked palette sits left of the page', parseFloat(pal().style.left) < PAGE.left, pal().style.left)
let grip = $('.ft-grip')
grip.dispatchEvent(pe('pointerdown', 230, 140))
grip.dispatchEvent(pe('pointermove', 600, 300))
await sleep(60)
check('no dock zone while over the page', !$('.dock-zone'))
grip.dispatchEvent(pe('pointerup', 600, 300))
await sleep(120)
check('dropped on the page: floating and horizontal', pal().dataset.dock === 'float' && pal().classList.contains('horizontal'))
grip = $('.ft-grip')
grip.dispatchEvent(pe('pointerdown', 400, 300))
grip.dispatchEvent(pe('pointermove', 910, 320))
await sleep(60)
check('dock zone shows when dragged beside the page', !!$('.dock-zone'))
grip.dispatchEvent(pe('pointerup', 910, 320))
await sleep(120)
check('dropped beside the page: docked right and vertical', pal().dataset.dock === 'right' && pal().classList.contains('vertical'))
check('right-docked palette sits right of the page', parseFloat(pal().style.left) >= PAGE.right, pal().style.left)

// ---------- tool families ----------
click(tool('bond'))
await sleep(60)
check('first click chooses the tool', tool('bond').classList.contains('active') && !$('[data-flyout="bond"]'))
click(tool('bond'))
await sleep(60)
const fly = $('[data-flyout="bond"]')
check('second click opens the bond family (8 kinds)', !!fly && $$('[data-variant]', fly).length === 8)
check('family opens toward the page from a right-docked palette', fly?.classList.contains('fly-left'))
click($('[data-flyout="bond"] [data-variant="double"]'))
await sleep(60)
check('choosing a kind closes the family', !$('[data-flyout="bond"]'))
tool('ring').dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true }))
await sleep(60)
check('right-click opens a family directly (10 rings)', $$('[data-flyout="ring"] [data-variant]').length === 10)
key(window.document, 'Escape')
await sleep(60)
check('Escape closes the family', !$('[data-flyout="ring"]'))

// double bond from the bond family
click(tool('bond'))
await sleep(40)
tap(canvas(), 420, 40, null)
await sleep(100)
let f = await savedFigure('p-welcome', 'fig-practice')
check('double-bond tool draws a C=C', molsOf(f).some((m) => m.atoms.length === 2 && m.bonds[0].order === 2))

// ---------- rings ----------
await pick('ring', 'benzene')
const bondIdsBefore = new Set(bonds().map((b) => b.dataset.bond))
let n = atoms().length
tap(canvas(), 650, 96, null)
await sleep(120)
check('ring tool places a benzene ring (6 atoms)', atoms().length === n + 6)
await pick('ring', 'c5')
const newBond = bonds().find((b) => !bondIdsBefore.has(b.dataset.bond))
n = atoms().length
tap(newBond, 0, 0, newBond)
await sleep(120)
check('cyclopentane fused onto a ring bond adds 3 atoms', atoms().length === n + 3)
f = await savedFigure('p-welcome', 'fig-practice')
check('fused rings are one molecule with 9 atoms and 10 bonds (indane)', molsOf(f).some((m) => m.atoms.length === 9 && m.bonds.length === 10))

// ---------- chain ----------
click(tool('chain'))
await sleep(40)
n = atoms().length
const atomIdsBefore = new Set(atoms().map((a) => a.dataset.atom))
drag(canvas(), [430, 140], [530, 140])
await sleep(120)
check('chain drag adds a 5-carbon zigzag', atoms().length === n + 5, `${n} -> ${atoms().length}`)
const chainAtoms = atoms().filter((a) => !atomIdsBefore.has(a.dataset.atom))

// ---------- elements, charges, symbols ----------
await pick('element', 'N')
tap(chainAtoms[0], 0, 0, chainAtoms[0])
await sleep(100)
check('element tool turns a chain end into N', $$('text', fig()).some((x) => x.textContent === 'N'))
await pick('charge', 'plus')
tap(chainAtoms[0], 0, 0, chainAtoms[0])
await sleep(100)
check('plus tool puts a + on it', $$('text', fig()).some((x) => x.textContent === '+'))
await pick('charge', 'dminus')
tap(chainAtoms[2], 0, 0, chainAtoms[2])
await sleep(100)
check('δ− symbol drawn next to an atom', fig().innerHTML.includes('δ−') && $$('.symbol-mark', fig()).length === 1)
await pick('charge', 'radical')
tap(chainAtoms[3], 0, 0, chainAtoms[3])
await sleep(100)
check('radical dot drawn', $$('.symbol-mark', fig()).length === 2)

// ---------- brackets and reaction arrows ----------
await pick('bracket', 'ts')
const br0 = $$('.bracket', fig()).length
drag(canvas(), [600, 20], [720, 120])
await sleep(120)
check('bracket tool draws a bracket', $$('.bracket', fig()).length === br0 + 1)
check('transition-state bracket carries ‡', fig().innerHTML.includes('‡'))
check('new bracket is selected with its context bar', ctxText().includes('Bracket'))
await pick('rxn', 'equilibrium')
drag(canvas(), [440, 20], [540, 20])
await sleep(120)
check('equilibrium arrow drawn and selected', ctxText().includes('Reaction arrow') && chip('⇌')?.classList.contains('on'))

// ---------- selection, copy/paste ----------
click(tool('select'))
await sleep(40)
drag(canvas(), [400, 0], [819, 167])
await sleep(120)
const selCount = parseInt(ctxText(), 10)
check('box selection picks several items', selCount >= 5, ctxText())
n = atoms().length
root().focus()
key(root(), 'c', { metaKey: true })
key(root(), 'v', { metaKey: true })
await sleep(250)
const afterPaste = atoms().length
check('⌘C ⌘V pastes a copy of the selection', afterPaste > n, `${n} -> ${afterPaste}`)
key(root(), 'd', { metaKey: true })
await sleep(150)
check('⌘D duplicates it again', atoms().length === afterPaste + (afterPaste - n), `${afterPaste} -> ${atoms().length}`)
key(root(), 'Backspace')
await sleep(150)
check('Delete removes the selection', atoms().length === afterPaste)

// ---------- pasting structures from other programs ----------
const molblock = ['', '  ChemDraw', '', '  3  2  0  0  0  0  0  0  0  0999 V2000',
  '    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    1.2990    0.7500    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0',
  '    2.5981    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0',
  '  1  2  1  0', '  2  3  1  0', 'M  END', ''].join('\n')
const paste = (text) => {
  const ev = new window.Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'clipboardData', { value: { getData: () => text } })
  root().dispatchEvent(ev)
}
n = atoms().length
paste(molblock)
await sleep(200)
check('pasting a MOL block adds that molecule (ethanol)', atoms().length === n + 3 && ctxText().includes('C₂H₆O'), ctxText())
n = atoms().length
paste('CC(=O)O')
await sleep(1200)
check('pasting SMILES adds that molecule (acetic acid)', atoms().length === n + 4 && ctxText().includes('C₂H₄O₂'), ctxText())

// ---------- practice mode on the SN2 page ----------
click($$('.page-link').find((el) => el.textContent.includes('SN2')))
await sleep(800)
FIG = 'fig-sn2'
tap(canvas(), 790, 180, null)
await sleep(200)
check('practice is available (the figure has electron arrows)', !action('practice').disabled)
click(action('practice'))
await sleep(150)
check('practice hides the answer arrows', !!$('.figure.practicing', fig()) && $$('.earrow', fig()).length === 0)
check('practice bar explains the task', ctxText().includes('Practice') && ctxText().includes('2 in the answer'), ctxText())
const lpO = $('[data-hit="lp"][data-atom="o1"]', fig())
const c2 = $('[data-hit="atom"][data-atom="c2"]', fig())
window.__hitEl = lpO
lpO.dispatchEvent(pe('pointerdown', 90, 100))
window.__hitEl = c2
canvas().dispatchEvent(pe('pointermove', 180, 100))
canvas().dispatchEvent(pe('pointerup', 190, 100))
await sleep(120)
check('your attempt is drawn', $$('.earrow', fig()).length === 1)
click(chip('Check'))
await sleep(120)
check('Check scores it: 1 of 2 right, 1 missing', ctxText().includes('1 of 2 arrows right') && ctxText().includes('1 missing'), ctxText())
check('the right arrow turns green', fig().innerHTML.includes('#2f9e44'))
click(chip('Show answer'))
await sleep(120)
check('Show answer overlays the answer arrows', $$('.earrow', fig()).length === 3)
click(chip('Done'))
await sleep(120)
check('Done restores the figure', !$('.figure.practicing', fig()) && $$('.earrow', fig()).length === 2)
f = await savedFigure('p-sn2', 'fig-sn2')
check('practice attempts are not saved into the notes', f.marks.filter((m) => m.kind === 'earrow').length === 2)

// ---------- E/Z labels ----------
click(action('insert'))
await sleep(200)
setInput($('.modal .text-input'), 'C/C=C/C')
await sleep(2200)
click([...$$('.modal .btn')].find((b) => b.textContent === 'Insert'))
await sleep(400)
check('inserted but-2-ene is selected', ctxText().includes('C₄H₈'), ctxText())
click(chip('R/S'))
await sleep(1800)
check('E/Z label (E) drawn on trans-but-2-ene', fig().innerHTML.includes('(E)'))

// ---------- start page ----------
click($('.home-link'))
await sleep(700)
check('back on the start page', !!$('.home'))
click($('[data-action="new"]'))
await sleep(900)
check('New notebook opens a blank notebook', $('.nb-title')?.value === 'Untitled notebook' && $('.page-title')?.value === 'Untitled page')
const newId = decodeURIComponent((/nb=([^&]+)/.exec(window.location.hash) ?? [])[1] ?? '')
check('the new notebook is in the address bar', newId.startsWith('nb') && newId !== 'nb-chem220', window.location.hash)
window.location.hash = ''
await sleep(500)
check('browser Back (hash cleared) returns to the start page', !!$('.home'))
check('two notebooks listed', $$('.nb-grid .nb-card').length === 2)
const cardFor = (id) => $(`.nb-grid .nb-card[data-nb="${id}"]`)
click($('.nb-menu-btn', cardFor(newId)))
await sleep(80)
click([...$$('.nb-menu button', cardFor(newId))].find((b) => b.textContent.includes('Rename')))
await sleep(80)
const ren = $('.nb-rename', cardFor(newId))
setInput(ren, 'Organic II')
key(ren, 'Enter')
await sleep(900)
check('rename from the card menu', $('.nb-card-title', cardFor(newId))?.textContent === 'Organic II', $('.nb-card-title', cardFor(newId))?.textContent)
click($('.nb-menu-btn', cardFor(newId)))
await sleep(80)
click([...$$('.nb-menu button', cardFor(newId))].find((b) => b.textContent.includes('Duplicate')))
await sleep(900)
check('duplicate adds "(copy)"', $$('.nb-grid .nb-card').length === 3 && $$('.nb-card-title').some((x) => x.textContent === 'Organic II (copy)'))
const copyCard = $$('.nb-grid .nb-card').find((c) => $('.nb-card-title', c)?.textContent === 'Organic II (copy)')
click($('.nb-menu-btn', copyCard))
await sleep(80)
click([...$$('.nb-menu button', copyCard)].find((b) => b.textContent.includes('Delete')))
await sleep(900)
check('delete removes it', $$('.nb-grid .nb-card').length === 2)

// text search
setInput($('.hs-input'), 'Walden')
await sleep(1200)
check('text search finds the SN2 page', $$('.hr-item').some((r) => r.textContent.includes('SN2 reactions')) && !!$('.hr-item mark'))
// structure search
click($$('.hs-mode').find((b) => b.textContent.includes('Structure')))
setInput($('.hs-input'), 'c1ccccc1')
await sleep(2500)
const hits = $$('.hr-item')
check('structure search finds benzene rings', hits.length >= 2 && hits.every((h) => !!$('.hr-mol svg', h)), String(hits.length))
setInput($('.hs-input'), 'CBr')
await sleep(2000)
check('structure search for C–Br finds 2-bromobutane on the SN2 page', $$('.hr-item').some((r) => r.textContent.includes('SN2 reactions')))
click($$('.hr-item').find((r) => r.textContent.includes('SN2 reactions')))
await sleep(1000)
check('clicking a result opens that page', $('.page-title')?.value === 'SN2 reactions')
check('…and activates the figure', !!$('.tool-palette') && !!$('[data-figure-id="fig-sn2"] .figure.active'))

await sleep(800)
t.finish('v0.2 feature checks')
