// Small SVG icons for the figure tool palette (bonds, rings, arrows, brackets…).
import React from 'react'
import type { ArrowType, BracketStyle } from '../types'
import type { BondKind, ChargeKind, RingKind } from './edit'
import { RING_SIZE } from './edit'

const S = 20

function Svg({ children, size = S }: { children: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  )
}

export function BondIcon({ kind, size }: { kind: BondKind; size?: number }) {
  const x1 = 4,
    y1 = 15,
    x2 = 16,
    y2 = 5
  const len = Math.hypot(x2 - x1, y2 - y1)
  const nx = -(y2 - y1) / len
  const ny = (x2 - x1) / len
  const off = (o: number) => ({ x1: x1 + nx * o, y1: y1 + ny * o, x2: x2 + nx * o, y2: y2 + ny * o })
  switch (kind) {
    case 'double':
      return (
        <Svg size={size}>
          <line {...off(-1.8)} />
          <line {...off(1.8)} />
        </Svg>
      )
    case 'triple':
      return (
        <Svg size={size}>
          <line {...off(-2.8)} />
          <line {...off(0)} />
          <line {...off(2.8)} />
        </Svg>
      )
    case 'wedge':
      return (
        <Svg size={size}>
          <polygon points={`${x1},${y1} ${x2 + nx * 2.8},${y2 + ny * 2.8} ${x2 - nx * 2.8},${y2 - ny * 2.8}`} fill="currentColor" stroke="none" />
        </Svg>
      )
    case 'hash': {
      const lines = []
      for (let i = 1; i <= 5; i++) {
        const t = i / 5
        const px = x1 + (x2 - x1) * t
        const py = y1 + (y2 - y1) * t
        const h = 0.5 + 2.6 * t
        lines.push(<line key={i} x1={px - nx * h} y1={py - ny * h} x2={px + nx * h} y2={py + ny * h} strokeWidth={1.2} />)
      }
      return <Svg size={size}>{lines}</Svg>
    }
    case 'dashed':
      return (
        <Svg size={size}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray="2.4 2.2" />
        </Svg>
      )
    case 'wavy':
      return (
        <Svg size={size}>
          <path d="M3.5 15.5 q1.6 -3.4 3.4 -1.6 t3.2 -3.2 t3.2 -3.2 t3.4 -2" />
        </Svg>
      )
    case 'bold':
      return (
        <Svg size={size}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth={3.6} />
        </Svg>
      )
    default:
      return (
        <Svg size={size}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
        </Svg>
      )
  }
}

export function ChainIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <polyline points="2,13 6,7.5 10,13 14,7.5 18,13" />
    </Svg>
  )
}

function polygon(n: number, cx: number, cy: number, r: number) {
  const start = n === 4 || n === 8 ? Math.PI / 2 + Math.PI / n : Math.PI / 2
  return Array.from({ length: n }, (_, k) => {
    const t = start + (2 * Math.PI * k) / n
    return { x: cx + r * Math.cos(t), y: cy - r * Math.sin(t) }
  })
}

export function RingIcon({ kind, size }: { kind: RingKind; size?: number }) {
  if (kind === 'chair1' || kind === 'chair2') {
    const pts = [
      [0, 0],
      [10, -28],
      [50, -22],
      [78, -32],
      [68, -4],
      [28, -10],
    ].map(([x, y]) => [(kind === 'chair2' ? 78 - x : x) * 0.2 + 2.2, y * 0.2 + 13.4])
    return (
      <Svg size={size}>
        <polygon points={pts.map((p) => p.join(',')).join(' ')} strokeWidth={1.3} />
      </Svg>
    )
  }
  const n = RING_SIZE[kind]
  const pts = polygon(n, 10, n === 3 ? 11.5 : 10.4, n === 3 ? 8 : 7.6)
  const inner: React.ReactNode[] = []
  const doubles = kind === 'benzene' ? [0, 2, 4] : kind === 'cp' ? [1, 3] : []
  const c = { x: 10, y: 10.4 }
  for (const i of doubles) {
    const a = pts[i]
    const b = pts[(i + 1) % n]
    const shrink = (p: { x: number; y: number }) => ({ x: c.x + (p.x - c.x) * 0.68, y: c.y + (p.y - c.y) * 0.68 })
    const A = shrink(a)
    const B = shrink(b)
    const mx = (A.x + B.x) / 2
    const my = (A.y + B.y) / 2
    inner.push(<line key={i} x1={A.x + (mx - A.x) * 0.2} y1={A.y + (my - A.y) * 0.2} x2={B.x + (mx - B.x) * 0.2} y2={B.y + (my - B.y) * 0.2} strokeWidth={1.2} />)
  }
  return (
    <Svg size={size}>
      <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} strokeWidth={1.3} />
      {inner}
    </Svg>
  )
}

export function ElementIcon({ el, size }: { el: string; size?: number }) {
  return (
    <Svg size={size}>
      <text x={10} y={10.5} textAnchor="middle" dominantBaseline="central" fontSize={el.length > 1 ? 10 : 12.5} fontWeight={600} fill="currentColor" stroke="none" fontFamily="var(--font-chem)">
        {el}
      </text>
    </Svg>
  )
}

export function ChargeIcon({ kind, size }: { kind: ChargeKind; size?: number }) {
  if (kind === 'plus' || kind === 'minus')
    return (
      <Svg size={size}>
        <circle cx={10} cy={10} r={6.5} strokeWidth={1.3} />
        <line x1={6.8} y1={10} x2={13.2} y2={10} />
        {kind === 'plus' && <line x1={10} y1={6.8} x2={10} y2={13.2} />}
      </Svg>
    )
  if (kind === 'radical')
    return (
      <Svg size={size}>
        <text x={7.5} y={10.5} textAnchor="middle" dominantBaseline="central" fontSize={11} fill="currentColor" stroke="none" fontFamily="var(--font-chem)">
          C
        </text>
        <circle cx={14.5} cy={6.5} r={1.7} fill="currentColor" stroke="none" />
      </Svg>
    )
  return (
    <Svg size={size}>
      <text x={10} y={10.5} textAnchor="middle" dominantBaseline="central" fontSize={11} fontStyle="italic" fill="currentColor" stroke="none" fontFamily="var(--font-chem)">
        {kind === 'dplus' ? 'δ+' : 'δ−'}
      </text>
    </Svg>
  )
}

export function LonePairIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <text x={10} y={12} textAnchor="middle" dominantBaseline="central" fontSize={11} fill="currentColor" stroke="none" fontFamily="var(--font-chem)">
        O
      </text>
      <circle cx={7.6} cy={4.6} r={1.3} fill="currentColor" stroke="none" />
      <circle cx={12.4} cy={4.6} r={1.3} fill="currentColor" stroke="none" />
    </Svg>
  )
}

export function EArrowIcon({ half, size }: { half?: boolean; size?: number }) {
  return (
    <Svg size={size}>
      <path d="M3.5 15.5 Q5 4.5 14.5 6.2" />
      {half ? <polygon points="17,7 12.6,3.6 13.2,6.6" fill="currentColor" stroke="none" /> : <polygon points="17,7 12.4,3.6 12.6,9" fill="currentColor" stroke="none" />}
    </Svg>
  )
}

export function RxnIcon({ kind, size }: { kind: ArrowType | 'plus'; size?: number }) {
  switch (kind) {
    case 'equilibrium':
      return (
        <Svg size={size}>
          <path d="M3 8 H16 L12.5 5" />
          <path d="M17 12 H4 L7.5 15" />
        </Svg>
      )
    case 'resonance':
      return (
        <Svg size={size}>
          <path d="M3 10 H17" />
          <path d="M6.5 6.5 L3 10 L6.5 13.5" />
          <path d="M13.5 6.5 L17 10 L13.5 13.5" />
        </Svg>
      )
    case 'retro':
      return (
        <Svg size={size}>
          <path d="M3 7.6 H13.6 M3 12.4 H13.6" />
          <path d="M11.5 4 L17 10 L11.5 16" />
        </Svg>
      )
    case 'plus':
      return (
        <Svg size={size}>
          <path d="M10 4.5 V15.5 M4.5 10 H15.5" strokeWidth={1.8} />
        </Svg>
      )
    default:
      return (
        <Svg size={size}>
          <path d="M3 10 H16" />
          <polygon points="17.5,10 12.5,7 12.5,13" fill="currentColor" stroke="none" />
        </Svg>
      )
  }
}

export function BracketIcon({ style, size }: { style: BracketStyle; size?: number }) {
  if (style === 'round')
    return (
      <Svg size={size}>
        <path d="M6.5 3.5 Q2.5 10 6.5 16.5" />
        <path d="M13.5 3.5 Q17.5 10 13.5 16.5" />
      </Svg>
    )
  return (
    <Svg size={size}>
      <path d="M6.5 3.5 H3.5 V16.5 H6.5" />
      <path d={style === 'ts' ? 'M12 5.5 H14.5 V16.5 H12' : 'M13.5 3.5 H16.5 V16.5 H13.5'} />
      {style === 'ts' && (
        <text x={16.6} y={3.6} textAnchor="middle" dominantBaseline="central" fontSize={7} fill="currentColor" stroke="none">
          ‡
        </text>
      )}
    </Svg>
  )
}

export function AutoLonePairsIcon({ size }: { size?: number }) {
  return (
    <Svg size={size}>
      <text x={8} y={12} textAnchor="middle" dominantBaseline="central" fontSize={10} fill="currentColor" stroke="none" fontFamily="var(--font-chem)">
        N
      </text>
      <circle cx={5.8} cy={5} r={1.2} fill="currentColor" stroke="none" />
      <circle cx={10.2} cy={5} r={1.2} fill="currentColor" stroke="none" />
      <path d="M15.5 9.5 v5 M13 12 h5" strokeWidth={1.3} />
    </Svg>
  )
}

export function TextStyleIcon({ style, size }: { style: 'label' | 'note' | 'reagent'; size?: number }) {
  if (style === 'label')
    return (
      <Svg size={size}>
        <text x={10} y={10.5} textAnchor="middle" dominantBaseline="central" fontSize={11} fontStyle="italic" fill="currentColor" stroke="none">
          ab
        </text>
      </Svg>
    )
  if (style === 'reagent')
    return (
      <Svg size={size}>
        <text x={10} y={6.6} textAnchor="middle" dominantBaseline="central" fontSize={8} fill="currentColor" stroke="none">
          Br₂
        </text>
        <path d="M3 13 H15.5" />
        <polygon points="17.5,13 13.6,10.8 13.6,15.2" fill="currentColor" stroke="none" />
      </Svg>
    )
  return (
    <Svg size={size}>
      <text x={10} y={10.5} textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={600} fill="currentColor" stroke="none">
        T
      </text>
      <path d="M4 16.5 H16" strokeWidth={1} />
    </Svg>
  )
}

export function RoleIcon({ color, size }: { color: string; size?: number }) {
  return (
    <Svg size={size}>
      <path d="m9 11-6 6v3h9l3-3" transform="translate(1.5 -2.5) scale(0.82)" />
      <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" transform="translate(1.5 -2.5) scale(0.82)" />
      <rect x={2.5} y={16.2} width={15} height={2.6} rx={1.3} fill={color} stroke="none" />
    </Svg>
  )
}
