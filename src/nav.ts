// Moving between the start page and notebooks. The address bar keeps "#nb=<id>" so the
// browser's back button returns to the start page and a reload reopens the notebook.
import { useStore } from './store'
import { flushAutosave, loadNotebook, rememberLastOpened } from './persist'

/** Inside a frame (an embedded preview), leave the host's address alone. */
const embedded = (() => {
  try {
    return window.top !== window.self
  } catch {
    return true
  }
})()

function setHash(h: string) {
  const want = h ? `#${h}` : ''
  if (embedded || (location.hash || '') === want) return
  try {
    location.hash = h
  } catch {
    /* some embedded viewers block this; navigation still works without it */
  }
}

export async function openNotebookById(id: string, pageId?: string, figureId?: string): Promise<boolean> {
  await flushAutosave()
  const nb = await loadNotebook(id)
  if (!nb) return false
  const st = useStore.getState()
  st.setNotebook(nb, pageId && nb.pages.some((p) => p.id === pageId) ? pageId : undefined)
  st.setView('editor')
  if (figureId) st.setUI({ focusFigure: figureId })
  void rememberLastOpened(id)
  setHash(`nb=${encodeURIComponent(id)}`)
  return true
}

export function goHome() {
  void flushAutosave()
  useStore.getState().setView('home')
  setHash('')
}

/** The reagent index, for one notebook (opened from it) or for all of them (from the start page). */
export async function openReagentIndex(fromNotebook: string | null = null) {
  await flushAutosave()
  const st = useStore.getState()
  st.setUI({ indexFrom: fromNotebook })
  st.setView('reagents')
  setHash(fromNotebook ? `index=${encodeURIComponent(fromNotebook)}` : 'index')
}

export function hashNotebook(): string | null {
  const m = /nb=([^&]+)/.exec(location.hash)
  return m ? decodeURIComponent(m[1]) : null
}

/** "#index" (all notebooks) or "#index=<id>" → the reagent index; undefined when the hash is something else. */
export function hashIndex(): string | null | undefined {
  const m = /^#index(?:=([^&]+))?$/.exec(location.hash)
  if (!m) return undefined
  return m[1] ? decodeURIComponent(m[1]) : null
}

/** Follow the address bar (back/forward buttons). */
export function startRouting() {
  const route = () => {
    const st = useStore.getState()
    const idx = hashIndex()
    if (idx !== undefined) {
      if (st.view !== 'reagents' || st.ui.indexFrom !== idx) void openReagentIndex(idx)
      return
    }
    const id = hashNotebook()
    if (!id) {
      if (st.view !== 'home') st.setView('home')
      return
    }
    if (st.view === 'editor' && st.notebook?.id === id) return
    void openNotebookById(id).then((ok) => {
      if (!ok) goHome()
    })
  }
  window.addEventListener('hashchange', route)
}
