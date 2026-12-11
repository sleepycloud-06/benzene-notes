// Saving. Every notebook is kept in the browser's IndexedDB under its own key, with a small
// index (title, page count, snippet, thumbnail) for the start page. Notebook files
// (.benzene = a zip of Markdown pages + figure JSON) are for backups and moving between computers.
import { del, get, set } from 'idb-keyval'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { MolItem, Notebook, NotebookMeta, Page } from './types'
import { useStore } from './store'
import { uid } from './chem/model'

const LEGACY_KEY = 'benzene-notebook-v1'
const INDEX_KEY = 'benzene:index'
const LAST_KEY = 'benzene:last'
const nbKey = (id: string) => `benzene:nb:${id}`

// ---------- metadata for the start page ----------
export function plainText(md: string): string {
  return md
    .replace(/!\[[^\]]*\]\(figure:[^)]+\)/g, ' ')
    .replace(/\$\\ce\{([^}]*)\}\$/g, '$1')
    .replace(/\$([^$\n]*)\$/g, '$1')
    .replace(/^>\s*\[![a-z]+\]-?\s*/gim, '')
    .replace(/^\s*(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
    .replace(/\[( |x)\]\s*/gi, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_=`~\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function figureOrder(p: Page): string[] {
  const ids = [...p.markdown.matchAll(/\]\(figure:([^)\s]+)\)/g)].map((m) => m[1])
  for (const id of Object.keys(p.figures)) if (!ids.includes(id)) ids.push(id)
  return ids.filter((id) => p.figures[id])
}

export function notebookMeta(nb: Notebook, updatedAt?: number): NotebookMeta {
  let figureCount = 0
  let thumb: MolItem | null = null
  let fallback: MolItem | null = null
  for (const p of nb.pages) {
    for (const id of figureOrder(p)) {
      const f = p.figures[id]
      if (f.items.length) figureCount++
      for (const it of f.items) {
        if (it.kind !== 'mol') continue
        if (!fallback && it.atoms.length) fallback = it
        if (!thumb && it.atoms.length >= 4) thumb = it
      }
    }
  }
  const t = thumb ?? fallback
  let snippet = ''
  for (const p of nb.pages) {
    const s = plainText(p.markdown)
    if (s) snippet += (snippet ? ' · ' : '') + s
    if (snippet.length > 220) break
  }
  return {
    id: nb.id,
    title: nb.title || 'Untitled notebook',
    updatedAt: updatedAt ?? Math.max(0, ...nb.pages.map((p) => p.updatedAt || 0)),
    pageCount: nb.pages.length,
    figureCount,
    snippet: snippet.slice(0, 220),
    thumb: t ? { kind: 'mol', id: t.id, atoms: t.atoms.map((a) => ({ ...a, lp: undefined })), bonds: t.bonds } : null,
  }
}

function storageFailed() {
  useStore.getState().setUI({ storage: 'unavailable' })
}

async function writeIndex(list: NotebookMeta[]) {
  useStore.getState().setLibrary(list)
  try {
    await set(INDEX_KEY, list)
  } catch {
    storageFailed()
  }
}

function upsertMeta(meta: NotebookMeta) {
  const list = useStore.getState().library.filter((m) => m.id !== meta.id)
  return [meta, ...list].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Load the library index; on first run, migrate the v0.1 notebook or add the sample notebook. */
export async function initLibrary(makeSample: () => Notebook): Promise<NotebookMeta[]> {
  try {
    const index = (await get(INDEX_KEY)) as NotebookMeta[] | undefined
    const last = ((await get(LAST_KEY)) as string | undefined) ?? null
    useStore.getState().setLastOpened(last)
    if (index) {
      useStore.getState().setLibrary(index)
      return index
    }
    const legacy = (await get(LEGACY_KEY)) as Notebook | undefined
    const first = legacy && legacy.version === 1 ? legacy : makeSample()
    await set(nbKey(first.id), first)
    const list = [notebookMeta(first)]
    await writeIndex(list)
    return list
  } catch {
    storageFailed()
    const nb = makeSample()
    memory.set(nb.id, nb)
    const list = [notebookMeta(nb)]
    useStore.getState().setLibrary(list)
    return list
  }
}

/** Used when IndexedDB is unavailable (private windows in some browsers): keep notebooks for this visit. */
const memory = new Map<string, Notebook>()

export async function loadNotebook(id: string): Promise<Notebook | null> {
  if (memory.has(id)) return memory.get(id)!
  try {
    const nb = (await get(nbKey(id))) as Notebook | undefined
    return nb && nb.version === 1 ? nb : null
  } catch {
    storageFailed()
    return null
  }
}

export async function saveNotebookNow(nb: Notebook, touch = true) {
  const meta = notebookMeta(nb, touch ? Date.now() : undefined)
  try {
    await set(nbKey(nb.id), nb)
    await writeIndex(upsertMeta(meta))
  } catch {
    // keep it for this visit at least
    storageFailed()
    memory.set(nb.id, nb)
    useStore.getState().setLibrary(upsertMeta(meta))
  }
}

export async function addNotebook(nb: Notebook): Promise<Notebook> {
  const next = useStore.getState().library.some((m) => m.id === nb.id) ? { ...nb, id: uid('nb') } : nb
  await saveNotebookNow(next)
  return next
}

export async function deleteNotebook(id: string) {
  memory.delete(id)
  try {
    await del(nbKey(id))
  } catch {
    /* ignore */
  }
  await writeIndex(useStore.getState().library.filter((m) => m.id !== id))
}

export async function renameNotebook(id: string, title: string) {
  const open = useStore.getState().notebook
  if (open?.id === id) {
    useStore.getState().setNotebookTitle(title)
    await flushAutosave()
    return
  }
  const nb = await loadNotebook(id)
  if (nb) await saveNotebookNow({ ...nb, title }, false)
}

export async function duplicateNotebook(id: string): Promise<Notebook | null> {
  await flushAutosave()
  const nb = await loadNotebook(id)
  if (!nb) return null
  return addNotebook({ ...JSON.parse(JSON.stringify(nb)), id: uid('nb'), title: `${nb.title} (copy)` })
}

export async function loadAllNotebooks(): Promise<Notebook[]> {
  await flushAutosave()
  const out: Notebook[] = []
  for (const m of useStore.getState().library) {
    const nb = await loadNotebook(m.id)
    if (nb) out.push(nb)
  }
  return out
}

export async function rememberLastOpened(id: string) {
  useStore.getState().setLastOpened(id)
  try {
    await set(LAST_KEY, id)
  } catch {
    /* ignore */
  }
}

// ---------- autosave ----------
let timer: ReturnType<typeof setTimeout> | null = null
let pendingSave: (() => Promise<void>) | null = null

export function flushAutosave(): Promise<void> {
  if (timer) clearTimeout(timer)
  timer = null
  const run = pendingSave
  pendingSave = null
  return run ? run() : Promise.resolve()
}

export function startAutosave() {
  useStore.subscribe((s, prev) => {
    if (s.notebook === prev.notebook || !s.notebook) return
    // switching notebooks is not an edit
    if (prev.notebook && s.notebook.id !== prev.notebook.id) return
    if (!prev.notebook) return
    if (timer) clearTimeout(timer)
    useStore.getState().setUI({ saveState: 'saving' })
    pendingSave = async () => {
      const nb = useStore.getState().notebook
      if (!nb) return
      try {
        await saveNotebookNow(nb)
        useStore.getState().setUI({ saveState: 'saved' })
      } catch {
        useStore.getState().setUI({ saveState: 'error', storage: 'unavailable' })
      }
    }
    timer = setTimeout(() => void flushAutosave(), 600)
  })
}

// ---------- notebook files ----------
function slug(s: string): string {
  return (
    s
      .trim()
      .replace(/[\\/:*?"<>|#]+/g, '')
      .replace(/\s+/g, ' ')
      .slice(0, 60) || 'page'
  )
}

/** Notebook file: notebook.json + pages/<title>.md + pages/<title>.figures.json */
export function notebookToZip(nb: Notebook): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  const used = new Set<string>()
  const pages = nb.pages.map((p) => {
    let base = slug(p.title)
    let k = 2
    while (used.has(base.toLowerCase())) base = `${slug(p.title)} ${k++}`
    used.add(base.toLowerCase())
    files[`pages/${base}.md`] = strToU8(p.markdown)
    files[`pages/${base}.figures.json`] = strToU8(JSON.stringify(p.figures, null, 1))
    return { id: p.id, title: p.title, updatedAt: p.updatedAt, markdown: `pages/${base}.md`, figures: `pages/${base}.figures.json` }
  })
  const meta = {
    format: 'benzene-notebook',
    version: 1,
    id: nb.id,
    title: nb.title,
    legend: nb.legend,
    grid: nb.grid,
    printGrid: nb.printGrid,
    pages,
  }
  files['notebook.json'] = strToU8(JSON.stringify(meta, null, 2))
  files['README.txt'] = strToU8(
    'Benzene notebook file. Each page is a Markdown file (pages/*.md); figures (molecules, arrows, text boxes and marks) are in the matching .figures.json file.\n',
  )
  return zipSync(files, { level: 6 })
}

export function zipToNotebook(buf: Uint8Array): Notebook {
  const files = unzipSync(buf)
  const metaRaw = files['notebook.json']
  if (!metaRaw) throw new Error('This file is not a Benzene notebook (notebook.json is missing).')
  const meta = JSON.parse(strFromU8(metaRaw))
  const pages: Page[] = (meta.pages ?? []).map((pm: any) => ({
    id: pm.id,
    title: pm.title,
    updatedAt: pm.updatedAt ?? Date.now(),
    markdown: files[pm.markdown] ? strFromU8(files[pm.markdown]) : '',
    figures: files[pm.figures] ? JSON.parse(strFromU8(files[pm.figures])) : {},
  }))
  return {
    version: 1,
    id: meta.id ?? uid('nb'),
    title: meta.title ?? 'Notebook',
    legend: meta.legend,
    grid: meta.grid ?? 'squares',
    printGrid: !!meta.printGrid,
    pages,
  }
}

export function download(name: string, data: Uint8Array | string, type: string) {
  const blob = new Blob([typeof data === 'string' ? data : (data as BlobPart)], { type })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.click()
  })
}
