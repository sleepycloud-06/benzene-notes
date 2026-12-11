// Tiny renderer for text boxes: $\ce{...}$ formulas (KaTeX + mhchem), **bold**, line breaks.
import katex from 'katex'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function renderInline(text: string): string {
  const parts = text.split(/(\$[^$\n]+\$)/g)
  return parts
    .map((p) => {
      if (p.length > 2 && p.startsWith('$') && p.endsWith('$')) {
        try {
          return katex.renderToString(p.slice(1, -1), { throwOnError: false, output: 'html' })
        } catch {
          return esc(p)
        }
      }
      return esc(p)
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
        .replace(/ ([·→⇌↔=])/g, ' $1') // keep separators and arrows with the word before them
        .replace(/(\d) (°C|K|M|mM|mL|L|g|mg|mol|mmol|atm|kJ|kcal|h|min)\b/g, '$1 $2') // number + unit
        .replace(/\n/g, '<br>')
    })
    .join('')
}

export function renderTex(tex: string, display = false): string {
  try {
    return katex.renderToString(tex, { throwOnError: false, displayMode: display, output: 'html' })
  } catch {
    return esc(tex)
  }
}
