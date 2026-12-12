// Writing toolbar. Every button inserts the same thing its Markdown would,
// and its tooltip shows that Markdown, so the toolbar also teaches the syntax.
import React from 'react'
import { useEditorState, type Editor } from '@tiptap/react'
import {
  Bold,
  Highlighter,
  Hexagon,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Quote,
  Redo,
  Shapes,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Table as TableIcon,
  Undo,
} from 'lucide-react'
import { CALLOUT_KINDS } from './extensions'

function B({
  on,
  title,
  onClick,
  children,
  disabled,
}: {
  on?: boolean
  title: string
  onClick: () => void
  children: React.ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`tb-btn${on ? ' on' : ''}`}
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

export function insertFormula(editor: Editor) {
  const { from, to, empty } = editor.state.selection
  const text = empty ? '' : editor.state.doc.textBetween(from, to, ' ')
  editor
    .chain()
    .focus()
    .insertContentAt({ from, to }, { type: 'chemFormula', attrs: { tex: text ? `\\ce{${text}}` : '' } })
    .run()
}

export function WritingToolbar({
  editor,
  onInsertMolecule,
  onInsertFigure,
}: {
  editor: Editor | null
  onInsertMolecule: () => void
  onInsertFigure: () => void
}) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            highlight: e.isActive('highlight'),
            sub: e.isActive('subscript'),
            sup: e.isActive('superscript'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            task: e.isActive('taskList'),
            quote: e.isActive('blockquote'),
            link: e.isActive('link'),
            block: e.isActive('heading', { level: 1 })
              ? 'h1'
              : e.isActive('heading', { level: 2 })
                ? 'h2'
                : e.isActive('heading', { level: 3 })
                  ? 'h3'
                  : 'p',
            canUndo: e.can().undo(),
            canRedo: e.can().redo(),
          }
        : null,
  })
  const disabled = !editor || !s
  const c = () => editor!.chain().focus()

  return (
    <div className="writing-toolbar" aria-label="Formatting">
      <select
        className="tb-select"
        value={s?.block ?? 'p'}
        disabled={disabled}
        title="Text style (# Heading 1, ## Heading 2, ### Heading 3)"
        onChange={(e) => {
          const v = e.target.value
          if (v === 'p') c().setParagraph().run()
          else c().setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 }).run()
        }}
      >
        <option value="p">Text</option>
        <option value="h1">Heading 1</option>
        <option value="h2">Heading 2</option>
        <option value="h3">Heading 3</option>
      </select>
      <B on={s?.bold} disabled={disabled} title="Bold · **text** · ⌘B" onClick={() => c().toggleBold().run()}>
        <Bold size={15} />
      </B>
      <B on={s?.italic} disabled={disabled} title="Italic · *text* · ⌘I" onClick={() => c().toggleItalic().run()}>
        <Italic size={15} />
      </B>
      <B on={s?.highlight} disabled={disabled} title="Highlight · ==text== · ⇧⌘H" onClick={() => c().toggleHighlight().run()}>
        <Highlighter size={15} />
      </B>
      <B on={s?.sub} disabled={disabled} title="Subscript · <sub> · ⌘," onClick={() => c().toggleSubscript().run()}>
        <SubIcon size={15} />
      </B>
      <B on={s?.sup} disabled={disabled} title="Superscript · <sup> · ⌘." onClick={() => c().toggleSuperscript().run()}>
        <SupIcon size={15} />
      </B>
      <B disabled={disabled} title="Chemical formula · $\ce{H2SO4}$ · ⇧⌘F (select text first to convert it)" onClick={() => insertFormula(editor!)}>
        <span className="tb-glyph">\ce</span>
      </B>
      <span className="tb-sep" />
      <B disabled={disabled} title="Insert molecule by name or SMILES · ⌘M" onClick={onInsertMolecule}>
        <Hexagon size={15} />
      </B>
      <B disabled={disabled} title="Insert empty figure (draw reactions and mechanisms)" onClick={onInsertFigure}>
        <Shapes size={15} />
      </B>
      <span className="tb-sep" />
      <B on={s?.bullet} disabled={disabled} title="Bullet list · - item" onClick={() => c().toggleBulletList().run()}>
        <List size={15} />
      </B>
      <B on={s?.ordered} disabled={disabled} title="Numbered list · 1. item" onClick={() => c().toggleOrderedList().run()}>
        <ListOrdered size={15} />
      </B>
      <B on={s?.task} disabled={disabled} title="Checklist · - [ ] item" onClick={() => c().toggleTaskList().run()}>
        <ListChecks size={15} />
      </B>
      <B on={s?.quote} disabled={disabled} title="Quote · > text" onClick={() => c().toggleBlockquote().run()}>
        <Quote size={15} />
      </B>
      <select
        className="tb-select"
        value=""
        disabled={disabled}
        title="Callout · > [!trap] Title"
        onChange={(e) => {
          const kind = e.target.value
          if (!kind) return
          c()
            .insertContent({ type: 'callout', attrs: { kind, title: '', folded: false }, content: [{ type: 'paragraph' }] })
            .run()
        }}
      >
        <option value="">Callout…</option>
        {CALLOUT_KINDS.map((k) => (
          <option key={k.kind} value={k.kind}>
            {k.label}
          </option>
        ))}
      </select>
      <B disabled={disabled} title="Table · | a | b |" onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
        <TableIcon size={15} />
      </B>
      <B
        on={s?.link}
        disabled={disabled}
        title="Link · [text](url) · ⌘K"
        onClick={() => {
          if (s?.link) {
            c().unsetLink().run()
            return
          }
          const url = window.prompt('Link address')
          if (url) c().setLink({ href: url }).run()
        }}
      >
        <LinkIcon size={15} />
      </B>
      <B disabled={disabled} title="Divider · ---" onClick={() => c().setHorizontalRule().run()}>
        <Minus size={15} />
      </B>
      <span className="tb-sep" />
      <B disabled={!s?.canUndo} title="Undo · ⌘Z" onClick={() => c().undo().run()}>
        <Undo size={15} />
      </B>
      <B disabled={!s?.canRedo} title="Redo · ⇧⌘Z" onClick={() => c().redo().run()}>
        <Redo size={15} />
      </B>
    </div>
  )
}
