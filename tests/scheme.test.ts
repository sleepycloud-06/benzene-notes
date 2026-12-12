// Reaction schemes and the reagent index: reading reagents off arrows, arrows that fit their
// labels, adding steps, lining up a scheme, and finding reactions by reagent.
// Run with: npx tsx tests/scheme.test.ts
import { key, parseReagents, prettyFormula, splitReagents } from '../src/chem/reagents'
import { addStep, fitArrow, labelAnchor, labelWidth, reactionsIn, tidyScheme } from '../src/figure/scheme'
import { buildIndex, entryMatches, indexMarkdown, tableReactions } from '../src/reagents/buildIndex'
import { bbox } from '../src/chem/model'
import { sampleNotebook } from '../src/sample'
import type { ArrowItem, Figure, MolItem, TextItem } from '../src/types'

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`)
}
const names = (text: string) => parseReagents(text).map((r) => r.name)
const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b)

// ---------- reading reagents ----------
check('numbered steps split into reagents', same(names('1. BH₃·THF\n2. H₂O₂, NaOH'), ['BH₃·THF', 'H₂O₂', 'NaOH']), names('1. BH₃·THF\n2. H₂O₂, NaOH').join(' | '))
check('steps written as 1) 2) on one line', same(names('1) O₃ 2) Me₂S'), ['O₃', 'Me₂S']))
check('catalyst and reagent', same(names('H₂, Lindlar catalyst'), ['H₂', 'Lindlar catalyst']))
check('dissolving metal: metal and solvent', same(names('Na, NH₃(l)'), ['Na or Li, NH₃(l)', 'NH₃(l)']))
check('$\\ce{}$ formulas are read', same(names('$\\ce{OsO4}$, then $\\ce{NaHSO3}$'), ['OsO₄', 'NaHSO₃']))
check('amounts in front are ignored', same(names('3 NaNH₂'), ['NaNH₂']) && same(names('2nd HBr'), ['HBr']) && same(names('excess HBr'), ['HBr']))
check('a slash separates reagent and solvent', same(names('NaI/acetone'), ['NaI', 'Acetone']))
check('but Pd/C stays one reagent', same(names('H₂, Pd/C'), ['H₂', 'Pd/C']))
check('ASCII spellings match the same entry', names('BH3-THF')[0] === 'BH₃·THF' && names('BH3·THF')[0] === 'BH₃·THF' && names('BH3, THF')[0] === 'BH₃·THF' && key('H₂O₂') === key('H2O2'))
check('"1,2-shift" is not split at its comma', splitReagents('1,2-CH₃ shift').length === 1)
check('notes are skipped: fast, slow, K ≈ 10¹³', names('fast').length === 0 && names('slow\nrate-determining').length === 0 && names('K ≈ 10¹³').length === 0)
check('mechanism notes are skipped: − H⁺, 2° → 3°, (E1, Zaitsev), SN2', names('− H⁺').length === 0 && names('2° → 3°').length === 0 && names('(E1, Zaitsev)').length === 0 && names('SN2').length === 0)
check('a known reagent leading a phrase is kept', same(names('H₂O at the more substituted C'), ['H₂O']))
check('a sentence without a reagent is skipped', names('C takes H⁺').length === 0 && names('5-membered ring closes').length === 0)
const temp = parseReagents('−78 °C')
check('temperatures are conditions', temp.length === 1 && temp[0].kind === 'condition' && temp[0].name === '−78 °C', JSON.stringify(temp))
check('heat is a condition with its meaning', parseReagents('Δ')[0]?.name === 'Heat (Δ)' && parseReagents('heat')[0]?.kind === 'condition')
const pcc = parseReagents('PCC')
check('unknown short formulas are kept (no description)', pcc.length === 1 && !pcc[0].known && pcc[0].role === '')
check('solvents are marked as solvents', parseReagents('DMSO')[0]?.kind === 'solvent' && parseReagents('THF')[0]?.kind === 'solvent')
check('prettyFormula writes subscripts and charges', prettyFormula('H3O+') === 'H₃O⁺' && prettyFormula('Hg(OAc)2') === 'Hg(OAc)₂' && prettyFormula('9-BBN') === '9-BBN')

// ---------- arrows that fit their labels ----------
const mol = (id: string, x: number, y: number): MolItem => ({
  kind: 'mol',
  id,
  atoms: [
    { id: id + 'a', el: 'C', x, y, charge: 0 },
    { id: id + 'b', el: 'C', x: x + 26, y: y - 15, charge: 0 },
    { id: id + 'c', el: 'O', x: x + 52, y, charge: 0 },
  ],
  bonds: [
    { id: id + 'x', a: id + 'a', b: id + 'b', order: 1 },
    { id: id + 'y', a: id + 'b', b: id + 'c', order: 1 },
  ],
})
const arrow = (id: string, x1: number, x2: number, y: number, above?: string): ArrowItem => ({ kind: 'arrow', id, x1, y1: y, x2, y2: y, type: 'forward', above })
check('label width grows with the text', labelWidth('NaBH₄') > 20 && labelWidth('1. BH₃·THF\n2. H₂O₂, NaOH') > labelWidth('NaOH'))
check('labels sit above / below a horizontal arrow', (() => {
  const a = arrow('r', 100, 180, 60, 'X')
  const up = labelAnchor(a, 'above')
  const down = labelAnchor(a, 'below')
  return up.align === 'bottom' && up.y < 60 && down.align === 'top' && down.y > 60 && up.x === 140
})())
check('…and right / left of a vertical arrow', (() => {
  const a: ArrowItem = { kind: 'arrow', id: 'v', x1: 100, y1: 40, x2: 100, y2: 140, type: 'forward' }
  return labelAnchor(a, 'above').align === 'left' && labelAnchor(a, 'below').align === 'right'
})())
const f0: Figure = {
  id: 'f',
  height: 240,
  items: [mol('m1', 20, 60), arrow('r1', 100, 150, 52, '1. NaNH₂\n2. CH₃CH₂CH₂CH₂Br'), mol('m2', 170, 60), mol('m3', 170, 200), mol('m0', -200, 60)],
  marks: [],
}
const f1 = fitArrow(f0, 'r1')
const r1 = f1.items.find((i) => i.id === 'r1') as ArrowItem
const grow = r1.x2 - 150
check('a short arrow grows to fit its reagents', grow > 30 && r1.x1 === 100, `x2=${r1.x2}`)
check('the product after it moves right by the same amount', Math.abs((f1.items.find((i) => i.id === 'm2') as MolItem).atoms[0].x - (170 + grow)) < 1e-9)
check('structures in other rows and before the arrow stay put', (f1.items.find((i) => i.id === 'm3') as MolItem).atoms[0].x === 170 && (f1.items.find((i) => i.id === 'm1') as MolItem).atoms[0].x === 20)
check('an arrow that is long enough is left alone', fitArrow({ ...f0, items: [arrow('r9', 0, 300, 50, 'HBr')] }, 'r9').items[0] === ({ ...f0, items: [arrow('r9', 0, 300, 50, 'HBr')] }).items[0] || (fitArrow({ ...f0, items: [arrow('r9', 0, 300, 50, 'HBr')] }, 'r9').items[0] as ArrowItem).x2 === 300)

// ---------- adding steps ----------
const s1 = addStep(f0, ['m1'])!
const na = s1.fig.items.find((i) => i.id === s1.arrowId) as ArrowItem
const b1 = bbox(f0.items[0] as MolItem, 14)
check('Add step puts a forward arrow right after the structure', na.kind === 'arrow' && na.type === 'forward' && na.x1 > b1.x + b1.w && na.x1 - (b1.x + b1.w) < 30 && na.y1 === na.y2)
check('…level with the structure’s middle', Math.abs(na.y1 - (b1.y + b1.h / 2)) < 1e-9)
const edge: Figure = { id: 'e', height: 120, items: [mol('mr', 700, 60)], marks: [] }
const s2 = addStep(edge, ['mr'])!
const wrap = s2.fig.items.find((i) => i.id === s2.arrowId) as ArrowItem
check('near the right edge the next step starts a new row', wrap.x1 < 100 && wrap.y1 > 100 && s2.fig.height >= wrap.y1 + 48, `x1=${wrap.x1} y=${wrap.y1} h=${s2.fig.height}`)

// ---------- lining up a scheme ----------
const messy: Figure = {
  id: 'g',
  height: 240,
  items: [
    mol('a', 30, 80),
    arrow('ra', 120, 170, 100, 'PBr₃'),
    mol('b', 220, 64),
    { kind: 'text', id: 'cap', x: 215, y: 76, w: 70, text: 'product', style: 'label', role: null, pointer: null } as TextItem,
    { kind: 'plus', id: 'pl', x: 300, y: 95 },
    mol('c', 330, 90),
  ],
  marks: [],
}
const tidy = tidyScheme(messy)
const cy = (id: string) => {
  const m = tidy.items.find((i) => i.id === id) as MolItem
  const b = bbox(m, 0)
  return b.y + b.h / 2
}
const ta = tidy.items.find((i) => i.id === 'ra') as ArrowItem
check('Line up puts every structure on one axis', Math.abs(cy('a') - cy('b')) < 1e-6 && Math.abs(cy('b') - cy('c')) < 1e-6)
check('the arrow sits on the same axis', Math.abs(ta.y1 - cy('a')) < 1e-6 && ta.y1 === ta.y2)
const ba = bbox(tidy.items.find((i) => i.id === 'a') as MolItem, 14)
const bb = bbox(tidy.items.find((i) => i.id === 'b') as MolItem, 14)
check('…between its reactant and product, evenly spaced', ta.x1 > ba.x + ba.w && ta.x2 < bb.x && Math.abs(ta.x1 - (ba.x + ba.w) - (bb.x - ta.x2)) < 6)
const capMoved = tidy.items.find((i) => i.id === 'cap') as TextItem
const bOld = bbox(messy.items[2] as MolItem, 14)
check('a caption under a structure travels with it', Math.abs(capMoved.x - 215 - (bb.x - bOld.x)) < 1e-6)
const plus = tidy.items.find((i) => i.id === 'pl') as { x: number; y: number }
check('the plus sign lands between its two structures, on the axis', plus.x > bb.x + bb.w && plus.x < bbox(tidy.items.find((i) => i.id === 'c') as MolItem, 14).x && Math.abs(plus.y - cy('a')) < 1e-6)

// ---------- reading reactions ----------
const sample = sampleNotebook()
const alk = sample.pages.find((p) => p.title === 'Alkyne synthesis')!.figures['fig-alkyne']
const rx = reactionsIn(alk)
check('three reactions in the alkyne scheme', rx.length === 3)
const step1 = rx.find((r) => r.arrow.id === 'r-alk1')!
check('step 1: propyne → 2-pentyne with its reagents', step1.reactants.map((m) => m.name).join() === 'propyne' && step1.products.map((m) => m.name).join() === '2-pentyne' && step1.above.includes('NaNH₂'))
const step3 = rx.find((r) => r.arrow.id === 'r-alk3')!
check('row 2: 2-pentyne → (E)-2-pentene', step3.reactants[0]?.name === '2-pentyne' && step3.products[0]?.name === '(E)-2-pentene')
const sn2 = reactionsIn(sample.pages.find((p) => p.title === 'SN2 reactions')!.figures['fig-sn2'])
check('SN2: products joined by a plus sign are both found', sn2.length === 1 && sn2[0].products.length === 2, sn2[0]?.products.map((m) => m.name).join())
check('SN2: DMSO read from the arrow', sn2[0].above === 'DMSO')
const legacy: Figure = {
  id: 'l',
  height: 200,
  items: [mol('p', 20, 60), arrow('rl', 100, 180, 52), { kind: 'text', id: 'tr', x: 100, y: 30, w: 80, text: 'NaOEt', style: 'reagent', role: null, pointer: null } as TextItem, mol('q', 200, 60)],
  marks: [],
}
check('an old-style reagent text box over an arrow counts as its reagents', reactionsIn(legacy)[0].above === 'NaOEt')
check('resonance arrows are not reactions', reactionsIn({ ...legacy, items: [{ ...arrow('rr', 100, 180, 52), type: 'resonance' }] }).length === 0)

// ---------- the index ----------
const idx = buildIndex([sample])
const find = (n: string) => idx.find((e) => e.name === n)
check('index lists the sample reagents', !!find('NaNH₂') && !!find('Lindlar catalyst') && !!find('RX (1°)') && !!find('H₂'), idx.map((e) => e.name).join(', '))
check('solvents and conditions are kept apart', find('DMSO')?.kind === 'solvent' && find('−33 °C')?.kind === 'condition')
check('each entry knows where it is used', find('NaNH₂')!.uses[0].pageTitle === 'Alkyne synthesis' && find('NaNH₂')!.uses[0].figureId === 'fig-alkyne')
check('entries come with what they do', /alkyne/i.test(find('NaNH₂')!.role))
check('entries are in alphabetical order', idx.filter((e) => e.kind === 'reagent').map((e) => e.name.replace(/^[^A-Za-z]+/, '').toLowerCase()).every((n, i, a) => i === 0 || a[i - 1].localeCompare(n) <= 0))
check('filter finds by name and by what it does', entryMatches(find('Lindlar catalyst')!, 'lindlar') && entryMatches(find('Lindlar catalyst')!, 'cis alkene') && !entryMatches(find('DMSO')!, 'lindlar'))
check('filter ignores subscripts', entryMatches(find('NaNH₂')!, 'NaNH2'))
const md = indexMarkdown(idx, new Date(2026, 11, 11))
check('Save as a page writes Markdown tables', md.includes('| Reagent | What it does | Where |') && md.includes('**NaNH₂**') && md.includes('## Solvents'))

// tables with a Reagents column count too (a review sheet's "what to use for each transformation")
const tableMd = `## Reaction map

> [!note]
> | To make | From | Reagents |
> | --- | --- | --- |
> | **Alcohols** |  |  |
> | anti-Markovnikov alcohol | alkene | $\\ce{BH3*THF}$, then $\\ce{H2O2}$, NaOH |
> | cis alkene / trans alkene | alkyne | $\\ce{H2}$, Lindlar / Li or Na, $\\ce{NH3}$ |

| Acid | pKa |
| --- | --- |
| HCl | −7 |
`
const rows = tableReactions(tableMd)
check('table rows with a Reagents column are read (group rows skipped)', rows.length === 2 && rows[0].from === 'alkene' && rows[0].to === 'anti-Markovnikov alcohol', JSON.stringify(rows))
check('tables without a Reagents column are ignored', tableReactions('| Acid | pKa |\n| --- | --- |\n| HCl | −7 |').length === 0)
const tnb = { ...sample, id: 'nb-t', pages: [{ id: 'pt', title: 'Map', markdown: tableMd, figures: {}, updatedAt: 0 }] }
const tidx = buildIndex([tnb])
const tfind = (n: string) => tidx.find((e) => e.name === n)
check('the index includes reagents from tables', !!tfind('BH₃·THF') && !!tfind('Lindlar catalyst') && !!tfind('Na or Li, NH₃(l)'), tidx.map((e) => e.name).join(', '))
check('a table use points at its page, not a figure', tfind('BH₃·THF')!.uses[0].row?.to === 'anti-Markovnikov alcohol' && tfind('BH₃·THF')!.uses[0].figureId === undefined)
check('a saved copy of the index is not indexed again', buildIndex([{ ...tnb, pages: [{ id: 'pi', title: 'Reagent index', markdown: indexMarkdown(tidx), figures: {}, updatedAt: 0 }] }]).length === 0)
check('remarks in parentheses: alternatives count, notes do not', same(names('OsO₄ (or cold KMnO₄)'), ['OsO₄', 'KMnO₄']) && same(names('NaOR (Williamson, 1° RX)'), ['NaOEt']) && same(names('acetone (SN2, inversion)'), ['Acetone']))
check('functional-group shorthand is not a reagent', names('with an internal OH, CO₂H or SH').length === 0)
check('HTML sub tags inside a reagent are read', same(names('Sia<sub>2</sub>BH or 9-BBN'), ['Sia₂BH', '9-BBN']))
check('a slash after a subscript still separates', same(names('I₂/NaHCO₃'), ['I₂', 'NaHCO₃']))

console.log(failures ? `\n${failures} check(s) failed` : '\nAll scheme and reagent-index checks passed')
process.exit(failures ? 1 : 0)
