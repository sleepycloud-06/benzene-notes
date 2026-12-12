// Importing HTML notes: a small review page (tests/fixtures/mini-review.html, drawn with RDKit
// plus lone pairs, a curved arrow, a reaction arrow with reagents and a plain picture).
// Run with: npx tsx tests/import.test.ts
import fs from 'node:fs'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import { generateJSON } from '@tiptap/html'
import { cssVars, importHtml, importMarkdown } from '../src/import/htmlNotes'
import { parsePath, readChemSvg, svgText } from '../src/import/svgChem'
import { formula, implicitH, toMolblock } from '../src/chem/model'
import { markdownToHtml } from '../src/markdown/fromMarkdown'
import { docToMarkdown } from '../src/markdown/toMarkdown'
import { schemaExtensions } from '../src/editor/schema'
import { notebookToZip, zipToNotebook } from '../src/persist'
import { reactionsIn } from '../src/figure/scheme'
import { buildIndex } from '../src/reagents/buildIndex'
import type { ArrowItem, ImageItem, MolItem, TextItem } from '../src/types'

const require = createRequire(import.meta.url)
const RD = await require('@rdkit/rdkit')()

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`)
}

const win = new JSDOM('').window as unknown as { DOMParser: { new (): DOMParser }; XMLSerializer: { new (): XMLSerializer } }
const html = fs.readFileSync(new URL('./fixtures/mini-review.html', import.meta.url), 'utf8')
const { notebook, report } = importHtml(html, { DOMParser: win.DOMParser, XMLSerializer: win.XMLSerializer })

// ---------- pages and text ----------
check('title from <title>', notebook.title === 'Mini Review')
check('an intro page and one page per section', notebook.pages.map((p) => p.title).join(' | ') === 'Start here | 1 · HBr addition | 2 · Stereochemistry', notebook.pages.map((p) => p.title).join(' | '))
check('report counts drawings', report.converted === 2 && report.pictures === 1 && report.figures === 2 && report.molecules === 5, JSON.stringify(report))
const md = notebook.pages[1].markdown
check('section line carries the part and the source', md.startsWith('*Part 1 · Chapter 8 · Additions — Solomons 8.2 · on every exam*'))
check('cards become headings with their tag', md.includes('## Mechanism\n\n*Solomons 8.2*'))
check('exam codes are joined', md.includes('*On past exams: F25 2d · E2-25 4a*'))
check('formulas become $\\ce{}$', md.includes('$\\ce{BF3}$') && md.includes('$\\ce{H3O^{+}}$'))
check('a formula right after a sentence parenthesis', md.includes('($\\ce{BH4^{-}}$, too)'), md.slice(md.indexOf('(see'), md.indexOf('(see') + 40))
check('pKa and sp3 stay ordinary sub/superscripts', md.includes('*K*<sub>a</sub>') && md.includes('sp<sup>3</sup>'))
check('traps become a Trap callout', md.includes('> [!trap]\n> - Forgetting the carbocation can *shift*.'))
check('worked examples become Worked example callouts', md.includes('> [!example] Product of HBr with 2-methylpropene (F25 2d)'))
check('notes to copy become Write this down callouts', md.includes('> [!note] Write these down'))
check('tables keep their group rows', md.includes('> | **Alcohols** |  |') && md.includes('$\\ce{BH3*THF}$, then $\\ce{H2O2}$, NaOH'))
check('practice questions get a folded answer', md.includes('**1.1** Draw the product of HCl with propene.') && md.includes('> [!question]- Answer 1.1 · like F24 3\n> 2-chloropropane.'))
check('figure captions follow the figure', /!\[HBr adds to propene \(Markovnikov\)\.\]\(figure:[^)]+\)\n\n\*HBr adds to propene \(Markovnikov\)\.\*/.test(md))
check('no buttons or hidden-answer markup leak through', !md.includes('Show answer') && !md.includes('<button'))

// the imported Markdown survives the editor round trip
const rt = docToMarkdown(generateJSON(markdownToHtml(md), schemaExtensions()))
check('imported Markdown round-trips through the editor', rt.trim() === md.trim(), rt.split('\n').find((l, i) => l !== md.split('\n')[i]) ?? '')

// ---------- the structure drawing ----------
const figs = Object.values(notebook.pages[1].figures)
const f1 = figs[0]
const mols = f1.items.filter((i): i is MolItem => i.kind === 'mol')
const byFormula = (t: string) => mols.find((m) => formula(m).text === t)
const hbr = byFormula('BrH')
check('H–Br read with an explicit H atom', !!hbr && hbr.atoms.length === 2 && hbr.bonds.length === 1, mols.map((m) => formula(m).text).join(','))
check('lone pairs counted from the dots (Br: 3)', hbr?.atoms.find((a) => a.el === 'Br')?.lp === 3)
const prod = byFormula('C₃H₇Br')
check('2-bromopropane read, with its lone pairs', !!prod && prod.atoms.find((a) => a.el === 'Br')?.lp === 3)
const propene = byFormula('C₃H₆')
check('propene keeps its double bond', !!propene && propene.bonds.some((b) => b.order === 2))
const bondLen = (m: MolItem) => {
  const b = m.bonds[0]
  const A = m.atoms.find((a) => a.id === b.a)!
  const B = m.atoms.find((a) => a.id === b.b)!
  return Math.hypot(A.x - B.x, A.y - B.y)
}
check('bonds are scaled to Benzene’s 30 px', Math.abs(bondLen(propene!) - 30) < 1.5, String(bondLen(propene!)))
const ar = f1.items.find((i): i is ArrowItem => i.kind === 'arrow')
check('reaction arrow found, pointing right', !!ar && ar.type === 'forward' && ar.x2 > ar.x1 && Math.abs(ar.y1 - ar.y2) < 0.5)
check('reagents above and conditions below become the arrow’s labels', ar?.above === 'CH₂Cl₂' && ar?.below === '−78 °C', `${ar?.above} / ${ar?.below}`)
check('the "+" sign becomes a plus item', f1.items.some((i) => i.kind === 'plus'))
const cap = f1.items.find((i): i is TextItem => i.kind === 'text')
check('captions become centered labels', cap?.text === '2-bromopropane' && cap.style === 'label' && cap.align === 'center')
const ea = f1.marks.find((m) => m.kind === 'earrow')
check('the curved arrow becomes an electron arrow from the C=C bond to H', !!ea && ea.kind === 'earrow' && ea.from.t === 'bond' && ea.to.t === 'atom' && hbr!.atoms.some((a) => ea.to.t === 'atom' && a.id === ea.to.atom && a.el === 'H'))
check('every molecule passes RDKit', mols.every((m) => {
  const r = RD.get_mol(toMolblock(m))
  const ok = !!r
  r?.delete()
  return ok
}))

// ---------- grid of drawings: stereo, a native charge, a picture ----------
const f2 = Object.values(notebook.pages[2].figures)[0]
const m2 = f2.items.filter((i): i is MolItem => i.kind === 'mol')
const butanol = m2.find((m) => formula(m).text === 'C₄H₁₀O')!
check('RDKit’s own hashed wedge is read as a stereo bond', butanol.bonds.some((b) => b.stereo === 'hash' || b.stereo === 'wedge'))
const tags = (() => {
  const r = RD.get_mol(toMolblock(butanol))
  const t = JSON.parse(r.get_stereo_tags())
  r.delete()
  return t
})()
check('…with the right configuration, (S)-2-butanol', JSON.stringify(tags.CIP_atoms ?? []).includes('(S)'), JSON.stringify(tags))
const amm = m2.find((m) => m.atoms.some((a) => a.el === 'N'))!
check('a charge drawn inside the label ("NH3+") is read', amm.atoms.find((a) => a.el === 'N')?.charge === 1 && implicitH(amm, amm.atoms.find((a) => a.el === 'N')!) === 3)
const img = f2.items.find((i): i is ImageItem => i.kind === 'image')
check('a drawing that is not a structure is kept as a picture', !!img && img.src.startsWith('data:image/svg+xml'))
const svgSrc = decodeURIComponent(img!.src.split(',')[1])
check('…with the page’s light colors filled in for its CSS variables', !svgSrc.includes('var(--') && svgSrc.includes('#1b2230') && !svgSrc.includes('#eeeeee'))
check('cell labels sit under their drawings', f2.items.filter((i) => i.kind === 'text').map((t) => (t as TextItem).text).join(' | ') === '(S)-2-butanol and methylammonium | a Newman projection')

// ---------- reactions from imported figures reach the index ----------
const rx = reactionsIn(f1)
check('the imported arrow is a reaction: HBr + propene → 2-bromopropane', rx.length === 1 && rx[0].products.length === 1 && formula(rx[0].products[0]).text === 'C₃H₇Br' && rx[0].reactants.length >= 1)
const idx = buildIndex([notebook])
check('its solvent and temperature are indexed', idx.some((e) => e.name === 'CH₂Cl₂' && e.kind === 'solvent') && idx.some((e) => e.name === '−78 °C'))
check('the imported reagent table is indexed too', ['BH₃·THF', 'H₂O₂', 'NaOH'].every((n) => idx.some((e) => e.name === n && e.uses.some((u) => u.row?.to === 'anti-Markovnikov alcohol'))), idx.map((e) => e.name).join(', '))

// ---------- notebook files keep everything ----------
const back = zipToNotebook(notebookToZip(notebook))
const pageKey = (pg: (typeof notebook.pages)[number]) => JSON.stringify([pg.id, pg.title, pg.markdown, pg.figures])
check('the imported notebook survives a .benzene round trip', back.pages.length === notebook.pages.length && back.pages.every((pg, i) => pageKey(pg) === pageKey(notebook.pages[i])))

// ---------- smaller pieces ----------
const doc = new win.DOMParser().parseFromString('<style>:root{--a:#111;--b:#222} @media (prefers-color-scheme: dark){:root{--a:#eee}} :root{--b:#333}</style>', 'text/html')
const vars = cssVars(doc)
check('CSS variables: later rules win, dark mode is ignored', vars.a === '#111' && vars.b === '#333', JSON.stringify(vars))
const p = parsePath('M296.5,92.8 l-8,-3.4 l2,3.4 l-2,3.4 Z')
check('relative path commands are followed', p.closed && p.pts.length === 4 && Math.abs(p.pts[1].x - 288.5) < 1e-9 && Math.abs(p.pts[2].x - 290.5) < 1e-9)
const t = new win.DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg"><text>NH<tspan baseline-shift="sub">3</tspan>(l), K ≈ 10<tspan baseline-shift="super">13</tspan></text></svg>', 'image/svg+xml')
check('SVG sub/superscript text becomes Unicode', svgText(t.querySelector('text')!) === 'NH₃(l), K ≈ 10¹³')
const plain = new win.DOMParser().parseFromString('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>', 'image/svg+xml')
check('a plain SVG is not mistaken for a structure', readChemSvg(plain.documentElement) === null)
const generic = importHtml('<html><head><title>Notes</title></head><body><h1>Alkenes</h1><p>One</p><h1>Alkynes</h1><p>Two with H<sub>2</sub>O</p></body></html>', { DOMParser: win.DOMParser })
check('other HTML is split into pages at its top headings', generic.notebook.pages.map((x) => x.title).join() === 'Alkenes,Alkynes' && generic.notebook.pages[1].markdown.includes('$\\ce{H2O}$'))
const mdNb = importMarkdown('# Ozonolysis\n\nCleaves C=C.', 'oz.md')
check('a Markdown file becomes a one-page notebook', mdNb.title === 'Ozonolysis' && mdNb.pages.length === 1 && mdNb.pages[0].markdown.includes('Cleaves'))

console.log(failures ? `\n${failures} check(s) failed` : '\nAll import checks passed')
process.exit(failures ? 1 : 0)
