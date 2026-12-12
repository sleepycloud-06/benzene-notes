// Importing notes written as HTML (for example a generated review page) into a Benzene notebook.
// Headings, paragraphs, lists, tables, callouts and formulas become Markdown pages; structure
// drawings become editable figures where they can be read (svgChem.ts), and pictures otherwise.
// Review pages built from cards (sections > .rcard, practice questions, notes to copy) get
// pages per section, Worked example / Trap / Write this down callouts, and foldable answers.
import type { FigItem, Figure, ImageItem, Mark, Notebook, Page, TextItem } from '../types'
import { uid } from '../chem/model'
import { moveItemBy } from '../figure/edit'
import { DEFAULT_LEGEND } from '../sample'
import { readChemSvg, svgText, textWidth, toSub, toSup, viewBox, type SvgPanel } from './svgChem'

export interface ImportReport {
  pages: number
  figures: number
  /** Structure drawings turned into editable molecules. */
  converted: number
  /** Drawings kept as pictures (plots, spectra, Newman projections…). */
  pictures: number
  molecules: number
  arrows: number
  earrows: number
}

export interface ImportOptions {
  DOMParser?: { new (): DOMParser }
  XMLSerializer?: { new (): XMLSerializer }
  /** Used when the document has no <title>. */
  fallbackTitle?: string
}

const FIG_WIDTH = 820
const PANEL_MAX_W = 790
const LEFT = 16

// ---------- Markdown helpers ----------
function esc(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/([*_`$])/g, '\\$1')
    .replace(/\[(?=[^\]]*\]\()/g, '\\[')
    .replace(/==/g, '\\=\\=')
    .replace(/</g, '&lt;')
}

function escLineStart(line: string): string {
  return /^(#{1,6}\s|>|[-+*]\s|\d+[.)]\s|---\s*$|```)/.test(line) ? '\\' + line : line
}

function wrapMark(mark: string, inner: string): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner)!
  if (!m[2]) return inner
  return `${m[1]}${mark}${m[2]}${mark}${m[3]}`
}

const indent = (s: string, pad: string) =>
  s
    .split('\n')
    .map((l) => (l ? pad + l : pad.trimEnd()))
    .join('\n')

function callout(kind: string, title: string, body: string[], folded = false): string {
  const head = `> [!${kind}]${folded ? '-' : ''}${title ? ' ' + title.replace(/\s+/g, ' ').trim() : ''}`
  const inner = body.filter((b) => b.trim()).join('\n\n')
  return inner ? head + '\n' + indent(inner, '> ') : head
}

/** Plain text with sub/superscripts as Unicode (for callout titles, captions and figure text). */
export function plainInline(el: Node): string {
  let out = ''
  el.childNodes.forEach((n) => {
    if (n.nodeType === 3) out += n.textContent ?? ''
    else if (n.nodeType === 1) {
      const e = n as Element
      const tag = e.localName
      if (tag === 'sub') out += toSub(e.textContent ?? '')
      else if (tag === 'sup') out += toSup(e.textContent ?? '')
      else if (tag === 'br') out += ' '
      else if (tag === 'button' || tag === 'script' || tag === 'style') return
      else out += plainInline(e)
    }
  })
  return out.replace(/\s+/g, ' ')
}

// ---------- formulas: H<sub>2</sub>O → $\ce{H2O}$ ----------
type Tok = { k: 'text'; s: string } | { k: 'md'; s: string } | { k: 'sub' | 'sup'; s: string }

const scriptOk = (t: Tok) => (t.k === 'sub' && /^\d+$/.test(t.s.trim())) || (t.k === 'sup' && /^(\d*[+−-]|[+−-]\d*)$/.test(t.s.trim()))
const FORMULA_TAIL = /(?:^|[^A-Za-z0-9])((?:[A-Z][a-z]?|\((?=[A-Z]))(?:[A-Z][a-z]?|\d|\(|\)|[·=≡–-](?=[A-Z(]))*)$/
const FORMULA_HEAD = /^(?:[A-Z][a-z]?|\d|\((?=[A-Z])|\)|[·=≡–-](?=[A-Z(]))+/

function ceText(parts: { s: string; k: 'text' | 'sub' | 'sup' }[]): string {
  let out = ''
  for (const p of parts) {
    if (p.k === 'text') out += p.s.replace(/·/g, '*').replace(/[–-]/g, '-').replace(/≡/g, '#')
    else if (p.k === 'sub') out += p.s.trim()
    else out += `^{${p.s.trim().replace(/−/g, '-')}}`
  }
  return out
}

function balanced(s: string): boolean {
  let d = 0
  for (const c of s) {
    if (c === '(') d++
    else if (c === ')' && --d < 0) return false
  }
  return d === 0
}

function renderToks(toks: Tok[]): string {
  let out = ''
  let i = 0
  let text = '' // pending plain text (not yet escaped)
  const flush = () => {
    out += esc(text)
    text = ''
  }
  while (i < toks.length) {
    const t = toks[i]
    if (t.k === 'text') {
      text += t.s
      i++
      continue
    }
    if ((t.k === 'sub' || t.k === 'sup') && scriptOk(t)) {
      const m = FORMULA_TAIL.exec(text)
      if (m) {
        const parts: { s: string; k: 'text' | 'sub' | 'sup' }[] = [{ s: m[1], k: 'text' }, { s: t.s, k: t.k }]
        let j = i + 1
        let rest = '' // what is left of a text token the formula ended in
        while (j < toks.length) {
          const n = toks[j]
          if ((n.k === 'sub' || n.k === 'sup') && scriptOk(n)) {
            parts.push({ s: n.s, k: n.k })
            j++
            continue
          }
          if (n.k === 'text') {
            const h = FORMULA_HEAD.exec(n.s)
            if (h && h[0].length === n.s.length && j + 1 < toks.length && scriptOk(toks[j + 1])) {
              parts.push({ s: h[0], k: 'text' })
              j++
              continue
            }
            // trailing formula text such as the "O" of H2O, then stop
            if (h && !/[·=≡–-]$/.test(h[0])) {
              parts.push({ s: h[0], k: 'text' })
              rest = n.s.slice(h[0].length)
              j++
            }
          }
          break
        }
        // parentheses that belong to the sentence, not the formula: "(BH4−, …" or "(R2N−)"
        const txt = () => parts.filter((p) => p.k === 'text').map((p) => p.s).join('')
        let lead = ''
        let trail = ''
        if (!balanced(txt()) && parts[0].s.startsWith('(')) {
          parts[0].s = parts[0].s.slice(1)
          lead = '('
        }
        const lastText = () => [...parts].reverse().find((p) => p.k === 'text')!
        while (!balanced(txt()) && lastText().s.endsWith(')') && parts[parts.length - 1].k === 'text') {
          lastText().s = lastText().s.slice(0, -1)
          trail = ')' + trail
        }
        const whole = txt()
        if (whole.startsWith('(') && parts[parts.length - 1].k === 'text' && whole.endsWith(')') && balanced(whole.slice(1, -1)) && parts[0].s.length > 1) {
          parts[0].s = parts[0].s.slice(1)
          parts[parts.length - 1].s = parts[parts.length - 1].s.slice(0, -1)
          lead += '('
          trail = ')' + trail
        }
        if (balanced(txt()) && parts[0].s && /[A-Z]/.test(txt())) {
          text = text.slice(0, text.length - m[1].length) + lead
          flush()
          out += `$\\ce{${ceText(parts.filter((p) => p.s))}}$`
          text = trail + rest
          i = j
          continue
        }
      }
    }
    flush()
    if (t.k === 'sub') out += `<sub>${esc(t.s)}</sub>`
    else if (t.k === 'sup') out += `<sup>${esc(t.s)}</sup>`
    else out += t.s
    i++
  }
  flush()
  return out
}

// ---------- the converter ----------
const SKIP = new Set(['script', 'style', 'button', 'nav', 'template', 'noscript', 'head', 'meta', 'link', 'title', 'input', 'select', 'textarea'])
const INLINE = new Set(['a', 'b', 'strong', 'i', 'em', 'u', 's', 'del', 'mark', 'small', 'sub', 'sup', 'code', 'kbd', 'span', 'abbr', 'cite', 'q', 'var', 'time', 'br', 'label', 'font', 'tt', 'bdi'])

interface PageDraft {
  title: string
  blocks: string[]
  figures: Record<string, Figure>
}

class Converter {
  report: ImportReport = { pages: 0, figures: 0, converted: 0, pictures: 0, molecules: 0, arrows: 0, earrows: 0 }
  page: PageDraft = { title: '', blocks: [], figures: {} }
  constructor(
    private vars: Record<string, string>,
    private serializer: XMLSerializer | null,
  ) {}

  // ----- inline -----
  tokens(nodes: NodeListOf<ChildNode> | ChildNode[]): Tok[] {
    const out: Tok[] = []
    for (const n of Array.from(nodes)) {
      if (n.nodeType === 3) {
        out.push({ k: 'text', s: (n.textContent ?? '').replace(/\s+/g, ' ') })
        continue
      }
      if (n.nodeType !== 1) continue
      const e = n as Element
      const tag = e.localName
      if (SKIP.has(tag) || e.hasAttribute('hidden') || tag === 'svg') continue
      if (tag === 'br') out.push({ k: 'md', s: '\\\n' })
      else if (tag === 'sub' || tag === 'sup') out.push({ k: tag, s: e.textContent ?? '' })
      else if (tag === 'strong' || tag === 'b') out.push({ k: 'md', s: wrapMark('**', this.inline(e)) })
      else if (tag === 'em' || tag === 'i' || tag === 'cite') out.push({ k: 'md', s: wrapMark('*', this.inline(e)) })
      else if (tag === 'mark') out.push({ k: 'md', s: wrapMark('==', this.inline(e)) })
      else if (tag === 's' || tag === 'del') out.push({ k: 'md', s: wrapMark('~~', this.inline(e)) })
      else if (tag === 'u') out.push({ k: 'md', s: `<u>${this.inline(e)}</u>` })
      else if (tag === 'code' || tag === 'kbd') {
        const t = e.textContent ?? ''
        out.push({ k: 'md', s: t.includes('`') ? '``' + t + '``' : '`' + t + '`' })
      } else if (tag === 'a') {
        const href = e.getAttribute('href') ?? ''
        const inner = this.inline(e)
        out.push({ k: 'md', s: /^https?:\/\//.test(href) && inner.trim() ? `[${inner}](${href.replace(/\)/g, '%29')})` : inner })
      } else if (tag === 'img') out.push({ k: 'text', s: e.getAttribute('alt') ?? '' })
      else if (e.classList.contains('seen')) {
        // exam-code chips: "PS1-24 2 · PS1-25 1"
        out.push({ k: 'md', s: Array.from(e.children).map((c) => esc(plainInline(c).trim())).filter(Boolean).join(' · ') })
      } else out.push(...this.tokens(e.childNodes))
    }
    return out
  }

  inline(el: Element): string {
    return renderToks(this.tokens(el.childNodes))
  }

  para(md: string): string {
    const s = md
      .replace(/[ \t]+/g, ' ')
      .replace(/ ?\\\n ?/g, '\\\n')
      .trim()
    return s ? escLineStart(s) : ''
  }

  // ----- blocks -----
  /** Children of a container: runs of inline content become paragraphs. */
  children(el: Element, skip: (e: Element) => boolean = () => false): string[] {
    const out: string[] = []
    let run: ChildNode[] = []
    const flushRun = () => {
      if (!run.length) return
      const p = this.para(renderToks(this.tokens(run)))
      if (p) out.push(p)
      run = []
    }
    for (const n of Array.from(el.childNodes)) {
      if (n.nodeType === 3) {
        run.push(n)
        continue
      }
      if (n.nodeType !== 1) continue
      const e = n as Element
      if (skip(e)) continue
      if (INLINE.has(e.localName) && !e.querySelector('p, div, ul, ol, table, figure, svg, h1, h2, h3, h4')) {
        run.push(n)
        continue
      }
      flushRun()
      out.push(...this.block(e))
    }
    flushRun()
    return out
  }

  block(e: Element): string[] {
    const tag = e.localName
    const cls = e.classList
    if (SKIP.has(tag) || e.hasAttribute('hidden') || e.getAttribute('aria-hidden') === 'true') return []
    if (cls.contains('wave') || cls.contains('sw') || cls.contains('qfoot') || cls.contains('idxbtn') || cls.contains('sidebar') || cls.contains('rhead') || cls.contains('fmt') || cls.contains('keyrow')) return []

    // ---- review-page structures ----
    if (tag === 'article' && cls.contains('rcard')) return this.card(e)
    if (cls.contains('callout')) {
      const k = e.querySelector(':scope > .callout-k')
      return [callout(cls.contains('notes') || e.closest('.copy') ? 'note' : 'key', k ? plainInline(k).trim() : '', this.children(e, (c) => c === k))]
    }
    if (cls.contains('copybox')) return [callout('note', '', this.children(e))]
    if (tag === 'p' && cls.contains('eq')) {
      const p = this.para(this.inline(e))
      return cls.contains('copy') ? [callout('note', '', [p])] : [p]
    }
    if ((tag === 'ul' || tag === 'ol') && cls.contains('traps')) return [callout('trap', '', [this.list(e)])]
    if (cls.contains('ex') && e.querySelector(':scope > .ex-head')) return [this.example(e)]
    if (cls.contains('practice')) return Array.from(e.querySelectorAll(':scope > .q')).flatMap((q) => this.question(q))
    if (cls.contains('seenrow')) {
      const s = this.para(this.inline(e))
      return s ? [`*${s.replace(/\*/g, '')}*`] : []
    }
    if (cls.contains('kicker') || cls.contains('src') || cls.contains('sub')) {
      const s = this.para(this.inline(e))
      return s ? [wrapMark('*', s.replace(/(?<!\\)\*/g, ''))] : []
    }

    switch (tag) {
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6': {
        const lv = Math.min(3, Math.max(1, +tag[1] - 1 || 1))
        const s = this.inline(e).replace(/\s+/g, ' ').trim()
        return s ? ['#'.repeat(lv) + ' ' + s] : []
      }
      case 'p': {
        if (e.querySelector('svg, figure, table, ul, ol')) return this.children(e)
        const s = this.para(this.inline(e))
        return s ? [s] : []
      }
      case 'ul':
      case 'ol':
        return [this.list(e)]
      case 'table':
        return [this.table(e)]
      case 'figure':
        return this.figure(e)
      case 'svg':
        return this.figureFrom([{ svg: e }], 'rows', '')
      case 'img':
        return this.figureFromImage(e)
      case 'blockquote':
        return [indent(this.children(e).join('\n\n'), '> ')]
      case 'pre':
        return ['```\n' + (e.textContent ?? '').replace(/\n+$/, '') + '\n```']
      case 'hr':
        return ['---']
      case 'details': {
        const sum = e.querySelector(':scope > summary')
        return [callout('question', sum ? plainInline(sum).trim() : 'Answer', this.children(e, (c) => c === sum), true)]
      }
      case 'aside':
        if (e.querySelector('nav') || e.querySelectorAll('a').length > 8) return []
        return [callout('key', '', this.children(e))]
      default:
        return this.children(e)
    }
  }

  list(e: Element): string {
    const ordered = e.localName === 'ol'
    const start = parseInt(e.getAttribute('start') ?? '1', 10) || 1
    const items = Array.from(e.children).filter((c) => c.localName === 'li')
    return items
      .map((li, k) => {
        const marker = ordered ? `${start + k}. ` : '- '
        const blocks = this.children(li)
        if (!blocks.length) return marker.trimEnd()
        const pad = ' '.repeat(marker.length)
        const first = blocks[0]
        const firstIsPara = !/^(#|>|- |\d+\. |\||```|!\[)/.test(first)
        const head = firstIsPara ? marker + first.replace(/\n/g, '\n' + pad) : marker.trimEnd() + '\n' + indent(first, pad)
        return [head, ...blocks.slice(1).map((b) => indent(b, pad))].join('\n')
      })
      .join('\n')
  }

  table(e: Element): string {
    const rows: string[][] = []
    let headerRows = 0
    for (const tr of Array.from(e.querySelectorAll('tr'))) {
      if (tr.closest('table') !== e) continue
      const cells = Array.from(tr.children).filter((c) => c.localName === 'td' || c.localName === 'th')
      const row: string[] = []
      for (const c of cells) {
        let s = this.children(c)
          .map((b) => b.replace(/^- /gm, '• ').replace(/\n+/g, ' '))
          .join(' ')
          .replace(/\|/g, '\\|')
          .trim()
        if (c.getAttribute('scope') === 'rowgroup' || (c.localName === 'th' && tr.closest('tbody'))) s = s && !s.startsWith('**') ? `**${s}**` : s
        row.push(s)
        const span = parseInt(c.getAttribute('colspan') ?? '1', 10)
        for (let k = 1; k < span; k++) row.push('')
      }
      if (tr.closest('thead') || (rows.length === 0 && cells.every((c) => c.localName === 'th'))) headerRows++
      rows.push(row)
    }
    if (!rows.length) return ''
    const cols = Math.max(...rows.map((r) => r.length))
    const norm = rows.map((r) => [...r, ...Array(cols - r.length).fill('')])
    const line = (cells: string[]) => `| ${cells.join(' | ')} |`
    const head = headerRows ? norm[0] : Array(cols).fill(' ')
    const body = headerRows ? norm.slice(1) : norm
    return [line(head), line(Array(cols).fill('---')), ...body.map(line)].join('\n')
  }

  card(e: Element): string[] {
    const h = e.querySelector(':scope > .rhead h3, :scope > .rhead h2, :scope > h3')
    const tag = e.querySelector(':scope > .rhead .sec-tag')
    const out: string[] = []
    if (h) out.push('## ' + this.inline(h).replace(/\s+/g, ' ').trim())
    if (tag && plainInline(tag).trim()) out.push(`*${esc(plainInline(tag).trim())}*`)
    const body = this.children(e, (c) => c.classList.contains('rhead'))
    if (e.classList.contains('copy') && !body.some((b) => b.startsWith('> [!'))) out.push(callout('note', 'Write this down', body))
    else out.push(...body)
    return out
  }

  example(e: Element): string {
    const head = e.querySelector(':scope > .ex-head')!
    const title = head.querySelector('h3, h4')
    const ref = head.querySelector('.ref')
    const t = (title ? plainInline(title).trim() : 'Worked example') + (ref ? ` (${plainInline(ref).trim()})` : '')
    const body = e.querySelector(':scope > .ex-body')
    return callout('example', t, body ? this.children(body) : this.children(e, (c) => c === head))
  }

  question(q: Element): string[] {
    const n = q.querySelector(':scope > .q-n')
    const body = q.querySelector(':scope > .q-body') ?? q
    const ans = body.querySelector(':scope > .ans') ?? q.querySelector('.ans')
    const src = body.querySelector('.src-q')
    const blocks = this.children(body, (c) => c.classList.contains('qfoot') || c.classList.contains('ans'))
    const num = n ? plainInline(n).trim() : ''
    if (num) {
      const k = blocks.findIndex((b) => !b.startsWith('![') && !b.startsWith('> '))
      if (k >= 0) blocks[k] = `**${num}** ` + blocks[k]
      else blocks.unshift(`**${num}**`)
    }
    const title = ['Answer' + (num ? ' ' + num : ''), src ? plainInline(src).trim() : ''].filter(Boolean).join(' · ')
    const answer = ans ? this.children(ans) : []
    return [...blocks, callout('question', title, answer.length ? answer : ['(no answer given)'], true)]
  }

  // ----- figures -----
  figure(e: Element): string[] {
    const cap = e.querySelector(':scope > figcaption')
    const caption = cap ? this.para(this.inline(cap)) : ''
    const grid = e.querySelector(':scope > .figgrid')
    let out: string[]
    if (grid) {
      const cells = Array.from(grid.querySelectorAll(':scope > .cell'))
      out = this.figureFrom(
        cells.flatMap((c): { svg?: Element; img?: Element; label: string }[] => {
          const svg = c.querySelector('svg')
          const lab = c.querySelector('.lab')
          const img = c.querySelector('img')
          const label = lab ? plainInline(lab).trim() : ''
          return svg ? [{ svg, label }] : img ? [{ img, label }] : []
        }),
        'grid',
        cap ? plainInline(cap).trim() : '',
      )
    } else {
      const svgs = Array.from(e.querySelectorAll('svg')).filter((s) => !s.parentElement?.closest('svg'))
      const imgs = svgs.length ? [] : Array.from(e.querySelectorAll('img'))
      out = this.figureFrom([...svgs.map((svg) => ({ svg })), ...imgs.map((img) => ({ img }))], 'rows', cap ? plainInline(cap).trim() : '')
    }
    if (caption) out.push(`*${caption.replace(/(?<!\\)\*/g, '')}*`)
    return out
  }

  figureFromImage(img: Element): string[] {
    return this.figureFrom([{ img }], 'rows', img.getAttribute('alt') ?? '')
  }

  panelFor(svg: Element): SvgPanel {
    const isChem = !!svg.querySelector('[class^="bond-"], [class*=" bond-"], [class^="atom-"]')
    if (isChem) {
      try {
        const p = readChemSvg(svg, { maxWidth: PANEL_MAX_W })
        if (p && p.stats.atoms > 0) {
          this.report.converted++
          this.report.molecules += p.stats.molecules
          this.report.arrows += p.stats.arrows
          this.report.earrows += p.stats.earrows
          return p
        }
      } catch {
        /* fall back to the picture */
      }
    }
    this.report.pictures++
    return this.picture(svg)
  }

  picture(svg: Element): SvgPanel {
    const vb = viewBox(svg)
    let w = parseFloat(svg.getAttribute('width') ?? '') || vb.w
    let h = parseFloat(svg.getAttribute('height') ?? '') || vb.h
    if (w > PANEL_MAX_W) {
      h = (h * PANEL_MAX_W) / w
      w = PANEL_MAX_W
    }
    const clone = svg.cloneNode(true) as Element
    clone.setAttribute('width', String(Math.round(w)))
    clone.setAttribute('height', String(Math.round(h)))
    if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`)
    clone.setAttribute('font-family', 'Helvetica, Arial, sans-serif')
    clone.querySelectorAll('script, foreignObject').forEach((x) => x.remove())
    let text = this.serializer ? this.serializer.serializeToString(clone) : clone.outerHTML
    if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(text)) text = text.replace(/^<svg\b/, '<svg xmlns="http://www.w3.org/2000/svg"')
    text = text.replace(/var\(\s*--([\w-]+)\s*(?:,\s*([^)]+))?\)/g, (_, name: string, fb?: string) => this.vars[name] ?? fb?.trim() ?? '#1b2230')
    const item: ImageItem = {
      kind: 'image',
      id: uid('im'),
      x: 0,
      y: 0,
      w: Math.round(w),
      h: Math.round(h),
      src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text),
      alt: svg.getAttribute('aria-label') ?? undefined,
    }
    return { items: [item], marks: [], w: item.w, h: item.h, stats: { molecules: 0, atoms: 0, arrows: 0, earrows: 0 } }
  }

  imagePanel(img: Element): SvgPanel | null {
    const src = img.getAttribute('src') ?? ''
    if (!src) return null
    let w = parseFloat(img.getAttribute('width') ?? '') || 400
    let h = parseFloat(img.getAttribute('height') ?? '') || 240
    if (w > PANEL_MAX_W) {
      h = (h * PANEL_MAX_W) / w
      w = PANEL_MAX_W
    }
    this.report.pictures++
    const item: ImageItem = { kind: 'image', id: uid('im'), x: 0, y: 0, w, h, src, alt: img.getAttribute('alt') ?? undefined }
    return { items: [item], marks: [], w, h, stats: { molecules: 0, atoms: 0, arrows: 0, earrows: 0 } }
  }

  /** One Benzene figure from one or more drawings: stacked ('rows') or side by side ('grid'). */
  figureFrom(parts: { svg?: Element; img?: Element; label?: string }[], mode: 'rows' | 'grid', caption: string): string[] {
    const panels: { p: SvgPanel; label?: string }[] = []
    for (const part of parts) {
      const p = part.svg ? this.panelFor(part.svg) : part.img ? this.imagePanel(part.img) : null
      if (p) panels.push({ p, label: part.label })
    }
    if (!panels.length) return []
    const items: FigItem[] = []
    const marks: Mark[] = []
    let x = LEFT
    let y = 12
    let rowH = 0
    for (const { p, label } of panels) {
      const labelH = label ? 22 : 0
      if (mode === 'rows' || x + p.w > FIG_WIDTH - 8) {
        if (x > LEFT) {
          y += rowH + 14
          x = LEFT
          rowH = 0
        }
      }
      for (const it of p.items) items.push(moveItemBy(it, x, y))
      marks.push(...p.marks)
      if (label) {
        const w = Math.min(Math.max(p.w, 60), Math.ceil(textWidth(label, 11.5) + 16))
        items.push({ kind: 'text', id: uid('t'), x: Math.round(x + p.w / 2 - w / 2), y: Math.round(y + p.h + 2), w, text: label, style: 'label', role: null, pointer: null, align: 'center' } as TextItem)
      }
      rowH = Math.max(rowH, p.h + labelH)
      if (mode === 'rows') {
        y += rowH + 6
        rowH = 0
      } else x += p.w + 24
    }
    const height = Math.max(96, Math.ceil((y + rowH + 12) / 24) * 24)
    const id = uid('fig')
    this.page.figures[id] = { id, height, items, marks }
    this.report.figures++
    return [`![${(caption || 'Figure').replace(/[[\]]/g, '').slice(0, 120)}](figure:${id})`]
  }

  // ----- pages -----
  startPage(title: string) {
    this.page = { title, blocks: [], figures: {} }
  }

  finishPage(): Page {
    const md = this.page.blocks.filter((b) => b.trim()).join('\n\n')
    this.report.pages++
    return { id: uid('p'), title: this.page.title || 'Untitled page', markdown: md ? md + '\n' : '', figures: this.page.figures, updatedAt: Date.now() }
  }
}

/** CSS custom properties from the page's :root rules (light theme), for drawings kept as pictures. */
export function cssVars(doc: Document): Record<string, string> {
  const css = Array.from(doc.querySelectorAll('style'))
    .map((s) => s.textContent ?? '')
    .join('\n')
  // drop @media blocks (dark mode and print)
  let flat = ''
  let depth = 0
  let skipDepth = -1
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === '@' && depth === 0 && css.startsWith('@media', i)) skipDepth = 0
    if (c === '{') {
      depth++
      if (skipDepth >= 0) skipDepth++
    }
    if (skipDepth < 0) flat += c
    if (c === '}') {
      depth--
      if (skipDepth >= 0 && --skipDepth === 0) skipDepth = -1
    }
  }
  const vars: Record<string, string> = {}
  for (const m of flat.matchAll(/(^|[},\s]):root\s*\{([^}]*)\}/g)) {
    for (const d of m[2].matchAll(/--([\w-]+)\s*:\s*([^;]+);?/g)) vars[d[1]] = d[2].trim()
  }
  return vars
}

function parser(opts: ImportOptions): DOMParser {
  const P = opts.DOMParser ?? (globalThis as { DOMParser?: { new (): DOMParser } }).DOMParser
  if (!P) throw new Error('No HTML parser available.')
  return new P()
}

/** Convert an HTML document into a notebook. */
export function importHtml(html: string, opts: ImportOptions = {}): { notebook: Notebook; report: ImportReport } {
  const doc = parser(opts).parseFromString(html, 'text/html')
  const S = opts.XMLSerializer ?? (globalThis as { XMLSerializer?: { new (): XMLSerializer } }).XMLSerializer
  const conv = new Converter(cssVars(doc), S ? new S() : null)
  const title = (doc.querySelector('title')?.textContent ?? '').trim() || (doc.querySelector('h1')?.textContent ?? '').trim() || opts.fallbackTitle || 'Imported notes'
  const main = doc.querySelector('main') ?? doc.body
  const pages: Page[] = []

  const sectioned = main.querySelector(':scope > section .sechead')
  if (sectioned) {
    // a review page: an intro, then one page per numbered section
    conv.startPage('Start here')
    let part = ''
    let started = false
    for (const el of Array.from(main.children)) {
      if (el.classList.contains('partdiv')) {
        const pk = el.querySelector('.pk')
        const h = el.querySelector('h2')
        part = [pk ? plainInline(pk).trim() : '', h ? plainInline(h).trim() : ''].filter(Boolean).join(' · ')
        continue
      }
      const head = el.localName === 'section' ? el.querySelector(':scope > .sechead') : null
      if (head) {
        if (started || conv.page.blocks.length) pages.push(conv.finishPage())
        started = true
        const n = head.querySelector('.part')
        const h2 = head.querySelector('h2')
        const sub = head.querySelector('.sub')
        conv.startPage([n ? plainInline(n).trim() : '', h2 ? plainInline(h2).trim() : ''].filter(Boolean).join(' · '))
        const meta = [part, sub ? plainInline(sub).trim() : ''].filter(Boolean).join(' — ')
        if (meta) conv.page.blocks.push(`*${esc(meta)}*`)
        conv.page.blocks.push(...conv.children(el, (c) => c === head))
        continue
      }
      if (el.localName === 'header' && el.classList.contains('hero')) {
        conv.page.blocks.push(...conv.children(el, (c) => c.localName === 'h1'))
        continue
      }
      conv.page.blocks.push(...conv.block(el))
    }
    pages.push(conv.finishPage())
  } else {
    // any other document: split at its top headings
    conv.startPage(title)
    const blocks = conv.children(main)
    const h1s = blocks.filter((b) => /^# /.test(b)).length
    const h2s = blocks.filter((b) => /^## /.test(b)).length
    const splitAt = h1s >= 2 ? '# ' : h1s <= 1 && h2s >= 3 ? '## ' : null
    const figs = conv.page.figures
    if (!splitAt) {
      conv.page.blocks = blocks.filter((b, k) => !(k === 0 && /^# /.test(b) && b.slice(2).trim() === title))
      pages.push(conv.finishPage())
    } else {
      let cur: string[] = []
      let curTitle = title
      const flush = () => {
        if (!cur.length && pages.length) return
        conv.startPage(curTitle)
        conv.page.blocks = cur
        // each page keeps only the figures it references
        for (const b of cur) {
          const m = /\(figure:([^)]+)\)/.exec(b)
          if (m && figs[m[1]]) conv.page.figures[m[1]] = figs[m[1]]
        }
        pages.push(conv.finishPage())
      }
      for (const b of blocks) {
        if (b.startsWith(splitAt) && !b.startsWith(splitAt + '#')) {
          if (cur.length) flush()
          cur = []
          curTitle = b.slice(splitAt.length).replace(/[*_\\]/g, '').trim()
          continue
        }
        cur.push(b)
      }
      flush()
    }
  }

  const notebook: Notebook = {
    version: 1,
    id: uid('nb'),
    title,
    pages: pages.length ? pages : [{ id: uid('p'), title: 'Untitled page', markdown: '', figures: {}, updatedAt: Date.now() }],
    legend: DEFAULT_LEGEND,
    grid: 'squares',
    printGrid: false,
  }
  return { notebook, report: conv.report }
}

/** A Markdown file becomes a one-page notebook. */
export function importMarkdown(md: string, name: string): Notebook {
  const title = /^#\s+(.+)$/m.exec(md)?.[1]?.trim() || name.replace(/\.(md|markdown|txt)$/i, '') || 'Imported notes'
  return {
    version: 1,
    id: uid('nb'),
    title,
    pages: [{ id: uid('p'), title, markdown: md, figures: {}, updatedAt: Date.now() }],
    legend: DEFAULT_LEGEND,
    grid: 'squares',
    printGrid: false,
  }
}

export { svgText }
