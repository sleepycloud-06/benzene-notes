// Markdown round trip: Markdown -> HTML -> editor JSON -> Markdown, twice.
// Run with: npx tsx tests/markdown.test.ts
import { generateJSON } from '@tiptap/html'
import { markdownToHtml } from '../src/markdown/fromMarkdown'
import { docToMarkdown } from '../src/markdown/toMarkdown'
import { schemaExtensions } from '../src/editor/schema'
import { sampleNotebook } from '../src/sample'

let failures = 0
function check(name: string, ok: boolean, detail = '') {
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail && !ok ? '\n      ' + detail : ''}`)
}

function roundTrip(md: string) {
  const json = generateJSON(markdownToHtml(md), schemaExtensions())
  return { json, md: docToMarkdown(json) }
}

function types(node: any, out: string[] = []): string[] {
  if (node.type) out.push(node.type)
  for (const c of node.content ?? []) types(c, out)
  return out
}

const extra = `# Heading one

Some **bold**, *italic*, ~~struck~~, ==highlighted== and \`code\` text with H<sub>2</sub>O and x<sup>2</sup>, plus a [link](https://example.com).

- first item
- second item with $\\ce{H2SO4}$
  - nested item

1. one
2. two

- [ ] todo
- [x] done

> a plain quote

| Reagent | Result |
| --- | --- |
| NaBH4 | alcohol |
| mCPBA | epoxide |

\`\`\`
CC(C)(C)Br
\`\`\`

---

Costs $5 and $10 stay as text. A literal star \\* and a bracket \\[x\\].
`

const nb = sampleNotebook()
const docs: [string, string][] = [...nb.pages.map((p) => [p.title, p.markdown] as [string, string]), ['extra syntax', extra]]

for (const [name, md] of docs) {
  const first = roundTrip(md)
  const second = roundTrip(first.md)
  check(`${name}: stable after one round trip`, first.md === second.md, `\n--- first ---\n${first.md}\n--- second ---\n${second.md}`)
  const t = types(first.json)
  if (name === 'SN2 reactions') {
    check('SN2: figure kept', JSON.stringify(first.json).includes('"figureId":"fig-sn2"'))
    check('SN2: two callouts', t.filter((x) => x === 'callout').length === 2)
    check('SN2: question folded', JSON.stringify(first.json).includes('"kind":"question"') && JSON.stringify(first.json).includes('"folded":true'))
    check('SN2: formulas kept', t.filter((x) => x === 'chemFormula').length === 2)
    check('SN2: highlight kept', first.md.includes('==inverts (Walden inversion)=='))
    console.log('\n--- SN2 page after round trip ---\n' + first.md)
  }
  if (name === 'extra syntax') {
    for (const ty of ['heading', 'bulletList', 'orderedList', 'taskList', 'blockquote', 'table', 'codeBlock', 'horizontalRule', 'chemFormula']) {
      check(`extra: has ${ty}`, t.includes(ty))
    }
    check('extra: dollar amounts not turned into formulas', first.md.includes('Costs \\$5 and \\$10'), first.md)
    check('extra: subscript kept', first.md.includes('H<sub>2</sub>O'))
    check('extra: checked task kept', first.md.includes('- [x] done'))
    console.log('\n--- extra after round trip ---\n' + first.md)
  }
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll Markdown checks passed')
process.exit(failures ? 1 : 0)
