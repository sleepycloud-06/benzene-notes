// Drawing-tool checks in Node, with RDKit judging the chemistry: bonds, rings (fused,
// attached, chairs), chains, charges and symbols, copy/paste, practice checking,
// E/Z labels, MOL file import and substructure search.
// Run with: npx tsx tests/edit.test.ts
import { createRequire } from 'node:module'
import * as E from '../src/figure/edit'
import { BOND_PX, formula, molFromMolfile, toMolblock, implicitH } from '../src/chem/model'
import { molInfoWith, substructSearchWith } from '../src/chem/search'
import { sampleNotebook } from '../src/sample'
import { pruneFigure, symbolPosition } from '../src/figure/geometry'
import type { ArrowMark, Figure, MolItem, SymbolMark } from '../src/types'

const require = createRequire(import.meta.url)
const initRDKitModule = require('@rdkit/rdkit')
const RD = await initRDKitModule()

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '  -> ' + detail : ''}`)
}
function canon(input: string): string {
  const m = RD.get_mol(input)
  if (!m || !m.is_valid()) return 'INVALID'
  const s = m.get_smiles()
  m.delete()
  return s
}
const smilesOf = (mol: MolItem) => canon(toMolblock(mol))
const dist = (mol: MolItem, a: string, b: string) => {
  const A = mol.atoms.find((x) => x.id === a)!
  const B = mol.atoms.find((x) => x.id === b)!
  return Math.hypot(A.x - B.x, A.y - B.y)
}
const bondLengths = (mol: MolItem) => mol.bonds.map((b) => dist(mol, b.a, b.b))
const allNear = (xs: number[], v: number, tol = 0.6) => xs.every((x) => Math.abs(x - v) < tol)
const minAtomGap = (mol: MolItem) => {
  let m = Infinity
  for (let i = 0; i < mol.atoms.length; i++)
    for (let j = i + 1; j < mol.atoms.length; j++) m = Math.min(m, Math.hypot(mol.atoms[i].x - mol.atoms[j].x, mol.atoms[i].y - mol.atoms[j].y))
  return m
}

// ---------- bonds ----------
const b0 = E.newBondMol({ x: 100, y: 100 }, Math.PI / 6, 'single')
check('new bond has 2 atoms, 1 bond', b0.atoms.length === 2 && b0.bonds.length === 1)
check('new bond is 30 px long', Math.abs(dist(b0, b0.atoms[0].id, b0.atoms[1].id) - BOND_PX) < 1e-9)
check('new bond points up-right at 30°', b0.atoms[1].x > 100 && b0.atoms[1].y < 100 && Math.abs(b0.atoms[1].y - 85) < 1e-9)
check('snapAngle rounds to 15°', Math.abs(E.snapAngle((44 * Math.PI) / 180) - (45 * Math.PI) / 180) < 1e-12)

const bid = b0.bonds[0].id
let m1 = E.applyBondKind(b0, bid, 'single')
check('single on single → double', m1.bonds[0].order === 2)
m1 = E.applyBondKind(m1, bid, 'double')
check('double on double → triple', m1.bonds[0].order === 3)
m1 = E.applyBondKind(m1, bid, 'triple')
check('triple on triple → single', m1.bonds[0].order === 1)
m1 = E.applyBondKind(m1, bid, 'wedge')
check('wedge tool on a single bond makes a wedge', m1.bonds[0].stereo === 'wedge' && m1.bonds[0].order === 1)
const before = m1.bonds[0].a
m1 = E.applyBondKind(m1, bid, 'wedge')
check('wedge again flips its direction', m1.bonds[0].a !== before && m1.bonds[0].b === before)
m1 = E.applyBondKind(m1, bid, 'double')
check('double tool clears the wedge', m1.bonds[0].order === 2 && !m1.bonds[0].stereo)
for (const k of ['dashed', 'wavy', 'bold', 'hash'] as const) {
  const mk = E.applyBondKind(b0, bid, k)
  check(`${k} bond keeps order 1 with style ${k}`, mk.bonds[0].order === 1 && mk.bonds[0].stereo === k && E.bondKindOf(mk.bonds[0]) === k)
}
const wavyBlock = toMolblock(E.applyBondKind(b0, bid, 'wavy'))
check('wavy bond is written as stereo 4 in MOL files', /\n\s+1\s+2\s+1\s+4/.test(wavyBlock), wavyBlock)

const grown = E.addBondFromAtom(b0, b0.atoms[1].id, E.pointAt(b0.atoms[1], -Math.PI / 6), 'single')
check('bond from an atom adds one atom and one bond', grown.atoms.length === 3 && grown.bonds.length === 2)
check('propane drawn from bonds is CCC', smilesOf(grown) === 'CCC', smilesOf(grown))
const reuse = E.addBondFromAtom(grown, grown.atoms[2].id, { x: grown.atoms[0].x + 3, y: grown.atoms[0].y }, 'single')
check('bond ending on an existing atom reuses it (ring closure)', reuse.atoms.length === 3 && reuse.bonds.length === 3)

// ---------- rings ----------
const expectRing: Record<E.RingKind, string> = {
  c3: 'C1CC1',
  c4: 'C1CCC1',
  c5: 'C1CCCC1',
  c6: 'C1CCCCC1',
  c7: 'C1CCCCCC1',
  c8: 'C1CCCCCCC1',
  benzene: 'c1ccccc1',
  cp: 'C1=CCC=C1',
  chair1: 'C1CCCCC1',
  chair2: 'C1CCCCC1',
}
for (const k of E.RING_KINDS) {
  const r = E.placeRing(k, { x: 300, y: 100 })
  const n = E.RING_SIZE[k]
  check(`${E.RING_NAMES[k]}: ${n} atoms, ${n} bonds, ${expectRing[k]}`, r.atoms.length === n && r.bonds.length === n && smilesOf(r) === canon(expectRing[k]), smilesOf(r))
  if (!k.startsWith('chair')) check(`${E.RING_NAMES[k]}: every side is 30 px`, allNear(bondLengths(r), BOND_PX, 1e-6))
}
const chair = E.placeRing('chair1', { x: 0, y: 0 })
const cl = bondLengths(chair)
check('chair has 4 sides near 30 px and 2 long ones (perspective)', cl.filter((l) => Math.abs(l - 29.7) < 0.5).length === 4 && cl.filter((l) => l > 38).length === 2, cl.map((l) => l.toFixed(1)).join(','))

const benz = E.placeRing('benzene', { x: 300, y: 150 })
let fusedAll = true
for (const b of benz.bonds) {
  const nap = E.fuseRingOnBond(benz, b.id, 'benzene')
  const s = smilesOf(nap)
  if (s !== canon('c1ccc2ccccc2c1') || nap.atoms.length !== 10 || nap.bonds.length !== 11 || minAtomGap(nap) < 25) {
    fusedAll = false
    console.log('   fused on', b.order, '→', s, nap.atoms.length, nap.bonds.length, minAtomGap(nap).toFixed(1))
  }
}
check('benzene fused on any benzene bond gives naphthalene (10 atoms, 11 bonds, no overlaps)', fusedAll)
const nap = E.fuseRingOnBond(benz, benz.bonds[0].id, 'benzene')
check('fused ring bonds are 30 px', allNear(bondLengths(nap), BOND_PX, 0.01))
check('naphthalene formula C10H8', formula(nap).text === 'C₁₀H₈', formula(nap).text)
// a third ring on an outer bond gives anthracene or phenanthrene (C14H10)
const outer = nap.bonds.find((b) => !benz.bonds.some((x) => x.id === b.id) && nap.bonds.filter((y) => y.a === b.a || y.b === b.a || y.a === b.b || y.b === b.b).length === 3)!
const tri = E.fuseRingOnBond(nap, outer.id, 'benzene')
const triS = smilesOf(tri)
check('third benzene ring: C14H10, anthracene or phenanthrene', formula(tri).text === 'C₁₄H₁₀' && (triS === canon('c1ccc2cc3ccccc3cc2c1') || triS === canon('c1ccc2c(c1)ccc1ccccc12')), `${formula(tri).text} ${triS}`)
const cyhex = E.placeRing('c6', { x: 0, y: 0 })
check('cyclohexane fused on cyclohexane gives decalin', smilesOf(E.fuseRingOnBond(cyhex, cyhex.bonds[2].id, 'c6')) === canon('C1CCC2CCCCC2C1'))
check('benzene fused on cyclohexane gives tetralin (aromatic)', smilesOf(E.fuseRingOnBond(cyhex, cyhex.bonds[0].id, 'benzene')) === canon('c1ccc2c(c1)CCCC2'), smilesOf(E.fuseRingOnBond(cyhex, cyhex.bonds[0].id, 'benzene')))
check('cyclopentane fused on benzene gives indane', smilesOf(E.fuseRingOnBond(benz, benz.bonds[1].id, 'c5')) === canon('c1ccc2c(c1)CCC2'))

const tol = E.attachRingAtAtom(b0, b0.atoms[1].id, 'benzene')
check('benzene on the end of a bond gives toluene', smilesOf(tol) === canon('Cc1ccccc1'), smilesOf(tol))
check('attached ring bonds are 30 px', allNear(bondLengths(tol), BOND_PX, 0.01))
check('attached ring points away from the chain', minAtomGap(tol) > 25)
const spiro = E.attachRingAtAtom(cyhex, cyhex.atoms[0].id, 'c5')
check('cyclopentane on a cyclohexane atom gives spiro[4.5]decane', smilesOf(spiro) === canon('C1CCC2(CC1)CCCC2'), smilesOf(spiro))
const spiroBenz = E.attachRingAtAtom(cyhex, cyhex.atoms[0].id, 'benzene')
check('a "benzene" on a ring atom stays valid (no 5-valent carbon)', smilesOf(spiroBenz) !== 'INVALID' && spiroBenz.atoms.every((a) => implicitH(spiroBenz, a) >= 0))

// ---------- chains ----------
const ch = E.addChain(null, null, { x: 0, y: 100 }, { x: 104, y: 100 })
check('chain dragged ~104 px adds 4 bonds (pentane)', ch.bonds.length === 4 && smilesOf(ch) === 'CCCCC', `${ch.bonds.length} ${smilesOf(ch)}`)
check('chain bonds are 30 px', allNear(bondLengths(ch), BOND_PX, 1e-6))
const ys = ch.atoms.map((a) => Math.round(a.y))
check('chain zigzags', ys[0] !== ys[1] && ys[0] === ys[2] && ys[1] === ys[3], ys.join(','))
const chFrom = E.addChain(tol, tol.atoms[0].id, tol.atoms[0], { x: tol.atoms[0].x - 60, y: tol.atoms[0].y })
check('chain from an atom extends that molecule', chFrom.id === tol.id && chFrom.atoms.length === tol.atoms.length + 2 && smilesOf(chFrom) === canon('CCCc1ccccc1'), smilesOf(chFrom))

// ---------- merge ----------
const twoMols: Figure = { id: 'f', height: 200, items: [b0, { ...E.newBondMol({ x: 200, y: 100 }, 0, 'single') }], marks: [] }
const molB = twoMols.items[1] as MolItem
const fig2: Figure = { ...twoMols, marks: [{ kind: 'color', id: 'k1', role: 'participates', target: { t: 'atom', mol: molB.id, atom: molB.atoms[0].id } }] }
const merged = E.mergeMols(fig2, b0.id, molB.id)
check('merging two molecules keeps one item', merged.items.length === 1 && (merged.items[0] as MolItem).atoms.length === 4)
check('marks follow the merged molecule', merged.marks[0].kind === 'color' && (merged.marks[0] as any).target.mol === b0.id)

// ---------- charges and symbols ----------
const ox = E.newAtomMol({ x: 0, y: 0 }, 'O')
let oc = E.setChargeKind(ox, ox.atoms[0].id, 'minus')
check('minus tool makes O⁻ (hydroxide)', oc.atoms[0].charge === -1 && implicitH(oc, oc.atoms[0]) === 1)
oc = E.setChargeKind(oc, oc.atoms[0].id, 'minus')
check('minus again removes the charge', oc.atoms[0].charge === 0)
oc = E.setChargeKind(oc, oc.atoms[0].id, 'plus')
check('plus tool makes H3O+', oc.atoms[0].charge === 1 && implicitH(oc, oc.atoms[0]) === 3)
const cBr = E.newBondMol({ x: 100, y: 100 }, 0, 'single')
const brId = cBr.atoms[1].id
const molCBr: MolItem = { ...cBr, atoms: cBr.atoms.map((a) => (a.id === brId ? { ...a, el: 'Br' } : a)) }
let fs: Figure = { id: 'f', height: 200, items: [molCBr], marks: [] }
const tC = { t: 'atom' as const, mol: molCBr.id, atom: molCBr.atoms[0].id }
const tBr = { t: 'atom' as const, mol: molCBr.id, atom: brId }
fs = E.toggleSymbol(fs, tC, 'dplus')
fs = E.toggleSymbol(fs, tBr, 'dminus')
check('δ+ on C and δ− on Br', fs.marks.length === 2 && (fs.marks[0] as SymbolMark).symbol === 'dplus' && (fs.marks[1] as SymbolMark).symbol === 'dminus')
const pC = symbolPosition(fs, fs.marks[0] as SymbolMark)!
const pBr = symbolPosition(fs, fs.marks[1] as SymbolMark)!
check('δ symbols sit just above their atoms', Math.abs(pC.x - 100) < 1e-6 && pC.y < 92 && pC.y > 84 && Math.abs(pBr.x - 130) < 1e-6 && pBr.y < 90, `${pC.x.toFixed(1)},${pC.y.toFixed(1)} ${pBr.x.toFixed(1)},${pBr.y.toFixed(1)}`)
let fs2 = E.toggleSymbol(fs, tC, 'dminus')
check('δ− on a δ+ atom replaces it', fs2.marks.filter((m) => m.kind === 'symbol' && (m as SymbolMark).target.atom === tC.atom).length === 1 && (fs2.marks[0] as SymbolMark).symbol === 'dminus')
fs2 = E.toggleSymbol(fs2, tC, 'radical')
check('a radical dot can sit beside a δ symbol', fs2.marks.filter((m) => (m as SymbolMark).target.atom === tC.atom).length === 2)
fs2 = E.toggleSymbol(fs2, tC, 'radical')
check('radical again removes it', fs2.marks.filter((m) => (m as SymbolMark).target.atom === tC.atom).length === 1)
const pruned = pruneFigure({ ...fs, items: [{ ...molCBr, atoms: molCBr.atoms.filter((a) => a.id !== brId), bonds: [] }] })
check('symbols on deleted atoms are removed', pruned.marks.length === 1)

// ---------- brackets, selection, copy/paste ----------
const br = E.newBracket({ x: 50, y: 40 }, { x: 10, y: 120 }, 'ts')
check('bracket normalizes its corners', br.x === 10 && br.y === 40 && br.w === 40 && br.h === 80)
const around = E.bracketAround(tol, 'square')
check('bracket around a molecule encloses every atom', tol.atoms.every((a) => a.x > around.x && a.x < around.x + around.w && a.y > around.y && a.y < around.y + around.h))
const sample = sampleNotebook()
const sn2 = sample.pages[1].figures['fig-sn2']
const inLeft = E.itemsInRect(sn2, { x: 40, y: 40, w: 90, h: 120 })
check('box selection picks the hydroxide only', inLeft.length === 1 && inLeft[0] === 'm-oh', inLeft.join(','))
const all = E.itemsInRect(sn2, { x: 0, y: 0, w: 820, h: 200 })
check('box over the whole figure picks every item', all.length === sn2.items.length)
const copy = E.cloneItems(sn2.items, sn2.marks, 24, 24)
const newIds = new Set(copy.items.map((i) => i.id))
check('copies get new item IDs', copy.items.every((i) => !sn2.items.some((o) => o.id === i.id)))
check('copied marks come along and point at the copies', copy.marks.length === sn2.marks.length && copy.marks.every((m) => (m.kind === 'earrow' ? 'mol' in m.from && newIds.has((m.from as any).mol) : 'mol' in m.target && newIds.has((m.target as any).mol))))
const copiedSub = copy.items.find((i) => i.kind === 'mol' && i.name?.includes('bromobutane')) as MolItem
check('copied molecule is the same structure', smilesOf(copiedSub) === smilesOf(sn2.items.find((i) => i.id === 'm-sub') as MolItem))
check('copies are offset by 24 px', Math.abs(copiedSub.atoms[0].x - (sn2.items.find((i) => i.id === 'm-sub') as MolItem).atoms[0].x - 24) < 1e-9)
const onlySub = E.cloneItems(sn2.items.filter((i) => i.id === 'm-sub'), sn2.marks, 0, 0)
check('marks that reach outside the copied items are left behind', onlySub.marks.every((m) => m.kind !== 'earrow' || ('mol' in m.from && (m.from as any).mol !== 'm-oh')))

// ---------- practice ----------
const answer = sn2.marks.filter((m) => m.kind === 'earrow') as ArrowMark[]
const a1 = answer.find((a) => a.from.t === 'lp')!
const attemptOk: ArrowMark = { ...a1, id: 'try1', from: { t: 'atom', mol: 'm-oh', atom: 'o1' } }
const attemptWrong: ArrowMark = { ...a1, id: 'try2', from: a1.to, to: a1.from }
const res = E.checkArrows(answer, [attemptOk, attemptWrong])
check('practice: arrow from the O atom matches the lone-pair arrow', res.verdict.try1 === 'ok')
check('practice: a reversed arrow is wrong', res.verdict.try2 === 'wrong')
check('practice: the C–Br arrow is reported missing', res.missing.length === 1 && res.correct === 1 && res.total === 2)

// ---------- E/Z and R/S from RDKit ----------
const butene = molFromMolfile((() => {
  const m = RD.get_mol('C/C=C/C')
  m.set_new_coords()
  const mb = m.get_molblock()
  m.delete()
  return mb
})())!
const info = molInfoWith(RD, butene)
const dbl = butene.bonds.find((b) => b.order === 2)!
check('E/Z: trans-but-2-ene is (E)', info.ez[dbl.id] === 'E', JSON.stringify(info.ez))
const cis = molFromMolfile((() => {
  const m = RD.get_mol('C/C=C\\C')
  m.set_new_coords()
  const mb = m.get_molblock()
  m.delete()
  return mb
})())!
check('E/Z: cis-but-2-ene is (Z)', Object.values(molInfoWith(RD, cis).ez)[0] === 'Z')
const subInfo = molInfoWith(RD, sn2.items.find((i) => i.id === 'm-sub') as MolItem)
check('R/S still works: sample substrate is (S)', Object.values(subInfo.cip).includes('S') && subInfo.valid)

// ---------- MOL import ----------
const sdf = toMolblock(tol) + '$$$$\n' + toMolblock(b0) + '$$$$\n'
const fromSdf = molFromMolfile(sdf, 'toluene')
check('MOL/SDF import reads the first record and keeps the drawing', !!fromSdf && smilesOf(fromSdf) === smilesOf(tol) && Math.abs(bondLengths(fromSdf)[0] - 30) < 0.05)
check('MOL import centers the structure on 0,0', !!fromSdf && Math.abs(fromSdf.atoms.reduce((s, a) => s + a.x, 0) / fromSdf.atoms.length) < 1e-6)
check('MOL block without its header lines still reads', !!molFromMolfile(toMolblock(tol).split('\n').slice(3).join('\n')))
check('text that is not a MOL file is rejected', molFromMolfile('hello world') === null)

// ---------- substructure search ----------
const pool: MolItem[] = [tol, nap, ch, molCBr, butene, sn2.items.find((i) => i.id === 'm-sub') as MolItem]
const ring = substructSearchWith(RD, 'c1ccccc1', pool)!
check('search benzene ring: toluene and naphthalene', ring.join() === [true, true, false, false, false, false].join(), ring.join())
const brSearch = substructSearchWith(RD, 'CBr', pool)!
check('search C–Br: bromomethane and 2-bromobutane', brSearch.join() === [false, false, false, true, false, true].join(), brSearch.join())
const alkene = substructSearchWith(RD, 'C=C', pool)!
check('search C=C finds but-2-ene, not benzene rings', alkene.join() === [false, false, false, false, true, false].join(), alkene.join())
check('SMARTS works too ([#35] = any bromine)', substructSearchWith(RD, '[#35]', pool)!.filter(Boolean).length === 2)
check('unreadable query returns null', substructSearchWith(RD, 'not a molecule((', pool) === null)

console.log(failures ? `\n${failures} check(s) failed` : '\nAll drawing-tool checks passed')
process.exit(failures ? 1 : 0)
