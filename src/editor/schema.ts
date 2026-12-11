// Editor schema without any UI: the custom nodes' attributes and HTML parsing rules.
// The app adds React views on top of these (extensions.tsx); tests use them directly.
import { Extension, Node, mergeAttributes, nodeInputRule } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { TableKit } from '@tiptap/extension-table'

export const ChemFormulaBase = Node.create({
  name: 'chemFormula',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      tex: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-tex') ?? '',
        renderHTML: (attrs) => ({ 'data-tex': attrs.tex }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'span[data-chem]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-chem': '' }, HTMLAttributes)]
  },
  addInputRules() {
    return [
      nodeInputRule({
        find: /(?:^|\s)(\$([^$\s][^$]*)\$)$/,
        type: this.type,
        getAttributes: (match) => ({ tex: match[2] }),
      }),
    ]
  },
})

export const CalloutBase = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return {
      kind: {
        default: 'key',
        parseHTML: (el) => el.getAttribute('data-kind') || 'key',
        renderHTML: (a) => ({ 'data-kind': a.kind }),
      },
      title: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-title') || '',
        renderHTML: (a) => ({ 'data-title': a.title }),
      },
      folded: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-folded') === 'true',
        renderHTML: (a) => ({ 'data-folded': String(!!a.folded) }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-callout': '' }, HTMLAttributes), 0]
  },
})

export const FigureBase = Node.create({
  name: 'figure',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,
  addAttributes() {
    return {
      figureId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-figure-id') || '',
        renderHTML: (a) => ({ 'data-figure-id': a.figureId }),
      },
      caption: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-caption') || '',
        renderHTML: (a) => ({ 'data-caption': a.caption }),
      },
    }
  },
  parseHTML() {
    return [{ tag: 'div[data-figure]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-figure': '' }, HTMLAttributes)]
  },
})

export const AppShortcuts = Extension.create({
  name: 'appShortcuts',
  addKeyboardShortcuts() {
    return {
      'Mod-m': () => {
        window.dispatchEvent(new CustomEvent('benzene:insert-molecule'))
        return true
      },
      'Mod-Shift-f': () => {
        window.dispatchEvent(new CustomEvent('benzene:insert-formula'))
        return true
      },
    }
  },
})

/** Shared formatting extensions (no custom nodes). */
export function coreExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true },
    }),
    Highlight,
    Subscript,
    Superscript,
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
  ]
}

/** Schema-only extension list (used by tests). */
export function schemaExtensions() {
  return [...coreExtensions(), ChemFormulaBase, CalloutBase, FigureBase]
}
