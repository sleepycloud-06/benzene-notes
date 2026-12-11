// Draws a molecule as SVG from its atoms and bonds. Every bond, atom and lone pair
// gets an invisible hit area tagged with data-* attributes, so the figure canvas
// can color it, point arrows at it, or edit it.
import React from 'react'
import type { Atom, Bond, MolItem } from '../types'
import {
  atomById,
  chargeText,
  hOnLeft,
  implicitH,
  lonePairPosition,
  needsLabel,
  neighbors,
} from './model'

export type TargetRef = { t: 'atom'; atom: string } | { t: 'bond'; bond: string } | { t: 'lp'; atom: string; i: number }

interface Props {
  mol: MolItem
  colorOf?: (t: TargetRef) => string | undefined
  interactive?: boolean
  ink?: string
}

const LABEL_SHRINK = 8.5

function labelText(mol: MolItem, atom: Atom) {
  const h = implicitH(mol, atom)
  return { el: atom.el, h, left: hOnLeft(mol, atom) }
}

function shrinkFor(mol: MolItem, atom: Atom): number {
  if (!needsLabel(mol, atom)) return 0
  return atom.el.length > 1 ? LABEL_SHRINK + 2.5 : LABEL_SHRINK
}

/** -1/0/+1: which side gets the second line of a double bond (0 = centered). */
function doubleSide(mol: MolItem, bond: Bond, A: Atom, B: Atom): number {
  const dx = B.x - A.x
  const dy = B.y - A.y
  let left = 0
  let right = 0
  for (const nb of neighbors(mol, A.id)) {
    if (nb.id === B.id) continue
    const c = dx * (nb.y - A.y) - dy * (nb.x - A.x)
    if (c > 0.01) left++
    else if (c < -0.01) right++
  }
  for (const nb of neighbors(mol, B.id)) {
    if (nb.id === A.id) continue
    const c = dx * (nb.y - B.y) - dy * (nb.x - B.x)
    if (c > 0.01) left++
    else if (c < -0.01) right++
  }
  if (left > right) return 1
  if (right > left) return -1
  return 0
}

function BondShape({ mol, bond, color, width }: { mol: MolItem; bond: Bond; color: string; width: number }) {
  const A = atomById(mol, bond.a)
  const B = atomById(mol, bond.b)
  if (!A || !B) return null
  const len = Math.hypot(B.x - A.x, B.y - A.y) || 1
  const ux = (B.x - A.x) / len
  const uy = (B.y - A.y) / len
  const nx = -uy
  const ny = ux
  const sA = shrinkFor(mol, A)
  const sB = shrinkFor(mol, B)
  const x1 = A.x + ux * sA
  const y1 = A.y + uy * sA
  const x2 = B.x - ux * sB
  const y2 = B.y - uy * sB
  const common = { stroke: color, strokeWidth: width, strokeLinecap: 'round' as const }

  if (bond.order === 1 && bond.stereo === 'wedge') {
    const w = 3.6
    return <polygon points={`${x1},${y1} ${x2 + nx * w},${y2 + ny * w} ${x2 - nx * w},${y2 - ny * w}`} fill={color} />
  }
  if (bond.order === 1 && bond.stereo === 'hash') {
    const lines = []
    const n = 7
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const px = x1 + (x2 - x1) * t
      const py = y1 + (y2 - y1) * t
      const h = 0.6 + 3.2 * t
      lines.push(<line key={i} x1={px - nx * h} y1={py - ny * h} x2={px + nx * h} y2={py + ny * h} {...common} strokeWidth={Math.max(1.1, width - 0.2)} />)
    }
    return <g>{lines}</g>
  }
  if (bond.order === 1 && bond.stereo === 'dashed') return <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} strokeDasharray="3.2 2.6" />
  if (bond.order === 1 && bond.stereo === 'bold') return <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} strokeWidth={width + 2.4} strokeLinecap="butt" />
  if (bond.order === 1 && bond.stereo === 'wavy') {
    const L = Math.hypot(x2 - x1, y2 - y1)
    const waves = Math.max(2, Math.round(L / 6))
    const step = L / waves
    let d = `M ${x1} ${y1}`
    for (let i = 0; i < waves; i++) {
      const s = i % 2 === 0 ? 1 : -1
      const cx = x1 + ux * (i + 0.5) * step + nx * 3.2 * s
      const cy = y1 + uy * (i + 0.5) * step + ny * 3.2 * s
      const ex = x1 + ux * (i + 1) * step
      const ey = y1 + uy * (i + 1) * step
      d += ` Q ${cx} ${cy} ${ex} ${ey}`
    }
    return <path d={d} fill="none" {...common} strokeWidth={Math.max(1.2, width - 0.1)} />
  }
  if (bond.order === 1) return <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
  if (bond.order === 3) {
    const o = 3.6
    return (
      <g>
        <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
        <line x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} {...common} />
        <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o} y2={y2 - ny * o} {...common} />
      </g>
    )
  }
  const side = doubleSide(mol, bond, A, B)
  if (side === 0) {
    const o = 2.5
    return (
      <g>
        <line x1={x1 + nx * o} y1={y1 + ny * o} x2={x2 + nx * o} y2={y2 + ny * o} {...common} />
        <line x1={x1 - nx * o} y1={y1 - ny * o} x2={x2 - nx * o} y2={y2 - ny * o} {...common} />
      </g>
    )
  }
  const o = 5 * side
  const trimA = sA ? 0 : len * 0.16
  const trimB = sB ? 0 : len * 0.16
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2} y2={y2} {...common} />
      <line
        x1={x1 + ux * trimA + nx * o}
        y1={y1 + uy * trimA + ny * o}
        x2={x2 - ux * trimB + nx * o}
        y2={y2 - uy * trimB + ny * o}
        {...common}
      />
    </g>
  )
}

/** Where an (E)/(Z) label goes: beside the double bond, on the side away from the second line. */
function ezLabelPos(mol: MolItem, bond: Bond, A: Atom, B: Atom): { x: number; y: number } {
  const len = Math.hypot(B.x - A.x, B.y - A.y) || 1
  const nx = -(B.y - A.y) / len
  const ny = (B.x - A.x) / len
  const side = doubleSide(mol, bond, A, B)
  const s = side === 0 ? 1 : -side
  return { x: (A.x + B.x) / 2 + nx * 12 * s, y: (A.y + B.y) / 2 + ny * 12 * s }
}

function AtomLabel({ mol, atom, color }: { mol: MolItem; atom: Atom; color: string }) {
  const show = needsLabel(mol, atom)
  const charge = chargeText(atom.charge)
  if (!show) {
    if (!charge) return null
    return (
      <text x={atom.x + 7} y={atom.y - 8} fontSize={11} fill={color} textAnchor="middle" dominantBaseline="central">
        {charge}
      </text>
    )
  }
  const { el, h, left } = labelText(mol, atom)
  const elW = el.length > 1 ? 15 : 9
  const hW = h ? (h > 1 ? 14 : 9) : 0
  const chargeX = left || !h ? atom.x + elW / 2 + 4.5 : atom.x + elW / 2 + hW + 3
  return (
    <g>
      <text x={atom.x} y={atom.y} fontSize={13} fill={color} textAnchor="middle" dominantBaseline="central">
        {el}
      </text>
      {h > 0 && !left && (
        <text x={atom.x + elW / 2 + 0.5} y={atom.y} fontSize={13} fill={color} dominantBaseline="central">
          H{h > 1 && <tspan fontSize={9} dy={4}>{h}</tspan>}
        </text>
      )}
      {h > 0 && left && (
        <text x={atom.x - elW / 2 - 0.5} y={atom.y} fontSize={13} fill={color} textAnchor="end" dominantBaseline="central">
          H{h > 1 && <tspan fontSize={9} dy={4}>{h}</tspan>}
        </text>
      )}
      {charge && (
        <text x={chargeX} y={atom.y - 11} fontSize={12} fill={color} dominantBaseline="central">
          {charge}
        </text>
      )}
    </g>
  )
}

export function MoleculeView({ mol, colorOf, interactive = true, ink = 'var(--ink)' }: Props) {
  const col = (t: TargetRef) => colorOf?.(t)
  return (
    <g data-mol={mol.id} className="mol">
      {mol.bonds.map((b) => {
        const c = col({ t: 'bond', bond: b.id })
        return <BondShape key={b.id} mol={mol} bond={b} color={c ?? ink} width={c ? 2.3 : 1.35} />
      })}
      {mol.atoms.map((a) => {
        const c = col({ t: 'atom', atom: a.id })
        return c && !needsLabel(mol, a) ? <circle key={'h' + a.id} cx={a.x} cy={a.y} r={7} fill={c} opacity={0.22} /> : null
      })}
      {mol.atoms.map((a) => {
        const c = col({ t: 'atom', atom: a.id })
        return (
          <g key={'l' + a.id}>
            {c && needsLabel(mol, a) && <circle cx={a.x} cy={a.y} r={10} fill={c} opacity={0.14} />}
            <AtomLabel mol={mol} atom={a} color={c ?? ink} />
          </g>
        )
      })}
      {mol.atoms.map((a) => {
        if (!a.lp) return null
        const pairs = []
        for (let i = 0; i < a.lp; i++) {
          const p = lonePairPosition(mol, a, i)
          const c = col({ t: 'lp', atom: a.id, i })
          const px = -Math.sin(p.ang)
          const py = -Math.cos(p.ang)
          pairs.push(
            <g key={i}>
              {c && <circle cx={p.x} cy={p.y} r={5} fill={c} opacity={0.18} />}
              <circle cx={p.x + px * 2.3} cy={p.y + py * 2.3} r={1.45} fill={c ?? ink} />
              <circle cx={p.x - px * 2.3} cy={p.y - py * 2.3} r={1.45} fill={c ?? ink} />
            </g>,
          )
        }
        return <g key={'lp' + a.id}>{pairs}</g>
      })}
      {mol.showCIP &&
        mol.cip &&
        mol.atoms.map((a) =>
          mol.cip?.[a.id] ? (
            <text key={'cip' + a.id} x={a.x + 9} y={a.y + 13} fontSize={10.5} fontStyle="italic" fill="var(--muted)">
              ({mol.cip[a.id]})
            </text>
          ) : null,
        )}
      {mol.showCIP &&
        mol.ez &&
        mol.bonds.map((b) => {
          const lab = mol.ez?.[b.id]
          const A = atomById(mol, b.a)
          const B = atomById(mol, b.b)
          if (!lab || !A || !B) return null
          const p = ezLabelPos(mol, b, A, B)
          return (
            <text key={'ez' + b.id} x={p.x} y={p.y} fontSize={10.5} fontStyle="italic" fill="var(--muted)" textAnchor="middle" dominantBaseline="central">
              ({lab})
            </text>
          )
        })}
      {interactive && (
        <g className="hits">
          {mol.bonds.map((b) => {
            const A = atomById(mol, b.a)
            const B = atomById(mol, b.b)
            if (!A || !B) return null
            return (
              <line
                key={'hb' + b.id}
                x1={A.x}
                y1={A.y}
                x2={B.x}
                y2={B.y}
                stroke="transparent"
                strokeWidth={10}
                data-hit="bond"
                data-mol={mol.id}
                data-bond={b.id}
                style={{ pointerEvents: 'stroke' }}
              />
            )
          })}
          {mol.atoms.map((a) => (
            <circle key={'ha' + a.id} cx={a.x} cy={a.y} r={8} fill="transparent" data-hit="atom" data-mol={mol.id} data-atom={a.id} style={{ pointerEvents: 'all' }} />
          ))}
          {mol.atoms.map((a) => {
            if (!a.lp) return null
            const out = []
            for (let i = 0; i < a.lp; i++) {
              const p = lonePairPosition(mol, a, i)
              out.push(
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={4.5}
                  fill="transparent"
                  data-hit="lp"
                  data-mol={mol.id}
                  data-atom={a.id}
                  data-i={i}
                  style={{ pointerEvents: 'all' }}
                />,
              )
            }
            return <g key={'hlp' + a.id}>{out}</g>
          })}
        </g>
      )}
    </g>
  )
}

/** Small standalone preview of a molecule (used in the insert dialog). */
export function MoleculePreview({ mol, width = 260, height = 150 }: { mol: MolItem; width?: number; height?: number }) {
  if (!mol.atoms.length) return null
  const xs = mol.atoms.map((a) => a.x)
  const ys = mol.atoms.map((a) => a.y)
  const pad = 22
  const w = Math.max(...xs) - Math.min(...xs) + pad * 2
  const h = Math.max(...ys) - Math.min(...ys) + pad * 2
  const vb = `${Math.min(...xs) - pad} ${Math.min(...ys) - pad} ${w} ${h}`
  return (
    <svg width={width} height={height} viewBox={vb} preserveAspectRatio="xMidYMid meet" style={{ fontFamily: 'var(--font-chem)' }}>
      <MoleculeView mol={mol} interactive={false} />
    </svg>
  )
}

export default React.memo(MoleculeView)
