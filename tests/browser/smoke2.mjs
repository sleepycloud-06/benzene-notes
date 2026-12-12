// Interaction tests for the figure canvas in jsdom (bonds, element keys, roles, lone pairs,
// electron arrows, text boxes, undo/redo) using the floating tool palette.
import { startApp } from './env.mjs'

const t = await startApp()
const { window, $, $$, sleep, check, click, tap, key, pe } = t
await t.openNotebook('nb-chem220')

const fig = () => $('[data-figure-id="fig-practice"]')
const canvas = () => $('.fig-canvas', fig())
const root = () => $('.figure', fig())
const atoms = () => $$('[data-hit="atom"]', fig())
const tool = (id) => $(`.tool-palette [data-tool="${id}"]`)
const action = (id) => $(`.tool-palette [data-action="${id}"]`)

tap(canvas(), 700, 150, null) // activate
await sleep(200)
check('palette visible', !!$('.tool-palette'))

// Bond tool: click empty space -> new bond (2 atoms)
click(tool('bond'))
await sleep(100)
check('bond tool becomes active', tool('bond')?.classList.contains('active'))
const before = atoms().length
tap(canvas(), 420, 120, null)
await sleep(150)
check('click empty space adds a bond (2 atoms)', atoms().length === before + 2, `${before} -> ${atoms().length}`)

// click an atom -> add a bond there
const ring0 = atoms().find((a) => a.dataset.atom === 'z0')
tap(ring0, 150, 54, ring0)
await sleep(150)
check('click an atom adds a bond to it', atoms().length === before + 3, `${atoms().length}`)

// drag from an atom: a bond aimed at the pointer
const z3 = atoms().find((a) => a.dataset.atom === 'z3')
window.__hitEl = z3
z3.dispatchEvent(pe('pointerdown', 150, 114))
window.__hitEl = null
canvas().dispatchEvent(pe('pointermove', 150, 135))
canvas().dispatchEvent(pe('pointermove', 150, 150))
canvas().dispatchEvent(pe('pointerup', 150, 150))
await sleep(150)
check('drag from an atom draws a bond toward the pointer', atoms().length === before + 4, `${atoms().length}`)

// hover the newest atom and press "o" -> becomes oxygen
const newest = atoms()[atoms().length - 1]
window.__hitEl = newest
canvas().dispatchEvent(pe('pointermove', 0, 0))
await sleep(50)
key(root(), 'o')
await sleep(150)
const labels = $$('text', fig()).map((x) => x.textContent).join(' ')
check('hover + O changes the atom to oxygen (OH label drawn)', /O/.test(labels) && /H/.test(labels), labels.slice(0, 80))

// hover a ring bond and press 3 -> triple; then 1 back
const bond = $$('[data-hit="bond"]', fig()).find((b) => b.dataset.bond === 'zb1')
window.__hitEl = bond
canvas().dispatchEvent(pe('pointermove', 0, 0))
key(root(), '3')
await sleep(120)
const mid = fig().innerHTML.length
key(root(), '1')
await sleep(120)
check('bond order keys change the bond', fig().innerHTML.length !== mid)

// Role tool (default role: participates = #1864ab): color a bond
click(tool('role'))
await sleep(100)
const rb = $$('[data-hit="bond"]', fig()).find((b) => b.dataset.bond === 'zb0')
tap(rb, 160, 60, rb)
await sleep(150)
check('role tool colors the bond', fig().innerHTML.includes('#1864ab'))

// Auto lone pairs action shows lone pairs on the oxygen
click(action('autolp'))
await sleep(150)
check('auto lone pairs adds lone pairs on O', $$('[data-hit="lp"]', fig()).length === 2, String($$('[data-hit="lp"]', fig()).length))

// Electron arrow: from an O lone pair to a ring atom
click(tool('earrow'))
await sleep(100)
const lp = $$('[data-hit="lp"]', fig())[0]
const target = atoms().find((a) => a.dataset.atom === 'z1')
const n0 = $$('.earrow', fig()).length
window.__hitEl = lp
lp.dispatchEvent(pe('pointerdown', 100, 100))
window.__hitEl = target
canvas().dispatchEvent(pe('pointermove', 170, 70))
canvas().dispatchEvent(pe('pointerup', 176, 69))
await sleep(150)
check('electron arrow created from lone pair to atom', $$('.earrow', fig()).length === n0 + 1, `${n0} -> ${$$('.earrow', fig()).length}`)
check('selected arrow shows its context bar', ($('.fig-context', fig())?.textContent ?? '').includes('Electron arrow'))

// Text tool: click to add a text box, type, blur
click(tool('text'))
await sleep(100)
const t0 = $$('.tbox', fig()).length
tap(canvas(), 620, 120, null)
await sleep(200)
const edit = $('.tbox-edit', fig())
check('text box opens in edit mode', !!edit)
if (edit) {
  edit.innerText = 'nucleophile attacks'
  edit.textContent = 'nucleophile attacks'
  edit.dispatchEvent(new window.FocusEvent('focusout', { bubbles: true }))
  await sleep(200)
}
check('text box saved with its text', $$('.tbox', fig()).length === t0 + 1 && fig().innerHTML.includes('nucleophile attacks'))

// Undo the text box, then redo it
root().focus()
key(root(), 'z', { metaKey: true })
await sleep(150)
const afterUndo = fig().innerHTML.includes('nucleophile attacks')
key(root(), 'z', { metaKey: true, shiftKey: true })
await sleep(150)
check('undo / redo work in the figure', !afterUndo && fig().innerHTML.includes('nucleophile attacks'), `afterUndo=${afterUndo}`)

// Eraser: click an atom to delete it
click(tool('erase'))
await sleep(100)
const nAtoms = atoms().length
const victim = atoms()[atoms().length - 1]
tap(victim, 0, 0, victim)
await sleep(150)
check('eraser deletes an atom', atoms().length === nAtoms - 1)

// keyboard tool shortcuts (with nothing under the pointer; over an atom, letters change the element)
window.__hitEl = null
canvas().dispatchEvent(pe('pointermove', 790, 10))
key(root(), 'v')
await sleep(80)
check('V picks the select tool', tool('select')?.classList.contains('active'))
key(root(), 'r')
await sleep(80)
check('R picks the ring tool', tool('ring')?.classList.contains('active'))
key(root(), '2')
await sleep(80)
check('2 picks the double-bond tool', tool('bond')?.classList.contains('active'))

await sleep(1000)
t.finish('interaction checks')
