// A text box on a figure: wraps automatically, resizes by its side handles,
// and can point at an atom, bond, lone pair or arrow via its pointer handle.
import React, { useEffect, useLayoutEffect, useRef } from 'react'
import type { TextItem } from '../types'
import { renderInline } from '../ui/richText'

interface Props {
  item: TextItem
  color: string
  selected: boolean
  editing: boolean
  onBodyPointerDown: (e: React.PointerEvent, item: TextItem) => void
  onStartEdit: (item: TextItem) => void
  onCommitText: (item: TextItem, text: string) => void
  onResizeStart: (e: React.PointerEvent, item: TextItem, side: 'l' | 'r') => void
  onPointerHandleStart: (e: React.PointerEvent, item: TextItem) => void
  onMeasure: (id: string, h: number) => void
}

export function TextBox(p: Props) {
  const { item, color, selected, editing } = p
  const boxRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const report = () => p.onMeasure(item.id, el.offsetHeight)
    report()
    const ro = new ResizeObserver(report)
    ro.observe(el)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])

  useEffect(() => {
    if (!editing || !editRef.current) return
    const el = editRef.current
    el.innerText = item.text
    el.focus()
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = window.getSelection()
    sel?.removeAllRanges()
    sel?.addRange(range)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const commit = () => {
    const text = (editRef.current?.innerText ?? '').replace(/ /g, ' ').replace(/\n+$/, '')
    p.onCommitText(item, text)
  }

  return (
    <div
      ref={boxRef}
      className={`tbox tbox-${item.style}${selected ? ' sel' : ''}${editing ? ' editing' : ''}`}
      style={{ left: item.x, top: item.y, width: item.w, color, textAlign: item.align === 'center' ? 'center' : undefined }}
      data-hit="item"
      data-item={item.id}
      onPointerDown={(e) => {
        if (editing) {
          e.stopPropagation()
          return
        }
        p.onBodyPointerDown(e, item)
      }}
      onDoubleClick={(e) => {
        e.stopPropagation()
        p.onStartEdit(item)
      }}
    >
      {editing ? (
        <div
          ref={editRef}
          className="tbox-edit"
          contentEditable
          suppressContentEditableWarning
          spellCheck
          onBlur={commit}
          onPaste={(e) => {
            e.preventDefault()
            const text = e.clipboardData.getData('text/plain')
            document.execCommand('insertText', false, text)
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Escape') (e.target as HTMLElement).blur()
          }}
        />
      ) : (
        <div className="tbox-view" dangerouslySetInnerHTML={{ __html: renderInline(item.text) || '&nbsp;' }} />
      )}
      {selected && !editing && (
        <>
          <span className="tb-h tb-l" title="Drag to resize" onPointerDown={(e) => p.onResizeStart(e, item, 'l')} />
          <span className="tb-h tb-r" title="Drag to resize" onPointerDown={(e) => p.onResizeStart(e, item, 'r')} />
          <span
            className="tb-ptr"
            title="Drag onto an atom, bond, lone pair or arrow to attach"
            onPointerDown={(e) => p.onPointerHandleStart(e, item)}
          />
        </>
      )}
    </div>
  )
}
