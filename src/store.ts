// App state (zustand). The open notebook is the single source of truth while editing;
// persist.ts autosaves it to the browser's IndexedDB and keeps the library list current.
import { create } from 'zustand'
import type { Figure, GridStyle, Notebook, NotebookMeta, Page } from './types'
import { uid } from './chem/model'

export interface UIState {
  hideMarks: boolean
  sourceMode: boolean
  activeFigure: string | null
  /** A figure to scroll to and activate (set by search results). */
  focusFigure: string | null
  storage: 'ok' | 'unavailable'
  saveState: 'saved' | 'saving' | 'error'
  /** The notebook the reagent index was opened from (null: from the start page). */
  indexFrom: string | null
  /** A message to show once (for example after an import). */
  notice: string | null
}

export type View = 'home' | 'editor' | 'reagents'

interface AppState {
  view: View
  library: NotebookMeta[]
  lastOpened: string | null
  notebook: Notebook | null
  currentPageId: string | null
  ui: UIState
  setView: (v: View) => void
  setLibrary: (l: NotebookMeta[]) => void
  setLastOpened: (id: string | null) => void
  setNotebook: (nb: Notebook, pageId?: string) => void
  selectPage: (id: string) => void
  addPage: (title?: string) => string
  renamePage: (id: string, title: string) => void
  deletePage: (id: string) => void
  setPageMarkdown: (id: string, md: string) => void
  setFigure: (pageId: string, fig: Figure) => void
  createFigure: (pageId: string, init?: Partial<Figure>) => string
  removeFigure: (pageId: string, figId: string) => void
  setGrid: (g: GridStyle) => void
  setPrintGrid: (b: boolean) => void
  setNotebookTitle: (t: string) => void
  setUI: (p: Partial<UIState>) => void
}

function mapPage(nb: Notebook, id: string, fn: (p: Page) => Page): Notebook {
  return { ...nb, pages: nb.pages.map((p) => (p.id === id ? fn(p) : p)) }
}

export const useStore = create<AppState>((set, get) => ({
  view: 'home',
  library: [],
  lastOpened: null,
  notebook: null,
  currentPageId: null,
  ui: { hideMarks: false, sourceMode: false, activeFigure: null, focusFigure: null, storage: 'ok', saveState: 'saved', indexFrom: null, notice: null },

  setView: (v) => set({ view: v, ui: { ...get().ui, activeFigure: null, sourceMode: false } }),
  setLibrary: (l) => set({ library: l }),
  setLastOpened: (id) => set({ lastOpened: id }),
  setNotebook: (nb, pageId) => {
    const cur = pageId ?? get().currentPageId
    const keep = nb.pages.some((p) => p.id === cur)
    const sameNb = get().notebook?.id === nb.id
    set({
      notebook: nb,
      currentPageId: keep && (sameNb || pageId) ? cur : nb.pages[0]?.id ?? null,
      ui: sameNb ? get().ui : { ...get().ui, activeFigure: null, sourceMode: false },
    })
  },
  selectPage: (id) => set({ currentPageId: id, ui: { ...get().ui, sourceMode: false, activeFigure: null } }),
  addPage: (title = 'Untitled page') => {
    const nb = get().notebook
    if (!nb) return ''
    const page: Page = { id: uid('p'), title, markdown: '', figures: {}, updatedAt: Date.now() }
    set({ notebook: { ...nb, pages: [...nb.pages, page] }, currentPageId: page.id })
    return page.id
  },
  renamePage: (id, title) => {
    const nb = get().notebook
    if (nb) set({ notebook: mapPage(nb, id, (p) => ({ ...p, title, updatedAt: Date.now() })) })
  },
  deletePage: (id) => {
    const nb = get().notebook
    if (!nb) return
    const pages = nb.pages.filter((p) => p.id !== id)
    if (!pages.length) pages.push({ id: uid('p'), title: 'Untitled page', markdown: '', figures: {}, updatedAt: Date.now() })
    const cur = get().currentPageId === id ? pages[0].id : get().currentPageId
    set({ notebook: { ...nb, pages }, currentPageId: cur })
  },
  setPageMarkdown: (id, md) => {
    const nb = get().notebook
    if (!nb) return
    const page = nb.pages.find((p) => p.id === id)
    if (!page || page.markdown === md) return
    set({ notebook: mapPage(nb, id, (p) => ({ ...p, markdown: md, updatedAt: Date.now() })) })
  },
  setFigure: (pageId, fig) => {
    const nb = get().notebook
    if (nb) set({ notebook: mapPage(nb, pageId, (p) => ({ ...p, figures: { ...p.figures, [fig.id]: fig }, updatedAt: Date.now() })) })
  },
  createFigure: (pageId, init) => {
    const id = uid('fig')
    const fig: Figure = { id, height: 192, items: [], marks: [], ...init }
    fig.id = id
    get().setFigure(pageId, fig)
    return id
  },
  removeFigure: (pageId, figId) => {
    const nb = get().notebook
    if (!nb) return
    set({
      notebook: mapPage(nb, pageId, (p) => {
        const figures = { ...p.figures }
        delete figures[figId]
        return { ...p, figures, updatedAt: Date.now() }
      }),
    })
  },
  setGrid: (g) => {
    const nb = get().notebook
    if (nb) set({ notebook: { ...nb, grid: g } })
  },
  setPrintGrid: (b) => {
    const nb = get().notebook
    if (nb) set({ notebook: { ...nb, printGrid: b } })
  },
  setNotebookTitle: (t) => {
    const nb = get().notebook
    if (nb) set({ notebook: { ...nb, title: t } })
  },
  setUI: (p) => set({ ui: { ...get().ui, ...p } }),
}))

export function currentPage(): Page | undefined {
  const s = useStore.getState()
  return s.notebook?.pages.find((p) => p.id === s.currentPageId)
}
