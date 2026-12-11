// SVG shapes for figure items that are not molecules: reaction arrows, brackets and symbols.
import React from 'react'
import type { ArrowItem, BracketItem, SymbolMark } from '../types'

export function ArrowShape({ it, ink, selected }: { it: ArrowItem; ink: string; selected?: boolean }) {
  const { x1, y1, x2, y2 } = it
  const len = Math.hypot(x2 - x1, y2 - y1) || 1
  const ux = (x2 - x1) / len
  const uy = (y2 - y1) / len
  const nx = -uy
  const ny = ux
  const hl = 9
  const hw = 4
  const full = (x: number, y: number, dx: number, dy: number) =>
    `${x},${y} ${x - dx * hl + -dy * hw},${y - dy * hl + dx * hw} ${x - dx * hl - -dy * hw},${y - dy * hl - dx * hw}`
  const halfHead = (x: number, y: number, dx: number, dy: number, side: number) =>
    `${x},${y} ${x - dx * hl + -dy * hw * side * 1.3},${y - dy * hl + dx * hw * side * 1.3} ${x - dx * hl * 0.8},${y - dy * hl * 0.8}`
  const s = { stroke: ink, strokeWidth: 1.4, strokeLinecap: 'round' as const }
  let body: React.ReactNode
  if (it.type === 'equilibrium') {
    const o = 2.6
    body = (
      <g>
        <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o - ux * 3} y2={y2 - ny * o - uy * 3} {...s} />
        <polygon points={halfHead(x2 - nx * o, y2 - ny * o, ux, uy, -1)} fill={ink} />
        <line x1={x1 + nx * o + ux * 3} y1={y1 + ny * o + uy * 3} x2={x2 + nx * o} y2={y2 + ny * o} {...s} />
        <polygon points={halfHead(x1 + nx * o, y1 + ny * o, -ux, -uy, -1)} fill={ink} />
      </g>
    )
  } else if (it.type === 'retro') {
    const o = 3
    body = (
      <g>
        <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o - ux * 7} y2={y2 - ny * o - uy * 7} {...s} />
        <line x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o - ux * 7} y2={y2 + ny * o - uy * 7} {...s} />
        <polyline points={`${x2 - ux * 10 - nx * 8},${y2 - uy * 10 - ny * 8} ${x2},${y2} ${x2 - ux * 10 + nx * 8},${y2 - uy * 10 + ny * 8}`} fill="none" {...s} />
      </g>
    )
  } else {
    body = (
      <g>
        <line x1={it.type === 'resonance' ? x1 + ux * 5 : x1} y1={it.type === 'resonance' ? y1 + uy * 5 : y1} x2={x2 - ux * 5} y2={y2 - uy * 5} {...s} />
        <polygon points={full(x2, y2, ux, uy)} fill={ink} />
        {it.type === 'resonance' && <polygon points={full(x1, y1, -ux, -uy)} fill={ink} />}
      </g>
    )
  }
  return (
    <g>
      {body}
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={12} data-hit="item" data-item={it.id} style={{ pointerEvents: 'stroke' }} />
      {selected && (
        <>
          <circle cx={x1} cy={y1} r={5} className="handle" data-hit="arrowEnd" data-item={it.id} data-end="1" />
          <circle cx={x2} cy={y2} r={5} className="handle" data-hit="arrowEnd" data-item={it.id} data-end="2" />
        </>
      )}
    </g>
  )
}

export function bracketPaths(b: BracketItem): string[] {
  const { x, y, w, h } = b
  const serif = Math.min(8, Math.max(5, h * 0.08))
  if (b.style === 'round') {
    const bulge = Math.min(14, Math.max(6, h * 0.12))
    return [`M ${x + bulge} ${y} Q ${x - bulge * 0.4} ${y + h / 2} ${x + bulge} ${y + h}`, `M ${x + w - bulge} ${y} Q ${x + w + bulge * 0.4} ${y + h / 2} ${x + w - bulge} ${y + h}`]
  }
  return [`M ${x + serif} ${y} L ${x} ${y} L ${x} ${y + h} L ${x + serif} ${y + h}`, `M ${x + w - serif} ${y} L ${x + w} ${y} L ${x + w} ${y + h} L ${x + w - serif} ${y + h}`]
}

export function BracketShape({ it, ink, selected }: { it: BracketItem; ink: string; selected?: boolean }) {
  const paths = bracketPaths(it)
  return (
    <g className="bracket">
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={ink} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {it.style === 'ts' && (
        <text x={it.x + it.w + 3} y={it.y + 4} fontSize={13} fill={ink} dominantBaseline="central">
          ‡
        </text>
      )}
      {paths.map((d, i) => (
        <path key={'h' + i} d={d} fill="none" stroke="transparent" strokeWidth={12} data-hit="item" data-item={it.id} style={{ pointerEvents: 'stroke' }} />
      ))}
      {selected && (
        <>
          <rect x={it.x - 4} y={it.y - 4} width={it.w + 8} height={it.h + 8} rx={4} className="sel-box" />
          <rect x={it.x + it.w - 4} y={it.y + it.h - 4} width={8} height={8} className="handle resize" data-hit="bracketResize" data-item={it.id} />
        </>
      )}
    </g>
  )
}

export function SymbolShape({ mk, at, color, selected }: { mk: SymbolMark; at: { x: number; y: number }; color: string; selected?: boolean }) {
  return (
    <g className="symbol-mark" data-hit="mark" data-mark={mk.id}>
      {selected && <circle cx={at.x} cy={at.y} r={8} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={0.8} />}
      {mk.symbol === 'radical' ? (
        <circle cx={at.x} cy={at.y} r={1.9} fill={color} />
      ) : (
        <text x={at.x} y={at.y} fontSize={10.5} fill={color} textAnchor="middle" dominantBaseline="central" fontStyle="italic">
          {mk.symbol === 'dplus' ? 'δ+' : 'δ−'}
        </text>
      )}
      <circle cx={at.x} cy={at.y} r={7} fill="transparent" style={{ pointerEvents: 'all' }} />
    </g>
  )
}
