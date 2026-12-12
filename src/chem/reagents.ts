// Reading the reagents and conditions written on reaction arrows, so they can be indexed:
// "1. BH₃·THF  2. H₂O₂, NaOH" → BH₃·THF, H₂O₂, NaOH. A small dictionary of course reagents
// supplies a canonical name and what each one does; anything else that looks chemical is kept as is.

export type ReagentKind = 'reagent' | 'solvent' | 'condition'

export interface ReagentInfo {
  name: string
  kind: ReagentKind
  /** What it does, in a few words. */
  role: string
  aliases: string[]
}

export const REAGENTS: ReagentInfo[] = [
  // additions to alkenes and alkynes
  { name: 'HBr', kind: 'reagent', role: 'Adds H and Br across C=C or C≡C (Markovnikov, through the more stable cation; shifts possible)', aliases: ['hbr'] },
  { name: 'HCl', kind: 'reagent', role: 'Adds H and Cl (Markovnikov); converts 3° alcohols to chlorides by SN1', aliases: ['hcl', 'conc.hcl'] },
  { name: 'HI', kind: 'reagent', role: 'Adds H and I (Markovnikov)', aliases: ['hi'] },
  { name: 'HX', kind: 'reagent', role: 'Hydrogen halide: Markovnikov addition through a carbocation', aliases: ['hx'] },
  { name: 'ROOR', kind: 'reagent', role: 'Peroxide initiator: with HBr, radical anti-Markovnikov addition', aliases: ['roor', 'peroxides', 'peroxide'] },
  { name: 'Br₂', kind: 'reagent', role: 'Anti addition through a bromonium ion → vicinal dibromide', aliases: ['br2'] },
  { name: 'Cl₂', kind: 'reagent', role: 'Anti addition through a chloronium ion → vicinal dichloride', aliases: ['cl2'] },
  { name: 'I₂', kind: 'reagent', role: 'Iodonium ion; with a nearby carboxylate, iodolactonization', aliases: ['i2'] },
  { name: 'X₂', kind: 'reagent', role: 'Halogen: anti addition through a halonium ion', aliases: ['x2'] },
  { name: 'ICl', kind: 'reagent', role: 'I⁺ is the electrophile; Cl⁻ opens the iodonium ion at the more substituted carbon, anti', aliases: ['icl'] },
  { name: 'BrCl', kind: 'reagent', role: 'Br⁺ is the electrophile; Cl⁻ goes to the more substituted carbon, anti', aliases: ['brcl'] },
  { name: 'NBS', kind: 'reagent', role: 'Br⁺ source: in water gives a bromohydrin (anti); with light, allylic bromination', aliases: ['nbs'] },
  { name: 'H₂O', kind: 'reagent', role: 'Water as nucleophile (hydration, halohydrins) or workup', aliases: ['h2o', 'water'] },
  { name: 'H₃O⁺', kind: 'reagent', role: 'Acid catalyst: Markovnikov hydration through a carbocation (shifts possible); E1 in reverse', aliases: ['h3o+', 'h3o^+', 'h3o^{+}', 'h+', 'h^+', 'h^{+}', 'acid'] },
  { name: 'H₂SO₄', kind: 'reagent', role: 'Strong acid: with heat, E1 dehydration of alcohols (Zaitsev, may shift); dilute, hydration', aliases: ['h2so4', 'conc.h2so4', 'h2so4(cat.)'] },
  { name: 'H₃PO₄', kind: 'reagent', role: 'Acid for dehydration of alcohols (E1)', aliases: ['h3po4'] },
  { name: 'TsOH', kind: 'reagent', role: 'Strong organic acid catalyst (dehydration, acetals)', aliases: ['tsoh', 'p-tsoh', 'ptsoh'] },
  { name: 'Hg(OAc)₂', kind: 'reagent', role: 'Oxymercuration: Markovnikov OH (or OR), anti, no rearrangement (bridged mercurinium ion)', aliases: ['hg(oac)2', 'hgoac2', 'hg(o2cch3)2'] },
  { name: 'NaBH₄', kind: 'reagent', role: 'Hydride source: replaces C–Hg with C–H (demercuration); reduces aldehydes and ketones', aliases: ['nabh4'] },
  { name: 'BH₃·THF', kind: 'reagent', role: 'Hydroboration: syn, B to the less substituted carbon (oxidation then gives anti-Markovnikov OH)', aliases: ['bh3.thf', 'bh3-thf', 'bh3thf', 'bh3', 'b2h6', 'bh3:thf'] },
  { name: 'H₂O₂', kind: 'reagent', role: 'With NaOH: oxidizes C–B to C–OH with retention; after O₃, oxidative workup (acids)', aliases: ['h2o2'] },
  { name: 'NaOH', kind: 'reagent', role: 'Strong base / nucleophile (SN2, E2); with H₂O₂, oxidation of organoboranes', aliases: ['naoh', 'koh', 'oh-', 'oh^-', 'oh^{-}', 'ho-', 'ho^-', 'ho^{-}', 'hydroxide'] },
  { name: 'Sia₂BH', kind: 'reagent', role: 'Bulky borane: one hydroboration of a terminal alkyne → aldehyde after oxidation', aliases: ['sia2bh', '(sia)2bh', 'disiamylborane'] },
  { name: '9-BBN', kind: 'reagent', role: 'Bulky borane: very selective hydroboration; terminal alkyne → aldehyde after oxidation', aliases: ['9-bbn', '9bbn'] },
  { name: 'HgSO₄', kind: 'reagent', role: 'With H₂SO₄ and H₂O: Markovnikov hydration of alkynes → enol → methyl ketone', aliases: ['hgso4', 'hg2+', 'hg^{2+}', 'hg^2+'] },
  { name: 'OsO₄', kind: 'reagent', role: 'Syn dihydroxylation → cis-1,2-diol (osmate ester)', aliases: ['oso4'] },
  { name: 'NaHSO₃', kind: 'reagent', role: 'Workup that cleaves the osmate ester (OsO₄ dihydroxylation)', aliases: ['nahso3', 'nahso3/h2o', 'na2so3'] },
  { name: 'NMO', kind: 'reagent', role: 'Reoxidant for catalytic OsO₄', aliases: ['nmo'] },
  { name: 'KMnO₄', kind: 'reagent', role: 'Cold, dilute, basic: syn diol; hot: cleaves C=C to acids, ketones and CO₂', aliases: ['kmno4', 'hotkmno4', 'coldkmno4'] },
  { name: 'O₃', kind: 'reagent', role: 'Ozonolysis: cleaves C=C into two carbonyls', aliases: ['o3', 'ozone'] },
  { name: 'Me₂S', kind: 'reagent', role: 'Reductive workup after ozonolysis (aldehydes survive)', aliases: ['me2s', 'dms', '(ch3)2s', 'ch3sch3'] },
  { name: 'Zn, HOAc', kind: 'reagent', role: 'Reductive workup after ozonolysis', aliases: ['zn', 'zn/hoac', 'zn,hoac', 'zn/acoh'] },
  { name: 'mCPBA', kind: 'reagent', role: 'Peroxyacid: epoxidation, syn, stereospecific', aliases: ['mcpba', 'rco3h', 'peroxyacid'] },
  { name: 'CH₂I₂, Zn(Cu)', kind: 'reagent', role: 'Simmons–Smith: adds CH₂ to C=C → cyclopropane, stereospecific', aliases: ['ch2i2', 'zn(cu)', 'zn-cu', 'zncu', 'ch2i2,zn(cu)'] },
  { name: 'CHCl₃', kind: 'reagent', role: 'With strong base: dichlorocarbene → gem-dichlorocyclopropane', aliases: ['chcl3', 'chbr3'] },
  // hydrogenation and reduction
  { name: 'H₂', kind: 'reagent', role: 'Hydrogenation: syn addition of H₂ on a metal surface', aliases: ['h2'] },
  { name: 'Pd/C', kind: 'reagent', role: 'Hydrogenation catalyst: alkenes and alkynes all the way to alkanes', aliases: ['pd/c', 'pd-c', 'pdc', 'pd', 'pt', 'pto2', 'ni', 'raneyni'] },
  { name: 'Lindlar catalyst', kind: 'reagent', role: 'Poisoned Pd: alkyne → cis alkene, and stops there', aliases: ['lindlar', "lindlar'scatalyst", 'lindlarcatalyst', 'lindlarcat.', 'pd/caco3', 'pd/baso4'] },
  { name: 'Na or Li, NH₃(l)', kind: 'reagent', role: 'Dissolving-metal reduction: alkyne → trans alkene', aliases: ['na', 'li', 'na/nh3', 'li/nh3', 'na,nh3', 'li,nh3', 'na/nh3(l)', 'li/nh3(l)'] },
  { name: 'NH₃(l)', kind: 'solvent', role: 'Liquid ammonia: solvent for Na/Li reductions and NaNH₂', aliases: ['nh3', 'nh3(l)', 'liq.nh3', 'liquidnh3'] },
  // bases and nucleophiles
  { name: 'NaNH₂', kind: 'reagent', role: 'Very strong base: deprotonates terminal alkynes; double E2 of dihalides → alkynes', aliases: ['nanh2', 'nh2-', 'nh2^-', 'nh2^{-}', 'lnh2', 'knh2'] },
  { name: 'NaH', kind: 'reagent', role: 'Strong base (H₂ leaves); makes alkoxides', aliases: ['nah'] },
  { name: 'NaOEt', kind: 'reagent', role: 'Strong, unhindered base / nucleophile: E2 with 2° and 3° halides, SN2 with 1°', aliases: ['naoet', 'naoch2ch3', 'etona', 'eto-', 'naome', 'naoch3', 'meo-', 'naor', 'ro-'] },
  { name: 'KOtBu', kind: 'reagent', role: 'Bulky strong base: E2 to the less substituted (Hofmann) alkene', aliases: ['kotbu', 'kot-bu', 't-buok', 'tbuok', 'potassiumtert-butoxide', 'kotbu/tbuoh', '(ch3)3cok', 'tbuo-'] },
  { name: 'NaCN', kind: 'reagent', role: 'Good nucleophile: SN2 → nitrile (inversion)', aliases: ['nacn', 'kcn', 'cn-', 'cn^-', 'cn^{-}'] },
  { name: 'NaN₃', kind: 'reagent', role: 'Good nucleophile: SN2 → alkyl azide', aliases: ['nan3', 'n3-', 'n3^-', 'n3^{-}'] },
  { name: 'NaSH', kind: 'reagent', role: 'Good nucleophile: SN2 → thiol', aliases: ['nash', 'hs-', 'hs^-', 'hs^{-}'] },
  { name: 'NaI', kind: 'reagent', role: 'In acetone: SN2 → alkyl iodide (NaCl / NaBr precipitate)', aliases: ['nai', 'nai/acetone', 'nai,acetone'] },
  { name: 'NaOAc', kind: 'reagent', role: 'Weak base, decent nucleophile (SN2 → acetate)', aliases: ['naoac', 'aco-', 'aco^-', 'aco^{-}'] },
  { name: 'NaHCO₃', kind: 'reagent', role: 'Mild base (iodolactonization, workups)', aliases: ['nahco3'] },
  { name: 'CH₃I', kind: 'reagent', role: 'Methyl electrophile: SN2 alkylation (alkynides, alkoxides)', aliases: ['ch3i', 'mei'] },
  { name: 'CH₃Br', kind: 'reagent', role: 'Methyl electrophile: SN2 alkylation', aliases: ['ch3br', 'mebr'] },
  { name: 'CH₃X', kind: 'reagent', role: 'Methyl halide: SN2 electrophile', aliases: ['ch3x', 'mex'] },
  { name: 'RX (1°)', kind: 'reagent', role: 'Primary alkyl halide: SN2 electrophile (alkylation of alkynides)', aliases: ['rx', '1°rx', 'r-x', 'rbr', 'rcl', 'ri', 'ch3ch2br', 'etbr', 'ch3ch2i', 'eti'] },
  { name: 'ROH', kind: 'reagent', role: 'Alcohol as nucleophile: haloethers, alkoxymercuration, solvolysis', aliases: ['roh', 'alcohol'] },
  // alcohol conversions
  { name: 'PBr₃', kind: 'reagent', role: 'Alcohol → alkyl bromide (SN2, inversion, no shifts)', aliases: ['pbr3'] },
  { name: 'SOCl₂', kind: 'reagent', role: 'Alcohol → alkyl chloride', aliases: ['socl2'] },
  { name: 'TsCl', kind: 'reagent', role: 'Alcohol → tosylate (good leaving group, retention at carbon)', aliases: ['tscl', 'tscl,pyridine'] },
  // solvents
  { name: 'THF', kind: 'solvent', role: 'Ether solvent (polar aprotic); carries BH₃', aliases: ['thf'] },
  { name: 'DMSO', kind: 'solvent', role: 'Polar aprotic solvent: speeds SN2 (anions stay unsolvated)', aliases: ['dmso'] },
  { name: 'DMF', kind: 'solvent', role: 'Polar aprotic solvent: speeds SN2', aliases: ['dmf'] },
  { name: 'Acetone', kind: 'solvent', role: 'Polar aprotic solvent (SN2; NaI Finkelstein)', aliases: ['acetone'] },
  { name: 'CH₃CN', kind: 'solvent', role: 'Polar aprotic solvent: speeds SN2', aliases: ['ch3cn', 'mecn', 'acetonitrile'] },
  { name: 'Et₂O', kind: 'solvent', role: 'Diethyl ether: inert solvent', aliases: ['et2o', 'ether', 'diethylether'] },
  { name: 'CH₂Cl₂', kind: 'solvent', role: 'Inert solvent (halogen additions)', aliases: ['ch2cl2', 'dcm'] },
  { name: 'CCl₄', kind: 'solvent', role: 'Inert solvent (halogen additions)', aliases: ['ccl4'] },
  { name: 'EtOH', kind: 'solvent', role: 'Polar protic solvent: favors SN1 / E1; with NaOEt, E2', aliases: ['etoh', 'ch3ch2oh', 'ethanol'] },
  { name: 'MeOH', kind: 'solvent', role: 'Polar protic solvent: favors SN1 / E1', aliases: ['meoh', 'ch3oh', 'methanol'] },
  { name: 't-BuOH', kind: 'solvent', role: 'Bulky alcohol solvent (with KOtBu)', aliases: ['t-buoh', 'tbuoh', '(ch3)3coh'] },
  { name: 'AcOH', kind: 'solvent', role: 'Acetic acid: polar protic solvent', aliases: ['acoh', 'hoac', 'ch3cooh', 'ch3co2h', 'aceticacid'] },
  { name: 'Pyridine', kind: 'solvent', role: 'Weak base / solvent (scavenges HCl)', aliases: ['pyridine', 'py'] },
  // conditions
  { name: 'Heat (Δ)', kind: 'condition', role: 'Favors elimination (E1, E2) over substitution', aliases: ['heat', 'δ', 'Δ'.toLowerCase(), 'reflux', 'warm', 'hot'] },
  { name: 'Light (hν)', kind: 'condition', role: 'Starts radical chain reactions', aliases: ['hν', 'hv', 'light', 'uv'] },
  { name: 'Cold', kind: 'condition', role: 'Low temperature', aliases: ['cold', '0°c', '-78°c', '−78°c'] },
]

const SUBS = '₀₁₂₃₄₅₆₇₈₉'
const SUPS = '⁰¹²³⁴⁵⁶⁷⁸⁹'

const byAlias = new Map<string, ReagentInfo>()
for (const r of REAGENTS) {
  byAlias.set(key(r.name), r)
  for (const a of r.aliases) byAlias.set(key(a), r)
}

/** Plain ASCII text: Unicode sub/superscripts become digits, $\ce{…}$ and **bold** are unwrapped. */
export function plainReagent(s: string): string {
  return s
    .replace(/\$\\ce\{([^$]*)\}\$/g, '$1')
    .replace(/\$([^$]*)\$/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/<\/?(sub|sup|u|b|i|em|strong|span)>/g, '')
    .replace(/[₀-₉]/g, (c) => String(SUBS.indexOf(c)))
    .replace(/[⁰-⁹]/g, (c) => String(SUPS.indexOf(c)))
    .replace(/[¹²³]/g, (c) => String('¹²³'.indexOf(c) + 1))
    .replace(/[⁺₊]/g, '+')
    .replace(/[⁻₋−]/g, '-')
    .replace(/[\^{}]/g, '')
    .replace(/[·•∙]|\*/g, '.')
    .trim()
}

/** Matching key: lowercase, no spaces, no (l)/(aq), no amounts in front ("3 NaNH₂", "excess"). */
export function key(s: string): string {
  return plainReagent(s)
    .toLowerCase()
    .replace(/^(\d+(\.\d+)?\s*(equiv\.?|eq\.?|equivalents?)?|\d+(st|nd|rd|th)|first|second|third|excess|xs\.?|conc\.?|concentrated|dilute|dil\.?|cold|hot|warm|aq\.?|aqueous|cat\.?|catalytic)\s+/g, '')
    .replace(/\s+/g, '')
    .replace(/[–—]/g, '-')
    .replace(/\((aq|g|s)\)$/, '')
    .replace(/\(cat\.?\)$/, '')
}

const NOTE = /^(fast|slow|rate[- ]?determining|rds|concerted|syn|anti|step\s*\d*|then|k\s*[≈=~].*|keq.*|δ[gh].*|−?-?\s*aco-?|loses?.*|removes?.*|equilibrium|tautomeri[sz]ation|workup|work-up|or|and|excess|cat\.?|catalytic|\d+\s*equiv\.?|rt|r\.t\.|room temperature|ring opening|backside|inversion|retention|markovnikov|anti-markovnikov|no shifts?|shifts?)$/i

/** One line of arrow text split into reagent pieces. */
export function splitReagents(text: string): string[] {
  const out: string[] = []
  for (let line of plainReagent(text).split(/\n/)) {
    // step numbers: "1." "2)" "(1)" "i)"
    line = line.replace(/(^|\s)(\(?\d{1,2}[.)]|\((i{1,3}|iv|v)\)|(i{1,3}|iv|v)\))\s+/g, '$1; ')
    let depth = 0
    let cur = ''
    const push = () => {
      const t = cur
        .trim()
        .replace(/^[;,.]+|[;,]+$/g, '')
        .trim()
        .replace(/^(then|and|or|with|in|followed by)\s+/i, '')
      if (t) out.push(t)
      cur = ''
    }
    for (let i = 0; i < line.length; i++) {
      const c = line[i]
      if (c === '(' || c === '[') depth++
      if (c === ')' || c === ']') depth = Math.max(0, depth - 1)
      if (depth === 0 && (c === ',' || c === ';') && !(c === ',' && /\d/.test(line[i - 1] ?? '') && /\d/.test(line[i + 1] ?? ''))) {
        push()
        continue
      }
      if (depth === 0 && c === '/' && !(/\d/.test(line[i - 1] ?? '') && /\d/.test(line[i + 1] ?? '')) && !/^(c|caco3|baso4)\b/i.test(line.slice(i + 1))) {
        push()
        continue
      }
      if (depth === 0 && /^\s(then|or|and|in|with)\s/i.test(line.slice(i, i + 7))) {
        push()
        i += line.slice(i + 1).search(/\s/) + 1
        continue
      }
      cur += c
    }
    push()
  }
  return out
}

export interface ParsedReagent {
  /** Index key (shared by aliases). */
  key: string
  name: string
  kind: ReagentKind
  role: string
  known: boolean
}

/** Reagents and conditions named in an arrow's text. Notes such as "fast" or "K ≈ 10¹³" are skipped. */
export function parseReagents(text: string): ParsedReagent[] {
  const out: ParsedReagent[] = []
  const seen = new Set<string>()
  const add = (p: ParsedReagent) => {
    if (seen.has(p.key)) return
    seen.add(p.key)
    out.push(p)
  }
  for (const piece of splitReagents(text)) {
    if (NOTE.test(piece) || !/[A-Za-z0-9Δν]/.test(piece)) continue
    // temperatures: "−78 °C", "0 °C", "25°C"
    const temp = /^([-−]?\d+(?:\.\d+)?)\s*°\s*C$/.exec(piece)
    if (temp) {
      const name = `${temp[1].replace('-', '−')} °C`
      add({ key: key(name), name, kind: 'condition', role: 'Temperature', known: true })
      continue
    }
    // mechanism notes: "− H⁺" (a species leaving), "2° → 3°", "(E1, Zaitsev)", "SN2"
    if (/^[-−]/.test(piece) || /[→⇌↔]/.test(piece) || /^\(.*\)$/.test(piece) || /^(s[n][12]|e[12]|e1cb)$/i.test(piece)) continue
    // a remark in parentheses after the reagent: "acetone (SN2, inversion)", "OsO₄ (or cold KMnO₄)"
    const remark = /^(.*\S)\s*\(([^()]*)\)$/.exec(piece)
    if (remark && remark[1] && !/^[A-Z][a-z]?$/.test(remark[2].trim())) {
      out.push(...parseReagents(remark[1]).filter((r) => !seen.has(r.key)))
      parseReagents(remark[1]).forEach((r) => seen.add(r.key))
      // only alternatives count ("or cold KMnO₄"); other remarks are notes or exam codes
      if (/^(or|also)\s/i.test(remark[2].trim())) for (const r of parseReagents(remark[2])) add(r)
      continue
    }
    const k = key(piece)
    const hit = byAlias.get(k)
    if (hit) {
      add({ key: key(hit.name), name: hit.name, kind: hit.kind, role: hit.role, known: true })
      continue
    }
    // functional-group shorthand is not a reagent
    if (/^(OH|SH|NH2?|CO2H|COOH|CHO|CO2R|OR|R|R′|Ar|X|C=O|C=C|C≡C)$/.test(plainReagent(piece))) continue
    const words = piece.split(/\s+/)
    // "H2O at the more substituted C": a known reagent first, then words
    const lead = byAlias.get(key(words[0])) ?? (words.length > 1 ? byAlias.get(key(words.slice(0, 2).join(' '))) : undefined)
    if (lead) {
      add({ key: key(lead.name), name: lead.name, kind: lead.kind, role: lead.role, known: true })
      continue
    }
    // otherwise keep short pieces that look chemical: one or two words, no plain English words
    const wordy = words.some((w) => /^[a-z]{3,}$/.test(w.replace(/[().,]/g, '')))
    if (words.length <= 2 && !wordy && /[A-Z]/.test(piece) && piece.length <= 24) add({ key: k, name: prettyFormula(piece), kind: 'reagent', role: '', known: false })
  }
  return out
}

/** "H2O2" → "H₂O₂", "H3O+" → "H₃O⁺" (digits after a letter or bracket become subscripts). */
export function prettyFormula(s: string): string {
  return plainReagent(s)
    .replace(/([A-Za-z)\]])(\d+)/g, (_, a: string, d: string) => a + [...d].map((c) => SUBS[+c]).join(''))
    .replace(/([A-Za-z₀-₉)\]])(\d?)([+-])(?=$|[\s,;)])/g, (_, a: string, d: string, sg: string) => a + (d ? SUPS[+d] : '') + (sg === '+' ? '⁺' : '⁻'))
}

export function reagentInfo(name: string): ReagentInfo | undefined {
  return byAlias.get(key(name))
}
