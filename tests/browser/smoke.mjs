// Runtime smoke test of the built single-file app in jsdom: start page, opening a notebook,
// pages, formulas, figures, legend, RDKit info, Markdown source view, insert dialog.
import { startApp } from './env.mjs'

const t = await startApp()
const { window, $, $$, sleep, check, click, tap, setInput } = t

check('start page rendered', !!$('.home'), window.document.body.innerHTML.slice(0, 300))
check('first run lists the sample notebook', $$('.nb-card').length === 1 && $('.nb-card .nb-card-title')?.textContent === 'Chem 220')
check('card shows a molecule thumbnail', !!$('.nb-card .nb-thumb svg'))
check('card shows pages and figures', ($('.nb-card .nb-meta')?.textContent ?? '').includes('3 pages · 3 figures'), $('.nb-card .nb-meta')?.textContent)
check('card shows a text snippet', ($('.nb-card .nb-snippet')?.textContent ?? '').includes('Benzene v0.3'))

await t.openNotebook('nb-chem220')
check('editor opened on the Welcome page', !!$('.app') && $('.page-title')?.value === 'Welcome')
check('address bar remembers the notebook', window.location.hash.includes('nb=nb-chem220'), window.location.hash)
check('sidebar lists 3 pages', $$('.page-link').length === 3)
check('editor rendered paragraphs', $$('.note-body p').length > 0)
check('formula rendered with KaTeX', $$('.note-body .katex').length > 0)
check('practice figure rendered with atoms', $$('[data-figure-id="fig-practice"] [data-hit="atom"]').length === 6)
check('callout rendered', !!$('.callout-key'))
check('no tool palette until a figure is clicked', !$('.tool-palette'))

// switch to the SN2 page
click($$('.page-link').find((el) => el.textContent.includes('SN2')))
await sleep(800)
check('SN2 page opened', $('.page-title')?.value === 'SN2 reactions')
const fig = $('[data-figure-id="fig-sn2"]')
check('SN2 figure present', !!fig)
check('electron arrows drawn (2)', $$('[data-figure-id="fig-sn2"] .earrow').length === 2)
check('text boxes drawn (2)', $$('[data-figure-id="fig-sn2"] .tbox').length === 2)
check('reagent written on the arrow', ($('[data-figure-id="fig-sn2"] .alabel')?.textContent ?? '') === 'DMSO')
check('colored bond (participates blue)', !!fig?.innerHTML.includes('#1864ab'))
check('legend shows roles', $$('.legend .dot').length >= 4)
check('question callout folded', !!$('.callout-question.folded'))
check('trap callout present', !!$('.callout-trap'))
check('lone pairs drawn on hydroxide (3)', $$('[data-figure-id="fig-sn2"] [data-hit="lp"][data-atom="o1"]').length === 3)

// activate the figure: palette and hint appear
const canvas = fig.querySelector('.fig-canvas')
tap(canvas, 700, 170, null)
await sleep(300)
check('tool palette shown when a figure is active', !!$('.tool-palette'))
check('palette is docked beside the page (vertical) by default', $('.tool-palette')?.classList.contains('vertical') && $('.tool-palette')?.dataset.dock === 'left')
check('palette has the ChemDraw-style tool families', ['select', 'erase', 'bond', 'chain', 'ring', 'element', 'text', 'charge', 'lp', 'earrow', 'rxn', 'bracket', 'role'].every((id) => $(`.tool-palette [data-tool="${id}"]`)))
check('family buttons carry the corner triangle', $$('.tool-palette .ft-btn.group').length === 9, String($$('.tool-palette .ft-btn.group').length))
check('tool hint shown above the figure', !!fig.querySelector('.fig-context.hint'))

// select the substrate molecule by clicking one of its atoms
click($('.tool-palette [data-tool="select"]'))
await sleep(100)
const atom = fig.querySelector('[data-hit="atom"][data-atom="c2"]')
tap(atom, 190, 100, atom)
await sleep(2500)
const ctx = fig.querySelector('.fig-context')?.textContent ?? ''
check('selected molecule shows formula C4H9Br', ctx.includes('C₄H₉Br'), ctx)
check('RDKit computed MW and SMILES', /MW 137\.0\d/.test(ctx) && ctx.includes('Br'), ctx)

// R/S labels
click([...fig.querySelectorAll('.chip')].find((b) => b.textContent.includes('R/S')))
await sleep(1500)
check('R/S label (S) drawn on substrate', fig.innerHTML.includes('(S)'))

// Markdown source view round trip via ⌘E
window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'e', metaKey: true, bubbles: true }))
await sleep(400)
const src = $('.md-source')?.value ?? ''
check('Markdown source view shows figure reference', src.includes('![SN2 step](figure:fig-sn2)'), src.slice(0, 200))
check('Markdown source keeps callout syntax', src.includes('> [!question]-'))
window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'e', metaKey: true, bubbles: true }))
await sleep(600)
check('back to formatted view', !!$('.note-body') && !$('.md-source'))

// insert a molecule through the dialog (dictionary name, offline)
window.dispatchEvent(new window.CustomEvent('benzene:insert-molecule'))
await sleep(300)
const input = $('.modal .text-input')
check('insert dialog opened', !!input)
if (input) {
  setInput(input, 'tert-butyl bromide')
  await sleep(2500)
  const prev = $('.mol-preview')?.innerHTML ?? ''
  check('dictionary name resolved and previewed', prev.includes('<svg'), prev.slice(0, 120))
  click([...$$('.modal .btn')].find((b) => b.textContent === 'Insert'))
  await sleep(800)
  check('new figure inserted into the page', $$('.note-body [data-figure-id]').length === 2)
}

// back to the start page: the notebook is remembered
await sleep(900)
click($('.home-link'))
await sleep(600)
check('home button returns to the start page', !!$('.home') && !$('.app'))
check('start page offers to continue the last notebook', !!$('.nb-featured .nb-card[data-nb="nb-chem220"]'))
check('card now counts 4 figures', ($('.nb-grid .nb-card .nb-meta')?.textContent ?? '').includes('4 figures'), $('.nb-grid .nb-card .nb-meta')?.textContent)

t.finish('smoke checks')
