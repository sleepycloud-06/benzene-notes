import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor } from '@tiptap/react'
import { CircleHelp, Code2, Eye, EyeOff, FileDown, FileText, FlaskConical, FolderOpen, House, Plus, Printer, Save, Trash2 } from 'lucide-react'
import { useStore } from './store'
import type { MolItem, Page, RoleKey } from './types'
import { NoteEditor } from './editor/NoteEditor'
import { WritingToolbar, insertFormula } from './editor/Toolbar'
import { docToMarkdown } from './markdown/toMarkdown'
import { InsertMoleculeDialog } from './ui/InsertMolecule'
import { Modal } from './ui/Modal'
import { bbox, translateMol } from './chem/model'
import { addNotebook, download, notebookToZip, pickFile, zipToNotebook } from './persist'
import { MARGIN_X } from './figure/geometry'
import { Home, APP_VERSION } from './home/Home'
import { goHome, openNotebookById, openReagentIndex } from './nav'
import { ReagentIndex } from './reagents/ReagentIndex'

function Sidebar({ onOpenHelp }: { onOpenHelp: () => void }) {
  const nb = useStore((s) => s.notebook)!
  const currentPageId = useStore((s) => s.currentPageId)
  const ui = useStore((s) => s.ui)
  const { selectPage, addPage, deletePage, setNotebookTitle } = useStore.getState()
  const page = nb.pages.find((p) => p.id === currentPageId)

  const saveFile = () => download(`${nb.title || 'Notebook'}.benzene`, notebookToZip(nb), 'application/zip')
  const openFile = async () => {
    const f = await pickFile('.benzene,.zip')
    if (!f) return
    try {
      const next = await addNotebook(zipToNotebook(new Uint8Array(await f.arrayBuffer())))
      await openNotebookById(next.id)
    } catch (err: any) {
      window.alert(err?.message ?? 'Could not open that file.')
    }
  }
  const exportMd = () => {
    if (page) download(`${page.title || 'page'}.md`, page.markdown, 'text/markdown')
  }

  return (
    <aside className="sidebar">
      <div className="brand">
        <button className="home-link" onClick={goHome} title="All notebooks (start page)" aria-label="All notebooks">
          <House size={15} />
        </button>
        <span className="brand-mark">⌬</span> Benzene <span className="brand-ver">{APP_VERSION}</span>
      </div>
      <input className="nb-title" value={nb.title} onChange={(e) => setNotebookTitle(e.target.value)} aria-label="Notebook title" />
      <div className="pages">
        {nb.pages.map((p) => (
          <div key={p.id} className={`page-link${p.id === currentPageId ? ' active' : ''}`} onClick={() => selectPage(p.id)}>
            <FileText size={14} className="pl-icon" />
            <span className="pl-title">{p.title || 'Untitled page'}</span>
            <button
              className="del"
              title="Delete page"
              onClick={(e) => {
                e.stopPropagation()
                if (window.confirm(`Delete "${p.title || 'Untitled page'}"?`)) deletePage(p.id)
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <button className="side-btn" onClick={() => addPage()}>
          <Plus size={14} /> New page
        </button>
      </div>
      <div className="side-foot">
        <button className="side-btn" onClick={goHome} title="Start page: all notebooks, new notebook, search">
          <House size={14} /> All notebooks
        </button>
        <button className="side-btn" onClick={() => void openReagentIndex(nb.id)} title="Find reactions by reagent: everything written on the reaction arrows in this notebook">
          <FlaskConical size={14} /> Reagent index
        </button>
        <button className="side-btn" onClick={saveFile} title="Download this notebook as a .benzene file">
          <Save size={14} /> Download notebook
        </button>
        <button className="side-btn" onClick={openFile} title="Open a .benzene notebook file (it is added to your notebooks)">
          <FolderOpen size={14} /> Open notebook file
        </button>
        <button className="side-btn" onClick={exportMd} title="Download this page as Markdown">
          <FileDown size={14} /> Export page (.md)
        </button>
        <button className="side-btn" onClick={() => window.print()} title="Print or save as PDF">
          <Printer size={14} /> Print / PDF
        </button>
        <button className="side-btn" onClick={onOpenHelp}>
          <CircleHelp size={14} /> Help and shortcuts
        </button>
        <div className={`status${ui.storage === 'unavailable' ? ' bad' : ''}`}>
          {ui.storage === 'unavailable'
            ? 'Browser storage is unavailable here, so changes last only until you close this tab. Use Download notebook.'
            : ui.saveState === 'saving'
              ? 'Saving…'
              : ui.saveState === 'error'
                ? 'Could not save to this browser'
                : 'Saved in this browser'}
        </div>
      </div>
    </aside>
  )
}

function Legend({ page }: { page: Page }) {
  const legend = useStore((s) => s.notebook?.legend ?? [])
  const used = useMemo(() => {
    const set = new Set<RoleKey>()
    for (const f of Object.values(page.figures)) {
      for (const m of f.marks) if (m.role) set.add(m.role)
      for (const it of f.items) if (it.kind === 'text' && it.role) set.add(it.role)
    }
    return legend.filter((r) => set.has(r.key))
  }, [page, legend])
  if (!used.length) return null
  return (
    <div className="legend">
      <span className="legend-title">Legend</span>
      {used.map((r) => (
        <span key={r.key}>
          <span className="dot" style={{ background: r.color }} />
          {r.name}
        </span>
      ))}
    </div>
  )
}

function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Help and shortcuts" onClose={onClose} width={660}>
      <div className="help">
        <h4>Writing (Markdown works as you type)</h4>
        <table>
          <tbody>
            <tr><td><code>## </code></td><td>Heading (also <code>#</code>, <code>###</code>)</td></tr>
            <tr><td><code>**bold**</code> · <code>*italic*</code></td><td>⌘B · ⌘I</td></tr>
            <tr><td><code>==highlight==</code></td><td>⇧⌘H</td></tr>
            <tr><td><code>$\ce{'{'}H2SO4{'}'}$</code></td><td>Chemical formula · ⇧⌘F (select text first to convert it)</td></tr>
            <tr><td><code>- </code> · <code>1. </code> · <code>[ ] </code></td><td>Bullet, numbered and check lists</td></tr>
            <tr><td><code>&gt; </code></td><td>Quote; use the Callout menu for Key idea, Write this down, Trap and Question</td></tr>
            <tr><td>⌘M</td><td>Insert a molecule by name, SMILES or MOL file</td></tr>
            <tr><td>⌘E</td><td>Show or hide the Markdown source</td></tr>
          </tbody>
        </table>
        <h4>Tool palette (click a figure first)</h4>
        <table>
          <tbody>
            <tr><td>Move it</td><td>Drag the grip. Drop it beside the page to dock it there (it turns vertical); drop it on the page to float it</td></tr>
            <tr><td>Corner triangle</td><td>The button holds a family of tools. Click once to choose it, click again (or press and hold, or right-click) to open the family</td></tr>
            <tr><td>V · B · R · T · A · X · M</td><td>Select · Bond · Ring · Text · Electron arrow · Eraser · Insert molecule</td></tr>
            <tr><td>1 · 2 · 3</td><td>Single, double or triple bond tool (over a bond: set that bond)</td></tr>
          </tbody>
        </table>
        <h4>Drawing</h4>
        <table>
          <tbody>
            <tr><td>Bond tool</td><td>Click empty space for a bond; click an atom to add one; drag from an atom to aim it (15° steps); click a bond to change it (same type again: single → double → triple; wedges flip)</td></tr>
            <tr><td>Ring tool</td><td>Click empty space to place; click an atom to attach; click a bond to fuse (benzene on benzene gives naphthalene)</td></tr>
            <tr><td>Chain tool</td><td>Drag to draw a zigzag chain; the number shows how many carbons you'll add</td></tr>
            <tr><td>Hover an atom</td><td>O, N, S, F, P, I, H, B, C, l (Cl), r (Br) change the element; + and − change the charge; Delete removes it</td></tr>
            <tr><td>Hover a bond</td><td>1, 2, 3 set the order; W wedge; H hash (again to flip); Delete removes it</td></tr>
            <tr><td>Select tool</td><td>Drag on empty space for a box selection; Shift-click to add; arrow keys nudge; ⌘C ⌘X ⌘V copy, cut, paste; ⌘D duplicate; ⌘A select all</td></tr>
            <tr><td>Paste a structure</td><td>Copy a MOL block (from ChemDraw and others) or a SMILES string, click a figure, press ⌘V</td></tr>
            <tr><td>Alt + drag an atom</td><td>Move just that atom</td></tr>
            <tr><td>Electron arrow</td><td>Drag from a lone pair, bond or atom to where the electrons go. Select it, then F flips the curve and H switches to a fishhook</td></tr>
            <tr><td>Practice (cap button)</td><td>Hides the electron arrows so you can draw them yourself, then Check marks each one right (green) or wrong (red)</td></tr>
            <tr><td>Reaction arrow</td><td>Drag to draw one, then type its reagents (they go above the arrow; conditions go below). Enter saves, Shift+Enter starts the next step. Double-click an arrow to edit them</td></tr>
            <tr><td>Add step → · Line up</td><td>Select a structure and press Add step → for the next arrow. Select several items (or one arrow) and press Line up to straighten the row</td></tr>
            <tr><td>Text boxes</td><td>Double-click empty space (or use T). Drag the blue dot onto an atom, bond or arrow to attach it. <code>$\ce{'{'}…{'}'}$</code> and <code>**bold**</code> work inside</td></tr>
            <tr><td>⌘Z · ⇧⌘Z</td><td>Undo · Redo inside a figure</td></tr>
          </tbody>
        </table>
        <h4>Reagents and importing</h4>
        <table>
          <tbody>
            <tr><td>Reagent index</td><td>Sidebar or start page: every reagent written on a reaction arrow (or in a table with a Reagents column), what it does, and each reaction that uses it. Click a reaction to jump there</td></tr>
            <tr><td>Import notes</td><td>Start page: an HTML page (for example a review sheet) or a Markdown file becomes a notebook. Structure drawings exported by RDKit become editable molecules; other drawings are kept as pictures</td></tr>
          </tbody>
        </table>
        <p className="muted">
          Names outside the built-in list (water, benzene, acetone, tert-butyl bromide…) are looked up on PubChem and OPSIN, which needs an internet connection. SMILES and MOL files always work offline.
        </p>
      </div>
    </Modal>
  )
}

function EditorView() {
  const notebook = useStore((s) => s.notebook)
  const pageId = useStore((s) => s.currentPageId)
  const ui = useStore((s) => s.ui)
  const { setGrid, setPrintGrid, setUI, renamePage, setPageMarkdown, createFigure } = useStore.getState()
  const page = notebook?.pages.find((p) => p.id === pageId)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [dialog, setDialog] = useState<null | 'molecule' | 'help'>(null)
  const [source, setSource] = useState('')
  const [toast, setToast] = useState<string | null>(null)

  const ref = useRef({ editor, page, source, sourceMode: ui.sourceMode })
  ref.current = { editor, page, source, sourceMode: ui.sourceMode }

  const flash = useCallback((msg: string, ms = 2600) => {
    setToast(msg)
    setTimeout(() => setToast(null), ms)
  }, [])

  // a message left by the start page (e.g. what an import did)
  useEffect(() => {
    if (!ui.notice) return
    flash(ui.notice, 6000)
    setUI({ notice: null })
  }, [ui.notice, flash, setUI])

  const toggleSource = useCallback(() => {
    const { editor: ed, page: pg, source: src, sourceMode } = ref.current
    if (!pg) return
    if (!sourceMode) {
      const md = ed && !ed.isDestroyed ? docToMarkdown(ed.getJSON()) : pg.markdown
      setPageMarkdown(pg.id, md)
      setSource(md)
      setUI({ sourceMode: true })
    } else {
      setPageMarkdown(pg.id, src)
      setUI({ sourceMode: false })
    }
  }, [setPageMarkdown, setUI])

  useEffect(() => {
    const onIns = () => setDialog('molecule')
    const onFormula = () => {
      const ed = ref.current.editor
      if (ed) insertFormula(ed)
    }
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const k = e.key.toLowerCase()
      if (k === 'e') {
        e.preventDefault()
        e.stopPropagation()
        toggleSource()
      } else if (k === 's') {
        e.preventDefault()
        flash('Your notes save automatically in this browser. Use "Download notebook" to keep a file.')
      }
    }
    window.addEventListener('benzene:insert-molecule', onIns)
    window.addEventListener('benzene:insert-formula', onFormula)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('benzene:insert-molecule', onIns)
      window.removeEventListener('benzene:insert-formula', onFormula)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [toggleSource, flash])

  if (!notebook || !page) return <div className="loading">Loading…</div>

  const insertFigureNode = (figureId: string, caption = '') => {
    if (editor && !editor.isDestroyed) {
      editor.chain().focus().insertContent({ type: 'figure', attrs: { figureId, caption } }).run()
      setUI({ activeFigure: figureId })
    }
  }

  const onInsertMolecule = (mol: MolItem) => {
    const b = bbox(mol, 0)
    const height = Math.max(168, Math.ceil((b.h + 72) / 24) * 24)
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
    const placed = translateMol(mol, Math.round(MARGIN_X / 2 / 12) * 12 - c.x, Math.round(height / 2 / 12) * 12 - c.y)
    const figureId = createFigure(page.id, { items: [placed], marks: [], height })
    insertFigureNode(figureId, mol.name ?? '')
    setDialog(null)
  }

  return (
    <div className="app">
      <Sidebar onOpenHelp={() => setDialog('help')} />
      <main className="main">
        <header className="topbar">
          {ui.sourceMode ? (
            <div className="source-hint">Markdown source · edit freely, then press ⌘E (or the button) to return to the formatted page</div>
          ) : (
            <WritingToolbar editor={editor} onInsertMolecule={() => setDialog('molecule')} onInsertFigure={() => insertFigureNode(createFigure(page.id))} />
          )}
          <div className="top-right">
            <button className={`tb-btn wide${ui.sourceMode ? ' on' : ''}`} onClick={toggleSource} title="Show the Markdown behind this page (⌘E)">
              <Code2 size={15} /> Markdown
            </button>
            <button
              className={`tb-btn wide${ui.hideMarks ? ' on' : ''}`}
              onClick={() => setUI({ hideMarks: !ui.hideMarks })}
              title="Hide colored marks and electron arrows (to quiz yourself)"
            >
              {ui.hideMarks ? <EyeOff size={15} /> : <Eye size={15} />} Marks
            </button>
            <select className="tb-select" value={notebook.grid} onChange={(e) => setGrid(e.target.value as any)} title="Paper">
              <option value="squares">Grid paper</option>
              <option value="dots">Dot paper</option>
              <option value="lines">Lined paper</option>
              <option value="blank">Blank paper</option>
            </select>
            <label className="print-grid" title="Keep the grid when printing or saving as PDF">
              <input type="checkbox" checked={notebook.printGrid} onChange={(e) => setPrintGrid(e.target.checked)} /> Print grid
            </label>
          </div>
        </header>
        <div className="page-scroll">
          <div className={`page grid-${notebook.grid}${notebook.printGrid ? ' print-grid' : ''}`}>
            <input className="page-title" value={page.title} placeholder="Untitled page" onChange={(e) => renamePage(page.id, e.target.value)} />
            {ui.sourceMode ? (
              <textarea
                className="md-source"
                value={source}
                spellCheck={false}
                onChange={(e) => {
                  setSource(e.target.value)
                  setPageMarkdown(page.id, e.target.value)
                }}
              />
            ) : (
              <NoteEditor key={`${notebook.id}:${page.id}`} page={page} onReady={setEditor} />
            )}
            <Legend page={page} />
          </div>
        </div>
      </main>
      {dialog === 'molecule' && <InsertMoleculeDialog onClose={() => setDialog(null)} onInsert={onInsertMolecule} />}
      {dialog === 'help' && <HelpModal onClose={() => setDialog(null)} />}
      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

export default function App() {
  const view = useStore((s) => s.view)
  const hasNotebook = useStore((s) => !!s.notebook)
  if (view === 'reagents') return <ReagentIndex />
  if (view === 'home' || !hasNotebook) return <Home />
  return <EditorView />
}
