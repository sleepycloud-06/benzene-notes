// Markdown -> HTML that the editor understands.
// Supports GFM (tables, task lists), ==highlight==, $\ce{...}$ formulas,
// callouts (> [!trap] Title, > [!question]- Folded) and figures (![caption](figure:ID)).
import { Marked, type Tokens } from 'marked'

export function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

const marked = new Marked({ gfm: true, breaks: false })

marked.use({
  extensions: [
    {
      name: 'highlight',
      level: 'inline',
      start(src: string) {
        const i = src.indexOf('==')
        return i < 0 ? undefined : i
      },
      tokenizer(src: string) {
        const m = /^==(?=\S)([\s\S]*?\S)==(?!=)/.exec(src)
        if (m) return { type: 'highlight', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) }
        return undefined
      },
      renderer(token: any) {
        return `<mark>${this.parser.parseInline(token.tokens)}</mark>`
      },
    },
    {
      name: 'chem',
      level: 'inline',
      start(src: string) {
        const i = src.indexOf('$')
        return i < 0 ? undefined : i
      },
      tokenizer(src: string) {
        const m = /^\$(?!\s)((?:\\\$|[^$\n])+?)\$(?!\d)/.exec(src)
        if (m && !/\s$/.test(m[1])) return { type: 'chem', raw: m[0], tex: m[1] }
        return undefined
      },
      renderer(token: any) {
        return `<span data-chem="" data-tex="${escapeAttr(token.tex)}"></span>`
      },
    },
    {
      name: 'callout',
      level: 'block',
      start(src: string) {
        const m = /^ {0,3}> ?\[!/m.exec(src)
        return m ? m.index : undefined
      },
      tokenizer(src: string) {
        const m = /^ {0,3}> ?\[!(\w+)\]([+-]?)[ \t]*(.*)(?:\n|$)((?: {0,3}>.*(?:\n|$))*)/.exec(src)
        if (!m) return undefined
        const body = m[4].replace(/^ {0,3}> ?/gm, '')
        return {
          type: 'callout',
          raw: m[0],
          kind: m[1].toLowerCase(),
          folded: m[2] === '-',
          title: m[3].trim(),
          tokens: this.lexer.blockTokens(body, []),
        }
      },
      renderer(token: any) {
        const inner = token.tokens.length ? this.parser.parse(token.tokens) : '<p></p>'
        return `<div data-callout="" data-kind="${escapeAttr(token.kind)}" data-title="${escapeAttr(token.title)}" data-folded="${token.folded}">${inner}</div>`
      },
    },
  ],
  renderer: {
    paragraph(token: Tokens.Paragraph) {
      const toks = token.tokens ?? []
      const meaningful = toks.filter((t) => !(t.type === 'text' && !t.raw.trim()))
      if (meaningful.length === 1 && meaningful[0].type === 'image') {
        const img = meaningful[0] as Tokens.Image
        if (img.href.startsWith('figure:')) {
          return `<div data-figure="" data-figure-id="${escapeAttr(img.href.slice(7))}" data-caption="${escapeAttr(img.text)}"></div>`
        }
      }
      return false
    },
    list(token: Tokens.List) {
      if (!token.items.some((i) => i.task)) return false
      const items = token.items
        .map((item) => {
          const toks = (item.tokens ?? []).filter((t: any) => t.type !== 'checkbox')
          let html = this.parser.parse(toks)
          html = html.replace(/^\s*<input[^>]*>\s*/, '')
          if (!/^\s*<p>/.test(html)) html = `<p>${html}</p>`
          return `<li data-type="taskItem" data-checked="${item.checked ? 'true' : 'false'}">${html}</li>`
        })
        .join('')
      return `<ul data-type="taskList">${items}</ul>`
    },
  },
})

export function markdownToHtml(md: string): string {
  return marked.parse(md ?? '', { async: false }) as string
}
