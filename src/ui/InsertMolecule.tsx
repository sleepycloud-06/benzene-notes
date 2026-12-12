// "Insert molecule" dialog: type a name or SMILES (or paste/open a MOL file), see a preview, press Enter.
import React, { useEffect, useRef, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Modal } from './Modal'
import { resolveStructure } from '../chem/lookup'
import { molFromMolfile, smilesToMol } from '../chem/rdkit'
import { MoleculePreview } from '../chem/MoleculeView'
import { formula } from '../chem/model'
import { pickFile } from '../persist'
import type { MolItem } from '../types'

export function InsertMoleculeDialog({
  onClose,
  onInsert,
  title = 'Insert molecule',
}: {
  onClose: () => void
  onInsert: (mol: MolItem) => void
  title?: string
}) {
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'idle' | 'looking' | 'found' | 'notfound' | 'badfile'>('idle')
  const [mol, setMol] = useState<MolItem | null>(null)
  const [source, setSource] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const seq = useRef(0)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const query = q.trim()
    if (source.startsWith('MOL') && !query) return
    if (!query) {
      setStatus('idle')
      setMol(null)
      return
    }
    const my = ++seq.current
    setStatus('looking')
    const t = setTimeout(async () => {
      const r = await resolveStructure(query)
      if (my !== seq.current) return
      if (!r) {
        setStatus('notfound')
        setMol(null)
        return
      }
      const m = await smilesToMol(r.smiles, 0, 0, query)
      if (my !== seq.current) return
      if (!m) {
        setStatus('notfound')
        setMol(null)
        return
      }
      setMol(m)
      setSource(r.source)
      setStatus('found')
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  const takeMolfile = (text: string, name?: string) => {
    seq.current++
    const m = molFromMolfile(text, name)
    if (!m) {
      setStatus('badfile')
      setMol(null)
      return
    }
    setQ('')
    setMol(m)
    setSource(name ? `MOL file ${name}` : 'MOL file (pasted)')
    setStatus('found')
  }

  const openFile = async () => {
    const f = await pickFile('.mol,.sdf,.mdl,.sd,.txt')
    if (!f) return
    const text = await f.text()
    takeMolfile(text, f.name.replace(/\.(mol|sdf|mdl|sd|txt)$/i, ''))
  }

  const submit = () => {
    if (mol) onInsert(mol)
  }

  return (
    <Modal title={title} onClose={onClose}>
      <input
        ref={inputRef}
        className="text-input"
        placeholder="aspirin, tert-butyl bromide, CC(C)(C)Br … or paste a MOL block"
        value={q}
        onChange={(e) => {
          setSource('')
          setQ(e.target.value)
        }}
        onPaste={(e) => {
          const text = e.clipboardData.getData('text/plain')
          if (/V2000/.test(text)) {
            e.preventDefault()
            takeMolfile(text)
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit()
        }}
      />
      <div className="mol-preview">
        {status === 'idle' && <span className="muted">Type a name or a SMILES string, paste a MOL block, or open a .mol/.sdf file. Drawings from files keep their layout.</span>}
        {status === 'looking' && <span className="muted">Looking it up…</span>}
        {status === 'notfound' && (
          <span className="muted">Couldn't find that. Check the spelling, or try a SMILES string. Names other than the built-in list need an internet connection.</span>
        )}
        {status === 'badfile' && <span className="muted">That doesn't look like a MOL (V2000) file.</span>}
        {status === 'found' && mol && <MoleculePreview mol={mol} />}
      </div>
      {status === 'found' && mol && (
        <div className="mol-meta">
          <span>{formula(mol).text}</span>
          <span className="muted">from {source}</span>
        </div>
      )}
      <div className="modal-actions">
        <button className="btn ghost" onClick={openFile} title="Open a MOL or SDF file (from ChemDraw, PubChem, …)">
          <FolderOpen size={14} /> Open .mol / .sdf…
        </button>
        <span className="spacer" />
        <button className="btn" onClick={onClose}>
          Cancel
        </button>
        <button className="btn primary" disabled={!mol} onClick={submit}>
          Insert
        </button>
      </div>
    </Modal>
  )
}
