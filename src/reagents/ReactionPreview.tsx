// A small picture of one reaction: reactants → (reagents over the arrow) → products.
import React from 'react'
import type { MolItem } from '../types'
import { bbox } from '../chem/model'
import { MoleculeView } from '../chem/MoleculeView'
import { labelPlain } from '../figure/scheme'
import { textWidth } from '../import/svgChem'
import type { Reaction } from '../figure/scheme'

const PAD = 14
const FONT = 10.5

export function ReactionPreview({ r, height = 76, maxWidth = 420 }: { r: Reaction; height?: number; maxWidth?: number }) {
  const mols = [...r.reactants, ...r.products]
  const tallest = Math.max(30, ...mols.map((m) => bbox(m, PAD).h))
  const k = Math.min(1, (height - 6) / tallest)
  const cy = height / 2
  const parts: React.ReactNode[] = []
  let x = 4

  const placeMols = (list: MolItem[], tag: string) => {
    list.forEach((m, i) => {
      if (i > 0) {
        parts.push(
          <text key={`${tag}p${i}`} x={x + 7} y={cy} fontSize={14} textAnchor="middle" dominantBaseline="central" fill="var(--ink)">
            +
          </text>,
        )
        x += 14
      }
      const b = bbox(m, PAD)
      const tx = x - b.x * k
      const ty = cy - (b.y + b.h / 2) * k
      parts.push(
        <g key={`${tag}${m.id}`} transform={`translate(${tx} ${ty}) scale(${k})`}>
          <MoleculeView mol={m} interactive={false} />
        </g>,
      )
      x += b.w * k
    })
    if (!list.length) {
      parts.push(
        <text key={`${tag}none`} x={x + 8} y={cy} fontSize={13} textAnchor="middle" dominantBaseline="central" fill="var(--muted)">
          …
        </text>,
      )
      x += 16
    }
  }

  placeMols(r.reactants, 'r')
  const above = labelPlain(r.above).split('\n').filter(Boolean)
  const below = labelPlain(r.below).split('\n').filter(Boolean)
  const textW = Math.max(0, ...[...above, ...below].map((l) => textWidth(l, FONT)))
  const len = Math.max(44, textW + 12)
  const x1 = x + 6
  const x2 = x1 + len
  const eq = r.arrow.type === 'equilibrium'
  parts.push(
    <g key="arrow" stroke="var(--ink)" strokeWidth={1.2} fill="var(--ink)">
      {eq ? (
        <>
          <line x1={x1} y1={cy - 2} x2={x2 - 2} y2={cy - 2} />
          <polygon points={`${x2},${cy - 2} ${x2 - 7},${cy - 6} ${x2 - 6},${cy - 2}`} />
          <line x1={x1 + 2} y1={cy + 2} x2={x2} y2={cy + 2} />
          <polygon points={`${x1},${cy + 2} ${x1 + 7},${cy + 6} ${x1 + 6},${cy + 2}`} />
        </>
      ) : (
        <>
          <line x1={x1} y1={cy} x2={x2 - 4} y2={cy} />
          <polygon points={`${x2},${cy} ${x2 - 8},${cy - 3.5} ${x2 - 8},${cy + 3.5}`} />
        </>
      )}
    </g>,
  )
  above.forEach((l, i) =>
    parts.push(
      <text key={`a${i}`} x={(x1 + x2) / 2} y={cy - 6 - (above.length - 1 - i) * 12} fontSize={FONT} textAnchor="middle" fill="var(--ink)">
        {l}
      </text>,
    ),
  )
  below.forEach((l, i) =>
    parts.push(
      <text key={`b${i}`} x={(x1 + x2) / 2} y={cy + 15 + i * 12} fontSize={FONT} textAnchor="middle" fill="var(--muted)">
        {l}
      </text>,
    ),
  )
  x = x2 + 8
  placeMols(r.products, 'p')
  const w = x + 4
  const shown = Math.min(w, maxWidth)
  return (
    <svg className="rxn-preview" width={shown} height={(height * shown) / w} viewBox={`0 0 ${w} ${height}`} style={{ fontFamily: 'var(--font-chem)' }} aria-hidden="true">
      {parts}
    </svg>
  )
}
