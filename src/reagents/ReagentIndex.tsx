// The reagent index page: find reactions by reagent across your notebooks, like the
// "what to use for each transformation" table of a final review, built from your own figures.
import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FilePlus2, FlaskConical, Search, X } from 'lucide-react'
import { useStore } from '../store'
import type { Notebook } from '../types'
import { loadAllNotebooks, loadNotebook, saveNotebookNow } from '../persist'
import { goHome, openNotebookById } from '../nav'
import { uid } from '../chem/model'
import { buildIndex, entryMatches, indexMarkdown, type IndexEntry, type TableReaction } from './buildIndex'
import { renderInline } from '../ui/richText'
import { ReactionPreview } from './ReactionPreview'

/** A reaction from a table row: from → (reagents) → to. */
function RowPreview({ row }: { row: TableReaction }) {
  const reagents = row.reagents.replace(/\\([|*_`[\]])/g, '$1')
  return (
    <span className="ri-row">
      {row.from && <span className="ri-row-end">{row.from}</span>}
      <span className="ri-row-arrow">
        <span className="ri-row-reagents" dangerouslySetInnerHTML={{ __html: renderInline(reagents) }} />
        <svg width="100%" height="8" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
          <line x1="0" y1="4" x2="93" y2="4" stroke="currentColor" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
          <polygon points="100,4 91,0.6 91,7.4" fill="currentColor" />
        </svg>
      </span>
      {row.to && <span className="ri-row-end">{row.to}</span>}
    </span>
  )
}

const KINDS = [
  { kind: 'reagent', title: 'Reagents' },
  { kind: 'solvent', title: 'Solvents' },
  { kind: 'condition', title: 'Conditions' },
] as const

export function ReagentIndex() {
  const from = useStore((s) => s.ui.indexFrom)
  const library = useStore((s) => s.library)
  const [scope, setScope] = useState<'this' | 'all'>(from ? 'this' : 'all')
  const [nbs, setNbs] = useState<Notebook[] | null>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Record<string, boolean>>({})

  useEffect(() => {
    let alive = true
    loadAllNotebooks().then((list) => alive && setNbs(list))
    return () => {
      alive = false
    }
  }, [library.length])

  const fromTitle = from ? (library.find((m) => m.id === from)?.title ?? 'this notebook') : ''
  const entries = useMemo(() => {
    if (!nbs) return null
    return buildIndex(scope === 'this' && from ? nbs.filter((n) => n.id === from) : nbs)
  }, [nbs, scope, from])
  const shown = entries?.filter((e) => entryMatches(e, q)) ?? []
  const letters = [...new Set(shown.filter((e) => e.kind === 'reagent').map((e) => e.name.replace(/^[^A-Za-z]+/, '')[0]?.toUpperCase() ?? '#'))]

  const back = () => {
    if (from) void openNotebookById(from)
    else goHome()
  }

  const saveAsPage = async () => {
    if (!from || !entries) return
    const nb = await loadNotebook(from)
    if (!nb) return
    const page = { id: uid('p'), title: 'Reagent index', markdown: indexMarkdown(entries), figures: {}, updatedAt: Date.now() }
    await saveNotebookNow({ ...nb, pages: [...nb.pages, page] })
    await openNotebookById(from, page.id)
  }

  const useRow = (e: IndexEntry) => {
    const many = e.uses.length > 6 && !open[e.key]
    const uses = many ? e.uses.slice(0, 6) : e.uses
    return (
      <div className="ri-uses">
        {uses.map((u, i) => (
          <button
            key={i}
            className={`ri-use${u.row ? ' ri-use-row' : ''}`}
            title={`Open ${u.nbTitle} › ${u.pageTitle}`}
            onClick={() => void openNotebookById(u.nbId, u.pageId, u.figureId)}
          >
            {u.reaction ? <ReactionPreview r={u.reaction} /> : u.row ? <RowPreview row={u.row} /> : null}
            <span className="ri-where">
              {scope === 'all' && <b>{u.nbTitle} › </b>}
              {u.pageTitle || 'Untitled page'}
            </span>
          </button>
        ))}
        {many && (
          <button className="chip" onClick={() => setOpen({ ...open, [e.key]: true })}>
            {e.uses.length - 6} more
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="rindex">
      <div className="rindex-inner">
        <header className="ri-head">
          <button className="home-btn" onClick={back}>
            <ArrowLeft size={15} /> {from ? `Back to ${fromTitle}` : 'All notebooks'}
          </button>
          <h1>
            <FlaskConical size={22} /> Reagent index
          </h1>
          <p className="ri-sub">
            Every reagent and condition written on a reaction arrow, or listed in a table with a Reagents column, gathered from your notes. Click a reaction to open it.
            To add one, draw an arrow in a figure and type its reagents (or double-click an existing arrow).
          </p>
          <div className="ri-tools">
            <div className="hs-box ri-search">
              <Search size={15} className="hs-icon" />
              <input className="hs-input" value={q} placeholder="Filter: NaBH4, ozonolysis, THF, heat…" onChange={(e) => setQ(e.target.value)} aria-label="Filter reagents" />
              {q && (
                <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear filter">
                  <X size={14} />
                </button>
              )}
            </div>
            {from && (
              <div className="hs-modes" role="tablist">
                <button className={`hs-mode${scope === 'this' ? ' on' : ''}`} onClick={() => setScope('this')} role="tab" aria-selected={scope === 'this'}>
                  This notebook
                </button>
                <button className={`hs-mode${scope === 'all' ? ' on' : ''}`} onClick={() => setScope('all')} role="tab" aria-selected={scope === 'all'}>
                  All notebooks
                </button>
              </div>
            )}
            {from && scope === 'this' && entries && entries.length > 0 && (
              <button className="home-btn" onClick={() => void saveAsPage()} title="Add a page with this index as a table (a snapshot) to the notebook">
                <FilePlus2 size={15} /> Save as a page
              </button>
            )}
          </div>
          {letters.length > 4 && (
            <nav className="ri-az" aria-label="Jump to letter">
              {letters.map((l) => (
                <a key={l} href={`#ri-${l}`} onClick={(ev) => {
                  ev.preventDefault()
                  document.getElementById(`ri-${l}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                }}>
                  {l}
                </a>
              ))}
            </nav>
          )}
        </header>

        {!entries && <div className="muted ri-empty">Gathering reactions…</div>}
        {entries && !entries.length && (
          <div className="ri-empty">
            No reagents yet{scope === 'this' && from ? ' in this notebook' : ''}. Draw a reaction arrow in a figure, then type its reagents in the bar that appears
            above the figure.
          </div>
        )}
        {entries && entries.length > 0 && !shown.length && <div className="ri-empty">Nothing matches “{q}”.</div>}

        {KINDS.map(({ kind, title }) => {
          const list = shown.filter((e) => e.kind === kind)
          if (!list.length) return null
          let lastLetter = ''
          return (
            <section key={kind} className="ri-section">
              <h2 className="home-h">
                {title} <span className="ri-count">{list.length}</span>
              </h2>
              {list.map((e) => {
                const letter = e.name.replace(/^[^A-Za-z]+/, '')[0]?.toUpperCase() ?? '#'
                const anchor = kind === 'reagent' && letter !== lastLetter ? `ri-${letter}` : undefined
                lastLetter = letter
                return (
                  <article key={e.key} id={anchor} className="ri-entry" data-reagent={e.key}>
                    <div className="ri-meta">
                      <div className="ri-name">{e.name}</div>
                      <div className="ri-role">{e.role || <span className="muted">Not in the built-in list.</span>}</div>
                      <div className="ri-n">
                        {e.uses.length} {e.uses.length === 1 ? 'reaction' : 'reactions'}
                      </div>
                    </div>
                    {useRow(e)}
                  </article>
                )
              })}
            </section>
          )
        })}
      </div>
    </div>
  )
}
