// The reagent index: every reagent, solvent and condition written on a reaction arrow,
// with each reaction it appears in (reactants → products) and where to find it.
import type { Notebook } from '../types'
import { reactionsIn, type Reaction } from '../figure/scheme'
import { parseReagents, type ReagentKind } from '../chem/reagents'

/** A reaction written as a table row ("To make | From | Reagents"), not drawn. */
export interface TableReaction {
  from: string
  to: string
  reagents: string
}

export interface ReactionUse {
  nbId: string
  nbTitle: string
  pageId: string
  pageTitle: string
  /** Drawn reactions: the figure and the arrow's reaction. */
  figureId?: string
  reaction?: Reaction
  /** Reactions listed in a table with a Reagents column. */
  row?: TableReaction
}

export interface IndexEntry {
  key: string
  name: string
  kind: ReagentKind
  role: string
  known: boolean
  uses: ReactionUse[]
}

/** Page order of figures: as they appear in the page's Markdown. */
function figureIds(markdown: string, figures: Record<string, unknown>): string[] {
  const ids = [...markdown.matchAll(/\]\(figure:([^)\s]+)\)/g)].map((m) => m[1]).filter((id) => figures[id])
  for (const id of Object.keys(figures)) if (!ids.includes(id)) ids.push(id)
  return ids
}

const cellText = (s: string) =>
  s
    .replace(/\$\\ce\{([^$]*)\}\$/g, '$1')
    .replace(/<\/?(sub|sup|u)>/g, '')
    .replace(/\\([|*_`$[\]])/g, '$1')
    .replace(/\*\*|==/g, '')
    .trim()

/** Rows of Markdown tables that have a Reagents column (also inside callouts). */
export function tableReactions(markdown: string): TableReaction[] {
  const out: TableReaction[] = []
  const lines = markdown.split('\n').map((l) => l.replace(/^(>\s?)+/, '').trim())
  const cells = (l: string) =>
    l
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim())
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].startsWith('|') || !/^\|[\s:|-]+\|$/.test(lines[i + 1])) continue
    const head = cells(lines[i]).map((h) => cellText(h).toLowerCase())
    if (head.some((h) => h.includes('what it does'))) continue // a saved copy of this index
    const rc = head.findIndex((h) => /^(reagents?|conditions|reagents? (and|&|\/) conditions|试剂|条件)$/.test(h))
    if (rc < 0) continue
    const tc = head.findIndex((h, k) => k !== rc && /(to make|product|gives|产物|得到)/.test(h))
    const fc = head.findIndex((h, k) => k !== rc && /^(from|starting material|substrate|reactant|起始物|原料)$/.test(h))
    for (let j = i + 2; j < lines.length && lines[j].startsWith('|'); j++) {
      const row = cells(lines[j])
      const filled = row.filter((c) => cellText(c)).length
      if (filled <= 1 && /^\*\*/.test(row[0] ?? '')) continue // a group heading row
      const reagents = row[rc] ?? ''
      if (!cellText(reagents)) continue
      out.push({ from: fc >= 0 ? cellText(row[fc] ?? '') : '', to: tc >= 0 ? cellText(row[tc] ?? '') : '', reagents })
    }
  }
  return out
}

export function buildIndex(nbs: Notebook[]): IndexEntry[] {
  const map = new Map<string, IndexEntry>()
  const add = (text: string, use: ReactionUse) => {
    for (const g of parseReagents(text)) {
      const e = map.get(g.key) ?? { key: g.key, name: g.name, kind: g.kind, role: g.role, known: g.known, uses: [] }
      e.uses.push(use)
      map.set(g.key, e)
    }
  }
  for (const nb of nbs) {
    for (const p of nb.pages) {
      const at = { nbId: nb.id, nbTitle: nb.title, pageId: p.id, pageTitle: p.title }
      for (const fid of figureIds(p.markdown, p.figures)) {
        for (const r of reactionsIn(p.figures[fid])) {
          const text = [r.above, r.below].filter(Boolean).join('\n')
          if (text) add(text, { ...at, figureId: fid, reaction: r })
        }
      }
      for (const row of tableReactions(p.markdown)) add(row.reagents, { ...at, row })
    }
  }
  const sortKey = (s: string) => s.replace(/^[^A-Za-z]+/, '').toLowerCase()
  return [...map.values()].sort((a, b) => sortKey(a.name).localeCompare(sortKey(b.name)) || a.name.localeCompare(b.name))
}

/** Does an entry match a filter typed by the user (name, what it does, or where it is used)? */
export function entryMatches(e: IndexEntry, q: string): boolean {
  const s = q.trim().toLowerCase()
  if (!s) return true
  const flat = (x: string) => x.toLowerCase().replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
  const hay = flat(`${e.name} ${e.role} ${e.uses.map((u) => `${u.pageTitle} ${u.reaction ? `${u.reaction.above} ${u.reaction.below}` : ''} ${u.row ? `${u.row.from} ${u.row.to} ${u.row.reagents}` : ''}`).join(' ')}`)
  return hay.includes(flat(s))
}

/** The index as a Markdown table (for "Save as a page"). */
export function indexMarkdown(entries: IndexEntry[], when = new Date()): string {
  const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')
  const lines = [
    `Every reagent written on a reaction arrow in this notebook, gathered on ${when.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}. This page is a snapshot; open the Reagent index for the live version.`,
    '',
  ]
  for (const kind of ['reagent', 'solvent', 'condition'] as const) {
    const list = entries.filter((e) => e.kind === kind)
    if (!list.length) continue
    lines.push(`## ${kind === 'reagent' ? 'Reagents' : kind === 'solvent' ? 'Solvents' : 'Conditions'}`, '')
    lines.push('| Reagent | What it does | Where |', '| --- | --- | --- |')
    for (const e of list) {
      const pages = [...new Set(e.uses.map((u) => u.pageTitle || 'Untitled page'))]
      lines.push(`| **${cell(e.name)}** | ${cell(e.role || '—')} | ${cell(pages.join(' · '))} |`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
