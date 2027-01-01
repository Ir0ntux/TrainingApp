import { useEffect, useRef, useState } from 'preact/hooks'
import type { Point } from '../../shared/stats.ts'
import { dayNumber } from '../../shared/stats.ts'
import { showDate } from './format.ts'

const HEIGHT = 170
const PAD = { top: 12, right: 10, bottom: 24, left: 40 }

/** Round axis values that cover the data. */
function ticks(lo: number, hi: number): number[] {
  const raw = (hi - lo || Math.abs(hi) || 1) / 3
  const size = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((n) => n * size).find((n) => n >= raw)!
  const first = Math.floor(lo / step) * step
  const out = [first]
  while (out.at(-1)! < hi || out.length < 2) out.push(Math.round((out.at(-1)! + step) * 1000) / 1000)
  return out
}

interface Props {
  title: string
  unit: string
  points: Point[]
  kind?: 'line' | 'bar'
  /** Single readings behind an averaged line. */
  raw?: Point[]
  goal?: { name: string; value: number }
  /** How a date reads, such as "Week of Mon, Jan 4". */
  when?: (date: string) => string
  /** What the headline number covers, such as "this week". */
  latest?: string
}

export function Chart({ title, unit, points, kind = 'line', raw = [], goal, when = showDate, latest }: Props) {
  const svg = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(340)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setWidth(e!.contentRect.width || 340))
    watch.observe(svg.current!)
    return () => watch.disconnect()
  }, [])

  const values = [...points, ...raw].map((p) => p.value)
  if (goal) values.push(goal.value)
  const marks = ticks(kind === 'bar' ? 0 : Math.min(...values), Math.max(...values))
  const [lo, hi] = [marks[0]!, marks.at(-1)!]
  const inner = width - PAD.left - PAD.right
  const y = (v: number) => PAD.top + (1 - (v - lo) / (hi - lo)) * (HEIGHT - PAD.top - PAD.bottom)
  const from = dayNumber(points[0]!.date)
  const span = Math.max(1, dayNumber(points.at(-1)!.date) - from)
  const slot = inner / points.length
  const xDate = (date: string) => PAD.left + 5 + ((dayNumber(date) - from) / span) * (inner - 10)
  const x = (i: number) => (kind === 'bar' ? PAD.left + slot * (i + 0.5) : xDate(points[i]!.date))
  const bar = Math.min(24, slot - 2)

  const pick = (e: PointerEvent) => {
    const px = e.clientX - svg.current!.getBoundingClientRect().left
    setAt(points.reduce((best, _, i) => (Math.abs(x(i) - px) < Math.abs(x(best) - px) ? i : best), 0))
  }
  const keys = (e: KeyboardEvent) => {
    const move = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!move) return
    e.preventDefault()
    setAt(Math.min(points.length - 1, Math.max(0, (at ?? points.length - 1) + move)))
  }
  const chosen = at !== null && at < points.length ? at : null
  const last = points.at(-1)!
  const short = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  return (
    <section class="card chart">
      <header><h2>{title}</h2><b>{last.value} {unit}{latest && <small> {latest}</small>}</b></header>
      <output>{chosen !== null && <><strong>{points[chosen]!.value} {unit}</strong> {when(points[chosen]!.date)}</>}</output>
      <svg ref={svg} tabIndex={0} role="img" aria-label={`${title}, from ${points[0]!.value} to ${last.value} ${unit}. Use the arrow keys to read each value.`}
        onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(null)} onKeyDown={keys}>
        {marks.map((m) => (
          <g key={m}><line x1={PAD.left} x2={width - PAD.right} y1={y(m)} y2={y(m)} /><text x={PAD.left - 8} y={y(m) + 4} text-anchor="end">{m}</text></g>
        ))}
        {goal && <line class="goal" x1={PAD.left} x2={width - PAD.right} y1={y(goal.value)} y2={y(goal.value)} />}
        {chosen !== null && kind === 'line' && <line class="mark" x1={x(chosen)} x2={x(chosen)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {kind === 'bar' ? points.map((p, i) => {
          const h = y(0) - y(p.value)
          const r = Math.min(4, h)
          const left = x(i) - bar / 2
          return h > 0 && <path key={p.date} class="bar" opacity={chosen === null || chosen === i ? 1 : 0.45}
            d={`M${left},${y(0)}v${r - h}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`} />
        }) : (
          <>
            {raw.map((p, i) => <circle key={i} class="raw" cx={xDate(p.date)} cy={y(p.value)} r={2.5} />)}
            <path d={points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('')} />
            <circle cx={x(chosen ?? points.length - 1)} cy={y(points[chosen ?? points.length - 1]!.value)} r={5} />
          </>
        )}
        <text x={PAD.left} y={HEIGHT - 4}>{short(points[0]!.date)}</text>
        {points.length > 1 && <text x={width - PAD.right} y={HEIGHT - 4} text-anchor="end">{short(last.date)}</text>}
      </svg>
      {goal && <p><small>Dashed line: {goal.name}, {goal.value} {unit}.</small></p>}
      <details>
        <summary>Show as a table</summary>
        <table>
          <thead><tr><th>Date</th><th>{unit}</th></tr></thead>
          <tbody>{[...points].reverse().map((p) => <tr key={p.date}><td>{when(p.date)}</td><td>{p.value}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  )
}
