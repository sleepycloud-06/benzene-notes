// The app's editor extensions: the schema from schema.ts plus React views for
// inline formulas, callouts (with foldable questions) and figure blocks.
import React, { useEffect, useRef, useState } from 'react'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { Placeholder } from '@tiptap/extensions'
import { renderTex } from '../ui/richText'
import { FigureCanvas } from '../figure/FigureCanvas'
import { useStore } from '../store'
import { AppShortcuts, CalloutBase, ChemFormulaBase, FigureBase, coreExtensions } from './schema'

// ---------- inline formula: $\ce{H2SO4}$ ----------
function ChemFormulaView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const [editing, setEditing] = useState<boolean>(!node.attrs.tex)
  const [val, setVal] = useState<string>(node.attrs.tex || '\\ce{}')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) {
      setVal(node.attrs.tex || '\\ce{}')
      setTimeout(() => {
        const el = ref.current
        if (!el) return
        el.focus()
        const i = el.value.lastIndexOf('}')
        if (!node.attrs.tex && i > 0) el.setSelectionRange(i, i)
      }, 0)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])
  const commit = () => {
    const v = val.trim()
    setEditing(false)
    if (!v || v === '\\ce{}') deleteNode()
    else if (v !== node.attrs.tex) updateAttributes({ tex: v })
  }
  return (
    <NodeViewWrapper as="span" className={`chem-node${selected ? ' sel' : ''}`}>
      {editing ? (
        <input
          ref={ref}
          className="chem-input"
          value={val}
          size={Math.max(8, val.length + 1)}
          onChange={(e) => setVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
              editor.commands.focus()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setEditing(false)
              if (!node.attrs.tex) deleteNode()
              editor.commands.focus()
            }
          }}
          onBlur={commit}
        />
      ) : (
        <span
          className="chem-render"
          title="Click to edit"
          onClick={() => editor.isEditable && setEditing(true)}
          dangerouslySetInnerHTML={{ __html: renderTex(node.attrs.tex) }}
        />
      )}
    </NodeViewWrapper>
  )
}

export const ChemFormula = ChemFormulaBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ChemFormulaView, {
      stopEvent: ({ event }) => (event.target as HTMLElement)?.tagName === 'INPUT',
    })
  },
})

// ---------- callouts ----------
export const CALLOUT_KINDS: { kind: string; label: string }[] = [
  { kind: 'key', label: 'Key idea' },
  { kind: 'note', label: 'Write this down' },
  { kind: 'trap', label: 'Trap' },
  { kind: 'example', label: 'Worked example' },
  { kind: 'question', label: 'Question' },
]

/** A one-line textarea that grows as the text wraps (callout titles and questions). */
function AutoTextarea({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  className?: string
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault()
      }}
    />
  )
}

function CalloutView({ node, updateAttributes }: NodeViewProps) {
  const kind: string = node.attrs.kind
  const label = CALLOUT_KINDS.find((k) => k.kind === kind)?.label ?? kind
  const isQ = kind === 'question'
  const folded = !!node.attrs.folded
  return (
    <NodeViewWrapper className={`callout callout-${kind}${isQ && folded ? ' folded' : ''}`}>
      <div className="callout-head" contentEditable={false}>
        <select className="callout-kind" value={kind} onChange={(e) => updateAttributes({ kind: e.target.value })} title="Callout type">
          {CALLOUT_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
          {!CALLOUT_KINDS.some((k) => k.kind === kind) && <option value={kind}>{label}</option>}
        </select>
        <AutoTextarea
          className="callout-title"
          value={node.attrs.title}
          placeholder={isQ ? 'Type the question…' : 'Title (optional)'}
          onChange={(v) => updateAttributes({ title: v })}
        />
        {isQ && (
          <button type="button" className="callout-toggle" onClick={() => updateAttributes({ folded: !folded })}>
            {folded ? 'Show answer' : 'Hide answer'}
          </button>
        )}
      </div>
      <NodeViewContent className="callout-body" />
    </NodeViewWrapper>
  )
}

export const Callout = CalloutBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CalloutView, {
      stopEvent: ({ event }) => !!(event.target as HTMLElement)?.closest?.('.callout-head'),
    })
  },
})

// ---------- figures ----------
function FigureNodeView({ node, deleteNode }: NodeViewProps) {
  const pageId = useStore((s) => s.currentPageId)
  return (
    <NodeViewWrapper className="figure-node" data-figure-id={node.attrs.figureId}>
      {pageId && <FigureCanvas pageId={pageId} figureId={node.attrs.figureId} onDelete={() => deleteNode()} />}
    </NodeViewWrapper>
  )
}

export const FigureNode = FigureBase.extend({
  addNodeView() {
    return ReactNodeViewRenderer(FigureNodeView, {
      stopEvent: () => true,
      ignoreMutation: () => true,
    })
  },
})

export function buildExtensions() {
  return [
    ...coreExtensions(),
    Placeholder.configure({
      placeholder: 'Start writing… Markdown works as you type: ## heading, **bold**, ==highlight==, $\\ce{H2SO4}$. Press ⌘M to insert a molecule.',
    }),
    ChemFormula,
    Callout,
    FigureNode,
    AppShortcuts,
  ]
}
