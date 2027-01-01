import type { Exercise, Item, SetLog, Settings } from '../../shared/types.ts'

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const showDate = (iso: string) =>
  new Date(`${iso}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

const range = (lo: number, hi: number) => (lo === hi ? `${lo}` : `${lo}–${hi}`)

export function target(item: Item, ex: Exercise, sets: number): string {
  const timed = ex.kind === 'time' || ex.kind === 'carry'
  const amount = !timed ? range(item.lo, item.hi)
    : item.hi >= 120 ? `${range(item.lo / 60, item.hi / 60)} min` : `${range(item.lo, item.hi)} sec`
  const side = ex.perSide ? ' each side' : ''
  const rir = item.rir && !timed ? `, ${range(...item.rir)} left in reserve` : ''
  return `${sets === 1 && timed ? amount : `${sets} × ${amount}`}${side}${rir}`
}

export function showSet(s: SetLog, unit: string): string {
  const parts = [
    s.weight !== null ? `${s.weight} ${unit}` : '',
    s.reps !== null ? `${s.reps} reps` : '',
    s.seconds !== null ? clock(s.seconds) : '',
  ].filter(Boolean)
  return parts.join(' × ') + (s.rir !== null ? `, ${s.rir === 5 ? '5+' : s.rir} left` : '')
}

/** Next weight up or down that this gym can actually load. */
export function stepWeight(w: number | null, dir: 1 | -1, ex: Exercise, g: Settings): number {
  const round = (n: number) => Math.round(n * 100) / 100
  if (ex.loadOn === 'dumbbell' && g.dumbbells.length) {
    const all = g.dumbbells
    if (w === null) return all[0]!
    return (dir > 0 ? all.find((d) => d > w) : all.findLast((d) => d < w)) ?? w
  }
  const step = ex.loadOn === 'bar' ? g.smallestPlate * 2 : g.stackStep
  if (w === null) return ex.loadOn === 'bar' ? (g.unit === 'kg' ? 20 : 45) : step
  return Math.max(0, round(w + dir * step))
}

/** randomUUID is missing when the page is opened over plain HTTP. */
export const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')
