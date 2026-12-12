// The start page: create notebooks, open existing ones, and search every note
// by text or by structure (substructure search with RDKit).
import React, { useEffect, useRef, useState } from 'react'
import { Copy, Download, Ellipsis, FileInput, FileText, FlaskConical, FolderOpen, Hexagon, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { useStore } from '../store'
import type { MolItem, Notebook, NotebookMeta } from '../types'
import {
  addNotebook,
  deleteNotebook,
  download,
  duplicateNotebook,
  loadAllNotebooks,
  loadNotebook,
  notebookToZip,
  pickFile,
  plainText,
  renameNotebook,
  zipToNotebook,
} from '../persist'
import { openNotebookById, openReagentIndex } from '../nav'
import { importHtml, importMarkdown } from '../import/htmlNotes'
import { blankNotebook, sampleNotebook } from '../sample'
import { MoleculePreview } from '../chem/MoleculeView'
import { resolveStructure } from '../chem/lookup'
import { smilesToMol, substructSearch } from '../chem/rdkit'
import { RingIcon } from '../figure/icons'

export const APP_VERSION = 'v0.3'

interface Result {
  key: string
  nbId: string
  nbTitle: string
  pageId: string
  pageTitle: string
  figureId?: string
  snippet?: { before: string; hit: string; after: string }
  mol?: MolItem
}

export function relTime(t: number, now = Date.now()): string {
  if (!t) return ''
  const s = Math.max(0, (now - t) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 2 * 86400) return 'yesterday'
  const d = new Date(t)
  const sameYear = d.getFullYear() === new Date(now).getFullYear()
  return d.toLocaleDateString(undefined, sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' })
}

function snippetAround(text: string, q: string): Result['snippet'] | undefined {
  const i = text.toLowerCase().indexOf(q.toLowerCase())
  if (i < 0) return undefined
  const start = Math.max(0, i - 50)
  const end = Math.min(text.length, i + q.length + 80)
  return { before: (start > 0 ? '…' : '') + text.slice(start, i), hit: text.slice(i, i + q.length), after: text.slice(i + q.length, end) + (end < text.length ? '…' : '') }
}

function textSearch(nbs: Notebook[], q: string): Result[] {
  const out: Result[] = []
  const needle = q.toLowerCase()
  for (const nb of nbs) {
    for (const p of nb.pages) {
      const extra: string[] = []
      for (const f of Object.values(p.figures)) {
        for (const it of f.items) {
          if (it.kind === 'text') extra.push(it.text)
          if (it.kind === 'mol' && it.name) extra.push(it.name)
        }
      }
      const body = plainText(p.markdown) + (extra.length ? ' · ' + extra.join(' · ') : '')
      const inTitle = p.title.toLowerCase().includes(needle) || nb.title.toLowerCase().includes(needle)
      const snip = snippetAround(body, q)
      if (inTitle || snip) out.push({ key: `${nb.id}:${p.id}`, nbId: nb.id, nbTitle: nb.title, pageId: p.id, pageTitle: p.title, snippet: snip })
      if (out.length >= 40) return out
    }
  }
  return out
}

function NotebookCard({
  meta,
  big,
  menuOpen,
  renaming,
  onOpen,
  onMenu,
  onRenameStart,
  onRenameDone,
  onDuplicate,
  onDownload,
  onDelete,
}: {
  meta: NotebookMeta
  big?: boolean
  menuOpen: boolean
  renaming: boolean
  onOpen: () => void
  onMenu: () => void
  onRenameStart: () => void
  onRenameDone: (title: string | null) => void
  onDuplicate: () => void
  onDownload: () => void
  onDelete: () => void
}) {
  const [title, setTitle] = useState(meta.title)
  useEffect(() => setTitle(meta.title), [meta.title, renaming])
  return (
    <div
      className={`nb-card${big ? ' big' : ''}`}
      role="button"
      tabIndex={0}
      data-nb={meta.id}
      onClick={() => !renaming && onOpen()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !renaming && e.target === e.currentTarget) onOpen()
      }}
    >
      <div className="nb-thumb">
        {meta.thumb && meta.thumb.atoms.length ? (
          <MoleculePreview mol={meta.thumb} width={big ? 300 : 236} height={big ? 150 : 112} />
        ) : (
          <span className="nb-thumb-empty">
            <RingIcon kind="benzene" size={44} />
          </span>
        )}
      </div>
      <div className="nb-info">
        {renaming ? (
          <input
            className="nb-rename"
            autoFocus
            value={title}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Enter') onRenameDone(title.trim() || meta.title)
              if (e.key === 'Escape') onRenameDone(null)
            }}
            onBlur={() => onRenameDone(title.trim() || meta.title)}
          />
        ) : (
          <div className="nb-card-title">{meta.title}</div>
        )}
        <div className="nb-meta">
          {meta.pageCount} {meta.pageCount === 1 ? 'page' : 'pages'} · {meta.figureCount} {meta.figureCount === 1 ? 'figure' : 'figures'}
          {meta.updatedAt ? ` · edited ${relTime(meta.updatedAt)}` : ''}
        </div>
        {meta.snippet && <div className="nb-snippet">{meta.snippet}</div>}
      </div>
      <button
        className="nb-menu-btn"
        title="More"
        aria-label="More actions"
        onClick={(e) => {
          e.stopPropagation()
          onMenu()
        }}
      >
        <Ellipsis size={16} />
      </button>
      {menuOpen && (
        <div className="nb-menu" onClick={(e) => e.stopPropagation()}>
          <button onClick={onRenameStart}>
            <Pencil size={14} /> Rename
          </button>
          <button onClick={onDuplicate}>
            <Copy size={14} /> Duplicate
          </button>
          <button onClick={onDownload}>
            <Download size={14} /> Download .benzene
          </button>
          <button className="danger" onClick={onDelete}>
            <Trash2 size={14} /> Delete
          </button>
        </div>
      )}
    </div>
  )
}

export function Home() {
  const library = useStore((s) => s.library)
  const lastOpened = useStore((s) => s.lastOpened)
  const storage = useStore((s) => s.ui.storage)
  const [menu, setMenu] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<'text' | 'structure'>('text')
  const [results, setResults] = useState<Result[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [queryMol, setQueryMol] = useState<MolItem | null>(null)
  const [note, setNote] = useState('')
  const [importing, setImporting] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [menu])

  useEffect(() => {
    const query = q.trim()
    setNote('')
    if (!query) {
      setResults(null)
      setQueryMol(null)
      setSearching(false)
      return
    }
    const my = ++seq.current
    setSearching(true)
    const t = setTimeout(async () => {
      const nbs = await loadAllNotebooks()
      if (my !== seq.current) return
      if (mode === 'text') {
        setQueryMol(null)
        setResults(textSearch(nbs, query))
        setSearching(false)
        return
      }
      const entries: Result[] = []
      const mols: MolItem[] = []
      for (const nb of nbs)
        for (const p of nb.pages)
          for (const f of Object.values(p.figures))
            for (const it of f.items)
              if (it.kind === 'mol' && it.atoms.length) {
                entries.push({ key: `${nb.id}:${p.id}:${f.id}:${it.id}`, nbId: nb.id, nbTitle: nb.title, pageId: p.id, pageTitle: p.title, figureId: f.id, mol: it })
                mols.push(it)
              }
      // SMILES or SMARTS first (offline); otherwise look the name up
      let qSmiles = query
      let hits = await substructSearch(query, mols)
      if (!hits) {
        const r = await resolveStructure(query)
        if (my !== seq.current) return
        if (r) {
          qSmiles = r.smiles
          hits = await substructSearch(r.smiles, mols)
        }
      }
      if (my !== seq.current) return
      if (!hits) {
        setResults([])
        setQueryMol(null)
        setNote('Could not read that structure. Try a SMILES string (c1ccccc1, C=O, CBr) or a common name.')
        setSearching(false)
        return
      }
      const qm = await smilesToMol(qSmiles, 0, 0).catch(() => null)
      if (my !== seq.current) return
      setQueryMol(qm)
      setResults(entries.filter((_, i) => hits![i]).slice(0, 40))
      setSearching(false)
    }, 320)
    return () => clearTimeout(t)
  }, [q, mode])

  const open = (id: string, pageId?: string, figureId?: string) => {
    void openNotebookById(id, pageId, figureId)
  }
  const create = async (nb: Notebook) => {
    const saved = await addNotebook(nb)
    open(saved.id)
  }
  const importFile = async () => {
    const f = await pickFile('.benzene,.zip')
    if (!f) return
    try {
      const nb = zipToNotebook(new Uint8Array(await f.arrayBuffer()))
      await create(nb)
    } catch (err: any) {
      window.alert(err?.message ?? 'Could not open that file.')
    }
  }
  /** HTML or Markdown notes → a new notebook (structure drawings become editable figures). */
  const importNotes = async () => {
    const f = await pickFile('.html,.htm,.md,.markdown,.txt')
    if (!f) return
    setImporting(true)
    try {
      const text = await f.text()
      let nb: Notebook
      let msg: string
      if (/\.(md|markdown|txt)$/i.test(f.name)) {
        nb = importMarkdown(text, f.name)
        msg = `Imported ${f.name}.`
      } else {
        const { notebook, report } = importHtml(text, { fallbackTitle: f.name.replace(/\.html?$/i, '') })
        nb = notebook
        msg =
          `Imported ${report.pages} ${report.pages === 1 ? 'page' : 'pages'}` +
          (report.converted ? `: ${report.converted} drawings are now editable structures (${report.molecules} molecules)` : '') +
          (report.pictures ? `, ${report.pictures} kept as pictures` : '') +
          '.'
      }
      const saved = await addNotebook(nb)
      useStore.getState().setUI({ notice: msg })
      open(saved.id)
    } catch (err: any) {
      window.alert(err?.message ?? 'Could not import that file.')
    } finally {
      setImporting(false)
    }
  }
  const downloadNb = async (id: string) => {
    const nb = await loadNotebook(id)
    if (nb) download(`${nb.title || 'Notebook'}.benzene`, notebookToZip(nb), 'application/zip')
  }

  const featured = lastOpened ? library.find((m) => m.id === lastOpened) : undefined
  const card = (m: NotebookMeta, big = false) => (
    <NotebookCard
      key={(big ? 'big-' : '') + m.id}
      meta={m}
      big={big}
      menuOpen={menu === (big ? 'big-' : '') + m.id}
      renaming={renaming === (big ? 'big-' : '') + m.id}
      onOpen={() => open(m.id)}
      onMenu={() => setMenu(menu === (big ? 'big-' : '') + m.id ? null : (big ? 'big-' : '') + m.id)}
      onRenameStart={() => {
        setMenu(null)
        setRenaming((big ? 'big-' : '') + m.id)
      }}
      onRenameDone={(t) => {
        setRenaming(null)
        if (t && t !== m.title) void renameNotebook(m.id, t)
      }}
      onDuplicate={() => {
        setMenu(null)
        void duplicateNotebook(m.id)
      }}
      onDownload={() => {
        setMenu(null)
        void downloadNb(m.id)
      }}
      onDelete={() => {
        setMenu(null)
        if (window.confirm(`Delete "${m.title}"? This removes it from this browser. Download it first if you want to keep a copy.`)) void deleteNotebook(m.id)
      }}
    />
  )

  return (
    <div className="home">
      <div className="home-inner">
        <header className="home-head">
          <div className="home-brand">
            <span className="brand-mark">⌬</span> Benzene <span className="brand-ver">{APP_VERSION}</span>
          </div>
          <div className="home-tag">Chemistry notes where every structure is data.</div>
        </header>

        <div className="home-actions">
          <button className="home-btn primary" data-action="new" onClick={() => void create(blankNotebook())}>
            <Plus size={16} /> New notebook
          </button>
          <button className="home-btn" data-action="example" onClick={() => void create({ ...sampleNotebook(), title: 'Chem 220 (example)' })}>
            <FileText size={16} /> New from example
          </button>
          <button className="home-btn" data-action="open" onClick={() => void importFile()}>
            <FolderOpen size={16} /> Open .benzene file…
          </button>
          <button className="home-btn" data-action="import" disabled={importing} onClick={() => void importNotes()} title="Turn an HTML page (such as a review sheet) or a Markdown file into a notebook; structure drawings become editable">
            <FileInput size={16} /> {importing ? 'Importing…' : 'Import notes (HTML, Markdown)…'}
          </button>
          <button className="home-btn" data-action="reagents" onClick={() => void openReagentIndex(null)} title="Find reactions by reagent across all notebooks">
            <FlaskConical size={16} /> Reagent index
          </button>
        </div>

        <div className="home-search">
          <div className="hs-box">
            <Search size={16} className="hs-icon" />
            <input
              className="hs-input"
              value={q}
              placeholder={mode === 'text' ? 'Search all notes…' : 'Find a substructure: benzene, C=O, CBr, c1ccncc1…'}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search"
            />
            {q && (
              <button className="icon-btn" onClick={() => setQ('')} aria-label="Clear search">
                <X size={15} />
              </button>
            )}
          </div>
          <div className="hs-modes" role="tablist">
            <button className={`hs-mode${mode === 'text' ? ' on' : ''}`} onClick={() => setMode('text')} role="tab" aria-selected={mode === 'text'}>
              Text
            </button>
            <button className={`hs-mode${mode === 'structure' ? ' on' : ''}`} onClick={() => setMode('structure')} role="tab" aria-selected={mode === 'structure'}>
              <Hexagon size={13} /> Structure
            </button>
          </div>
        </div>

        {results !== null && (
          <section className="home-results">
            <div className="hr-head">
              {searching ? 'Searching…' : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
              {mode === 'structure' && queryMol && (
                <span className="hr-query">
                  containing <MoleculePreview mol={queryMol} width={70} height={40} />
                </span>
              )}
            </div>
            {note && <div className="muted hr-note">{note}</div>}
            {results.map((r) => (
              <button key={r.key} className="hr-item" onClick={() => open(r.nbId, r.pageId, r.figureId)}>
                {r.mol && (
                  <span className="hr-mol">
                    <MoleculePreview mol={r.mol} width={120} height={64} />
                  </span>
                )}
                <span className="hr-text">
                  <span className="hr-title">
                    {r.nbTitle} › {r.pageTitle || 'Untitled page'}
                  </span>
                  {r.snippet && (
                    <span className="hr-snip">
                      {r.snippet.before}
                      <mark>{r.snippet.hit}</mark>
                      {r.snippet.after}
                    </span>
                  )}
                  {r.mol?.name && <span className="hr-snip">{r.mol.name}</span>}
                </span>
              </button>
            ))}
          </section>
        )}

        {storage === 'unavailable' && (
          <div className="home-warn">Browser storage is unavailable here (a private window?), so notebooks are kept only until you close this tab. Use Download to keep a copy.</div>
        )}

        {featured && results === null && (
          <section>
            <h3 className="home-h">Continue</h3>
            <div className="nb-featured">{card(featured, true)}</div>
          </section>
        )}

        <section>
          <h3 className="home-h">Notebooks</h3>
          {library.length ? (
            <div className="nb-grid">{library.map((m) => card(m))}</div>
          ) : (
            <div className="home-empty">No notebooks yet. Start a new one, or open a .benzene file.</div>
          )}
        </section>

        <footer className="home-foot">
          Notebooks are saved in this browser. Download a notebook (⋯ menu) to back it up or move it to another computer.
        </footer>
      </div>
    </div>
  )
}
