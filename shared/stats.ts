import { getExercise } from './exercises.ts'
import { EXTRA, planOf } from './program.ts'
import type { CheckIn, Cycle, SetLog, Workout } from './types.ts'

export interface Point { date: string; value: number }

const DAY = 86400000
/** Days since 1970 for a calendar date, so date math never meets a time zone. */
export const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY)
const fromDayNumber = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
/** Monday of the week a date falls in. */
export const weekOf = (iso: string) => { const n = dayNumber(iso); return fromDayNumber(n - ((n + 3) % 7)) }

/** Estimated one-rep max (Epley, counting reps in reserve). Long sets say little about it, so they are left out. */
export function estimatedMax(s: SetLog): number | null {
  if (!s.weight || !s.reps) return null
  const reps = s.reps + (s.rir ?? 2)
  return reps <= 15 ? s.weight * (1 + reps / 30) : null
}

const live = <T extends { deleted: boolean }>(list: T[]) => list.filter((x) => !x.deleted)

/** Best estimated max per session, oldest first. */
export function liftTrend(ex: string, workouts: Workout[], sets: SetLog[]): Point[] {
  const dates = new Map(live(workouts).sort((a, b) => a.startedAt - b.startedAt).map((w) => [w.id, w.date]))
  const best = new Map<string, number>()
  for (const s of live(sets)) {
    const max = s.ex === ex && dates.has(s.workout) ? estimatedMax(s) : null
    if (max !== null) best.set(s.workout, Math.max(max, best.get(s.workout) ?? 0))
  }
  return [...dates].filter(([id]) => best.has(id)).map(([id, date]) => ({ date, value: Math.round(best.get(id)!) }))
}

/** Lifts with at least two sessions, most trained first. */
export function trackedLifts(workouts: Workout[], sets: SetLog[]): string[] {
  const ids = new Set(live(workouts).map((w) => w.id))
  const seen = new Map<string, Set<string>>()
  for (const s of live(sets)) {
    if (!ids.has(s.workout) || getExercise(s.ex).loadOn === undefined || estimatedMax(s) === null) continue
    seen.set(s.ex, (seen.get(s.ex) ?? new Set()).add(s.workout))
  }
  return [...seen].filter(([, w]) => w.size > 1).sort((a, b) => b[1].size - a[1].size).map(([ex]) => ex)
}

/** Cardio minutes logged in one session, counting the easy spells between intervals. */
function cardioIn(w: Workout, done: SetLog[], cycles: Cycle[]): number {
  const rest = new Map(planOf(w, cycles)?.items.map((i) => [i.id, i.rest]))
  return done
    .filter((s) => ['Steady cardio', 'Intervals'].includes(getExercise(s.ex).pattern))
    .reduce((n, s) => n + ((s.seconds ?? 0) + (rest.get(s.item) ?? 0)) / 60, 0)
}
const setsBySession = (sets: SetLog[]) => Map.groupBy(live(sets), (s) => s.workout)

/** Cardio minutes logged toward one program week, in sessions and outside them. */
export function cardioDone(block: string, week: number, workouts: Workout[], sets: SetLog[], cycles: Cycle[]): number {
  const bySession = setsBySession(sets)
  return Math.round(live(workouts)
    .filter((w) => w.block === block && w.week === week)
    .reduce((n, w) => n + cardioIn(w, bySession.get(w.id) ?? [], cycles), 0))
}

/** Sessions and cardio minutes for each of the last `count` weeks, including empty ones. */
export function weekly(workouts: Workout[], sets: SetLog[], cycles: Cycle[], today: string, count = 12) {
  const end = dayNumber(weekOf(today))
  const weeks = Array.from({ length: count }, (_, i) => ({ date: fromDayNumber(end - (count - 1 - i) * 7), sessions: 0, cardio: 0 }))
  const bySession = setsBySession(sets)
  const at = new Map(weeks.map((w) => [w.date, w]))
  for (const w of live(workouts)) {
    const week = at.get(weekOf(w.date))
    const done = bySession.get(w.id)
    if (!week || !done) continue
    if (w.day !== EXTRA) week.sessions++
    week.cardio += cardioIn(w, done, cycles)
  }
  // Weeks before the first session say nothing, so start there.
  const first = weeks.findIndex((w) => w.sessions > 0)
  return weeks.slice(first < 0 ? weeks.length : first).map((w) => ({ ...w, cardio: Math.round(w.cardio) }))
}

export type Measure = 'weight' | 'waist' | 'speed' | 'toes' | 'turn'

export const measured = (key: Measure, checkins: CheckIn[]): Point[] =>
  live(checkins).filter((c) => c[key] !== null).sort((a, b) => a.date.localeCompare(b.date)).map((c) => ({ date: c.date, value: c[key]! }))

/** Average of the readings in the 7 days up to each one. Daily weight swings hide the trend. */
export function sevenDay(points: Point[]): Point[] {
  return points.map((p) => {
    const near = points.filter((q) => { const gap = dayNumber(p.date) - dayNumber(q.date); return gap >= 0 && gap < 7 })
    return { date: p.date, value: Math.round((near.reduce((n, q) => n + q.value, 0) / near.length) * 10) / 10 }
  })
}
