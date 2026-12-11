// The writing layer: a TipTap editor whose content is saved as Markdown.
import React, { useEffect, useRef } from 'react'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import type { Page } from '../types'
import { useStore } from '../store'
import { buildExtensions } from './extensions'
import { markdownToHtml } from '../markdown/fromMarkdown'
import { docToMarkdown } from '../markdown/toMarkdown'

export function NoteEditor({ page, onReady }: { page: Page; onReady: (e: Editor | null) => void }) {
  const setPageMarkdown = useStore((s) => s.setPageMarkdown)
  const setUI = useStore((s) => s.setUI)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pageId = page.id

  const editor = useEditor(
    {
      extensions: buildExtensions(),
      content: markdownToHtml(page.markdown),
      editorProps: { attributes: { class: 'note-body', spellcheck: 'true' } },
      onUpdate: ({ editor: e }) => {
        if (timer.current) clearTimeout(timer.current)
        timer.current = setTimeout(() => {
          timer.current = null
          setPageMarkdown(pageId, docToMarkdown(e.getJSON()))
        }, 300)
      },
      onFocus: () => setUI({ activeFigure: null }),
    },
    [pageId],
  )

  useEffect(() => {
    onReady(editor)
    return () => {
      if (timer.current && editor && !editor.isDestroyed) {
        clearTimeout(timer.current)
        timer.current = null
        setPageMarkdown(pageId, docToMarkdown(editor.getJSON()))
      }
      onReady(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  return <EditorContent editor={editor} className="editor-wrap" />
}
