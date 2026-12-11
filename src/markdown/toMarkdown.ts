// Editor document (ProseMirror JSON) -> Markdown. This is what gets saved.
import type { JSONContent } from '@tiptap/core'

type Mark = { type: string; attrs?: Record<string, any> }

function escapeText(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/([*_`$])/g, '\\$1')
    .replace(/\[(?=[^\]]*\]\()/g, '\\[')
    .replace(/==/g, '\\=\\=')
    .replace(/</g, '&lt;')
}

function escapeLineStart(line: string): string {
  return /^(#{1,6}\s|>|[-+*]\s|\d+[.)]\s|---\s*$|```)/.test(line) ? '\\' + line : line
}

const ORDER = ['link', 'bold', 'italic', 'strike', 'highlight', 'underline', 'subscript', 'superscript', 'code']

function wrap(text: string, mark: Mark): string {
  switch (mark.type) {
    case 'bold':
      return `**${text}**`
    case 'italic':
      return `*${text}*`
    case 'strike':
      return `~~${text}~~`
    case 'highlight':
      return `==${text}==`
    case 'underline':
      return `<u>${text}</u>`
    case 'subscript':
      return `<sub>${text}</sub>`
    case 'superscript':
      return `<sup>${text}</sup>`
    case 'link':
      return `[${text}](${(mark.attrs?.href ?? '').replace(/\)/g, '%29')})`
    default:
      return text
  }
}

function textNode(n: JSONContent): string {
  const marks = ((n.marks ?? []) as Mark[]).slice().sort((a, b) => ORDER.indexOf(b.type) - ORDER.indexOf(a.type))
  const raw = n.text ?? ''
  if (marks.some((m) => m.type === 'code')) {
    const fence = raw.includes('`') ? '``' : '`'
    let out = `${fence}${raw}${fence}`
    for (const m of marks) if (m.type !== 'code') out = wrap(out, m)
    return out
  }
  const lead = raw.match(/^\s*/)?.[0] ?? ''
  const trail = raw.slice(lead.length).match(/\s*$/)?.[0] ?? ''
  const core = raw.slice(lead.length, raw.length - trail.length)
  if (!core) return raw
  let out = escapeText(core)
  for (const m of marks) out = wrap(out, m)
  return lead + out + trail
}

function inline(nodes: JSONContent[] = []): string {
  let s = ''
  for (const n of nodes) {
    if (n.type === 'text') s += textNode(n)
    else if (n.type === 'hardBreak') s += '\\\n'
    else if (n.type === 'chemFormula') s += `$${n.attrs?.tex ?? ''}$`
    else if (n.type === 'image') s += `![${n.attrs?.alt ?? ''}](${n.attrs?.src ?? ''})`
    else if (n.content) s += inline(n.content)
  }
  return s
}

function indentLines(s: string, prefix: string): string {
  return s
    .split('\n')
    .map((l) => (l ? prefix + l : prefix.trimEnd()))
    .join('\n')
}

function listItem(li: JSONContent, marker: string): string {
  const kids = li.content ?? []
  const pad = ' '.repeat(marker.length)
  const parts: string[] = []
  kids.forEach((k, i) => {
    const md = block(k)
    if (i === 0 && k.type === 'paragraph') parts.push(marker + md)
    else parts.push(indentLines(md, pad))
  })
  if (!parts.length) return marker.trimEnd()
  if (kids[0]?.type !== 'paragraph') parts[0] = marker + parts[0].trimStart()
  return parts.join('\n')
}

function table(n: JSONContent): string {
  const rows = (n.content ?? []).map((r) =>
    (r.content ?? []).map((c) =>
      (c.content ?? [])
        .map((p) => inline(p.content))
        .join(' ')
        .replace(/\|/g, '\\|')
        .replace(/\n/g, ' '),
    ),
  )
  if (!rows.length) return ''
  const cols = Math.max(...rows.map((r) => r.length))
  const norm = rows.map((r) => [...r, ...Array(cols - r.length).fill('')])
  const line = (cells: string[]) => `| ${cells.join(' | ')} |`
  return [line(norm[0]), line(Array(cols).fill('---')), ...norm.slice(1).map(line)].join('\n')
}

function block(n: JSONContent): string {
  switch (n.type) {
    case 'paragraph': {
      const s = inline(n.content)
      return s
        .split('\n')
        .map((l, i) => (i === 0 ? escapeLineStart(l) : l))
        .join('\n')
    }
    case 'heading':
      return '#'.repeat(n.attrs?.level ?? 1) + ' ' + inline(n.content)
    case 'blockquote':
      return indentLines(blocks(n.content), '> ')
    case 'bulletList':
      return (n.content ?? []).map((li) => listItem(li, '- ')).join('\n')
    case 'orderedList': {
      const start = n.attrs?.start ?? 1
      return (n.content ?? []).map((li, i) => listItem(li, `${start + i}. `)).join('\n')
    }
    case 'taskList':
      return (n.content ?? []).map((li) => listItem(li, li.attrs?.checked ? '- [x] ' : '- [ ] ')).join('\n')
    case 'codeBlock': {
      const text = (n.content ?? []).map((t) => t.text ?? '').join('').replace(/\n+$/, '')
      return '```' + (n.attrs?.language ?? '') + '\n' + text + '\n```'
    }
    case 'horizontalRule':
      return '---'
    case 'table':
      return table(n)
    case 'callout': {
      const kind = n.attrs?.kind ?? 'note'
      const head = `> [!${kind}]${n.attrs?.folded ? '-' : ''}${n.attrs?.title ? ' ' + n.attrs.title : ''}`
      const body = blocks(n.content)
      return body ? head + '\n' + indentLines(body, '> ') : head
    }
    case 'figure':
      return `![${(n.attrs?.caption || 'Figure').replace(/[[\]]/g, '')}](figure:${n.attrs?.figureId ?? ''})`
    default:
      return n.content ? blocks(n.content) : ''
  }
}

function blocks(nodes: JSONContent[] = []): string {
  return nodes
    .map(block)
    .filter((s) => s.trim() !== '')
    .join('\n\n')
}

export function docToMarkdown(doc: JSONContent): string {
  const out = blocks(doc.content ?? [])
  return out ? out + '\n' : ''
}
