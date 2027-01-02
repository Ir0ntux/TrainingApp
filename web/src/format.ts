import type { Exercise, Item, SetLog } from '../../shared/types.ts'

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`

/** Time since a session began, with hours once there are any. */
export const elapsed = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000))
  return s < 3600 ? clock(s) : `${Math.floor(s / 3600)}:${clock(s % 3600).padStart(5, '0')}`
}

export function localDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const showDate = (iso: string) =>
  new Date(`${iso}T12:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })

/** Month and day, such as Jan 3. */
export const shortDate = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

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

/** randomUUID is missing when the page is opened over plain HTTP. */
export const newId = () =>
  [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Minutes as hours and minutes, such as 1 h 30. */
export const hours = (m: number) =>
  m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
