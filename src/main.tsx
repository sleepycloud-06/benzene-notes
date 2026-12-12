import React from 'react'
import ReactDOM from 'react-dom/client'
import 'katex/dist/katex.min.css'
import 'katex/contrib/mhchem'
import './styles.css'
import App from './App'
import { initLibrary, startAutosave } from './persist'
import { sampleNotebook } from './sample'
import { getRDKit } from './chem/rdkit'
import { hashIndex, hashNotebook, openNotebookById, openReagentIndex, startRouting } from './nav'

async function boot() {
  await initLibrary(sampleNotebook)
  startAutosave()
  const fromHash = hashNotebook()
  const index = hashIndex()
  if (index !== undefined) await openReagentIndex(index)
  else if (fromHash) await openNotebookById(fromHash)
  startRouting()
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
  getRDKit().catch((err) => console.error('RDKit failed to load', err))
}

boot()
