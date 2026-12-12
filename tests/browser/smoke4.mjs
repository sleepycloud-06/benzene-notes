// v0.3 features in jsdom: reagents on reaction arrows (typing, fitting), Add step, Line up,
// the reagent index (from the start page and from a notebook, Save as a page),
// and importing an HTML review page into a new notebook.
import fs from 'node:fs'
import { get } from 'idb-keyval'
import { startApp } from './env.mjs'

const PAGE = { left: 240, right: 900, top: 60, bottom: 1400 }
const t = await startApp({ pageRect: PAGE })
const { window, $, $$, sleep, check, click, tap, drag, key } = t
const doc = window.document

// File picker stand-in: the next <input type=file> click "chooses" window.__nextFile
const origClick = window.HTMLInputElement.prototype.click
window.HTMLInputElement.prototype.click = function () {
  if (this.type === 'file' && window.__nextFile) {
    const f = window.__nextFile
    window.__nextFile = null
    Object.defineProperty(this, 'files', { value: [f], configurable: true })
    setTimeout(() => this.onchange?.(new window.Event('change')), 0)
    return
  }
  return origClick.call(this)
}
if (!window.Blob.prototype.text) {
  window.Blob.prototype.text = function () {
    return new Promise((res) => {
      const fr = new window.FileReader()
      fr.onload = () => res(fr.result)
      fr.readAsText(this)
    })
  }
}
const setText = (el, value) => {
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const savedNb = async (id) => {
  await sleep(900)
  return get(`benzene:nb:${id}`)
}

// ---------- start page ----------
check('start page offers Import notes', !!$('[data-action="import"]'))
check('start page offers the Reagent index', !!$('[data-action="reagents"]'))
check('version shows v0.3', ($('.home-brand')?.textContent ?? '').includes('v0.3'))

// ---------- reagent index (all notebooks) ----------
click($('[data-action="reagents"]'))
await sleep(900)
check('reagent index opens', !!$('.rindex'))
const entryNames = () => $$('.ri-entry .ri-name').map((e) => e.textContent)
check('it lists reagents from the sample notebook', ['NaNH₂', 'Lindlar catalyst', 'H₂'].every((n) => entryNames().includes(n)), entryNames().join(', '))
check('solvents and conditions get their own sections', $$('.ri-section h2').map((h) => h.textContent).join('|').includes('Solvents') && $$('.ri-section h2').map((h) => h.textContent).join('|').includes('Conditions'))
check('each reaction has a small picture', $$('.ri-use .rxn-preview').length >= 6)
check('entries say what the reagent does', ($('[data-reagent="nanh2"] .ri-role')?.textContent ?? '').toLowerCase().includes('alkyne'))
setText($('.ri-search input'), 'lindlar')
await sleep(100)
check('the filter narrows the list (Lindlar and what is used with it)', entryNames().includes('Lindlar catalyst') && !entryNames().includes('NaNH₂') && entryNames().length <= 3, entryNames().join(', '))
click($$('.ri-entry').find((e) => e.querySelector('.ri-name')?.textContent === 'Lindlar catalyst').querySelector('.ri-use'))
await sleep(1100)
check('clicking a reaction opens its page', $('.page-title')?.value === 'Alkyne synthesis')
check('…and activates the figure', !!$('[data-figure-id="fig-alkyne"] .figure.active'))

// ---------- reagents on arrows ----------
const fig = () => $('[data-figure-id="fig-alkyne"]')
const canvas = () => $('.fig-canvas', fig())
const labels = () => $$('.alabel', fig())
check('five reagent labels drawn on three arrows', labels().length === 5, String(labels().length))
check('two-step reagents keep their line break', (labels()[0]?.innerHTML ?? '').includes('<br>'))
const lab1 = labels().find((l) => l.textContent.includes('NaNH'))
tap(lab1, 180, 40)
await sleep(150)
const fields = () => $$('.fig-context .ctx-field', fig())
check('selecting an arrow shows its Reagents and Conditions fields', fields().length === 2 && fields()[0].value === '1. NaNH₂\n2. CH₃CH₂Br')
const cond = fields()[1]
cond.focus()
setText(cond, 'THF')
cond.blur()
await sleep(120)
check('typing conditions puts them under the arrow', labels().some((l) => l.textContent === 'THF' && l.classList.contains('alabel-top')))
let nb = await savedNb('nb-chem220')
const alkFig = () => nb.pages.find((p) => p.id === 'p-alkyne').figures['fig-alkyne']
check('…and saves them', alkFig().items.find((i) => i.id === 'r-alk1')?.below === 'THF')

// a long reagent makes the arrow grow and pushes the product along
const before2 = alkFig().items.find((i) => i.id === 'r-alk2')
const zBefore = alkFig().items.find((i) => i.id === 'm-zp').atoms[0].x
const lab2 = labels().find((l) => l.textContent === 'H₂')
tap(lab2, 470, 50)
await sleep(150)
const above2 = fields()[0]
above2.focus()
setText(above2, 'H₂ (1 atm), Pd/BaSO₄, quinoline')
above2.blur()
await sleep(150)
nb = await savedNb('nb-chem220')
const after2 = alkFig().items.find((i) => i.id === 'r-alk2')
const zAfter = alkFig().items.find((i) => i.id === 'm-zp').atoms[0].x
check('a long reagent lengthens the arrow', after2.x2 - after2.x1 > before2.x2 - before2.x1 + 20, `${before2.x2 - before2.x1} → ${after2.x2 - after2.x1}`)
check('…and the product moves right with it', Math.abs(zAfter - zBefore - (after2.x2 - before2.x2)) < 0.01)
check('Escape in a field cancels the edit', await (async () => {
  const f = fields()[0]
  f.focus()
  setText(f, 'oops')
  f.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await sleep(100)
  nb = await savedNb('nb-chem220')
  return alkFig().items.find((i) => i.id === 'r-alk2').above === 'H₂ (1 atm), Pd/BaSO₄, quinoline'
})())

// drawing a new arrow goes straight to typing its reagents
const tool = (id) => $(`.tool-palette [data-tool="${id}"]`)
click(tool('rxn'))
await sleep(60)
const arrowsBefore = $$('[data-hit="item"]', fig()).length
drag(canvas(), [120, 200], [200, 200], null, null)
await sleep(150)
check('a new arrow is selected with its Reagents field focused', doc.activeElement?.classList.contains('ctx-field') && doc.activeElement === fields()[0])
setText(doc.activeElement, 'PBr₃')
doc.activeElement.blur()
await sleep(120)
check('…and the typed reagent appears over it', labels().some((l) => l.textContent === 'PBr₃'))
click(tool('select'))
await sleep(60)

// Add step after a structure
const pyAtom = $('[data-hit="atom"][data-atom="py1"]', fig())
tap(pyAtom, 70, 48)
await sleep(120)
const addChip = $$('.fig-context .chip', fig()).find((b) => b.textContent.includes('Add step'))
check('a selected structure offers Add step →', !!addChip)
nb = await savedNb('nb-chem220')
const nArrows = alkFig().items.filter((i) => i.kind === 'arrow').length
click(addChip)
await sleep(150)
check('Add step adds an arrow and focuses its Reagents field', doc.activeElement?.classList.contains('ctx-field'))
doc.activeElement.blur()
nb = await savedNb('nb-chem220')
check('…saved with the figure', alkFig().items.filter((i) => i.kind === 'arrow').length === nArrows + 1)

// Line up a crooked row
key(doc.activeElement ?? doc.body, 'Escape')
tap($('[data-hit="atom"][data-atom="py1"]', fig()), 70, 48)
await sleep(80)
const rootEl = $('.figure', fig())
for (let k = 0; k < 2; k++) key(rootEl, 'ArrowUp', { shiftKey: true })
await sleep(80)
nb = await savedNb('nb-chem220')
const pyY = () => alkFig().items.find((i) => i.id === 'm-py').atoms[0].y
check('nudged propyne off the row', Math.abs(pyY() - 36) < 0.01, String(pyY()))
const pn1 = $('[data-hit="atom"][data-atom="pn1"]', fig())
tap(pn1, 300, 52, pn1, { shiftKey: true })
await sleep(80)
const lineChip = $$('.fig-context .chip', fig()).find((b) => b.textContent.includes('Line up'))
check('a multiple selection offers Line up scheme', !!lineChip)
click(lineChip)
await sleep(150)
nb = await savedNb('nb-chem220')
const pn = alkFig().items.find((i) => i.id === 'm-pn')
const pnMid = (Math.min(...pn.atoms.map((a) => a.y)) + Math.max(...pn.atoms.map((a) => a.y))) / 2
check('Line up puts propyne back on the row', Math.abs(pyY() - pnMid) < 0.5, `${pyY()} vs ${pnMid}`)

// ---------- reagent index from a notebook ----------
click($$('.side-btn').find((b) => b.textContent.includes('Reagent index')))
await sleep(900)
check('the sidebar opens the index for this notebook', !!$('.rindex') && $$('.hs-mode').find((b) => b.classList.contains('on'))?.textContent === 'This notebook')
check('reagents typed a moment ago are already indexed', ['PBr₃', 'THF'].every((n) => entryNames().includes(n)), entryNames().join(', '))
click($$('.home-btn').find((b) => b.textContent.includes('Save as a page')))
await sleep(1200)
check('Save as a page adds a "Reagent index" page and opens it', $('.page-title')?.value === 'Reagent index' && $$('.page-link').some((l) => l.textContent.includes('Reagent index')))
check('…with the index as a table', $$('.ProseMirror table').length >= 1 && ($('.ProseMirror')?.textContent ?? '').includes('NaNH₂'))

// ---------- importing an HTML review page ----------
click($('.home-link'))
await sleep(500)
window.__nextFile = new window.File([fs.readFileSync(new URL('../fixtures/mini-review.html', import.meta.url), 'utf8')], 'mini-review.html', { type: 'text/html' })
click($('[data-action="import"]'))
await sleep(2200)
check('import opens the new notebook', $('.nb-title')?.value === 'Mini Review')
check('one page per section', $$('.page-link').map((l) => l.textContent.trim()).join(' | ').includes('1 · HBr addition'), $$('.page-link').map((l) => l.textContent.trim()).join(' | '))
check('a message says what was converted', ($('.toast')?.textContent ?? '').includes('Imported 3 pages') && ($('.toast')?.textContent ?? '').includes('editable structures'), $('.toast')?.textContent)
click($$('.page-link').find((l) => l.textContent.includes('HBr addition')))
await sleep(900)
const impFig = $('.figure-node')
check('the drawing is now editable molecules (3 molecules, 9 atoms)', $$('g.mol', impFig).length === 3 && $$('[data-hit="atom"]', impFig).length === 9, `${$$('g.mol', impFig).length} / ${$$('[data-hit="atom"]', impFig).length}`)
// (the number and its unit are kept together with a no-break space, so compare with \s+ squeezed)
const labelText = () => $$('.alabel', impFig).map((l) => l.textContent.replace(/\s+/g, ' ')).join('|')
check('its reagents sit on the arrow', labelText() === 'CH₂Cl₂|−78 °C', labelText())
check('callouts came through (trap, example, note, question)', ['trap', 'example', 'note', 'question'].every((k) => !!$(`.callout-${k}`)))
check('formulas are typeset', $$('.chem-node .katex').length >= 3)
click($$('.page-link').find((l) => l.textContent.includes('Stereochemistry')))
await sleep(900)
check('a non-structure drawing is shown as a picture', !!$('.figure-node .fig-image image'))
check('…and the structures next to it are editable', $$('.figure-node g.mol').length === 2)

t.finish('v0.3 feature checks')
