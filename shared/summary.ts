import { getExercise } from './exercises.ts'
import { oneRep } from './maxes.ts'
import { EXTRA, RETURN_BLOCK, currentCycle, isPlanned } from './program.ts'
import { dayNumber, estimatedMax } from './stats.ts'
import type { Block, Cycle, SetLog, Workout } from './types.ts'

/* Totals and averages over completed workouts. */

/** What a summary covers. Recent is the last 28 days. */
export type Period = 'recent' | 'program' | 'all'
const RECENT_DAYS = 28
/** A session open for longer than this was left running, so its time says nothing about the training. */
export const LONGEST_MS = 4 * 3600_000
/** Fast, low-rep work and warm-ups would pull the average reps of the lifts off course. */
const NOT_LIFTING = ['Power', 'Throw', 'Warm-up', 'Mobility']

export interface LiftSummary { ex: string; sets: number; weight: number; reps: number; percent: number | null }
export interface Summary {
  /** Finished workouts with at least one set. Cardio logged on its own is not a workout. */
  workouts: number
  planned: { done: number; due: number }
  quick: number
  /** Workouts with sets that nobody has finished. They count once finished. */
  open: number
  minutes: number | null
  timed: number
  /** Workouts left out of the average time because they were open too long. */
  untimed: number
  repsPerSet: number | null
  repsPerWorkout: number | null
  weight: number | null
  percent: number | null
  effort: number | null
  rated: number
  /** Most trained first. */
  lifts: LiftSummary[]
}

const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null)
const weekday = (day: number) => (day + 4) % 7
const localDay = (at: number) => { const d = new Date(at); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000) }

/** Days on which a program had a session planned, counted from its start, up to the day it was replaced. */
function plannedDays(blocks: Block[], start: number, end: number): number[] {
  return blocks.flatMap((b) => b.weeks.map(() => b)).flatMap((b, week) =>
    // A session with no weekday can be done at any time in its week, so it is due on the last day.
    b.days.map((d) => start + week * 7 + (d.weekday === undefined ? 6 : (d.weekday - weekday(start) + 7) % 7)),
  ).filter((day) => day < end)
}

/** Every program so far, oldest first, with the days its sessions were planned for. */
function schedule(cycles: Cycle[], workouts: Workout[]): { blocks: Block[]; days: number[]; looseFrom: number | null }[] {
  const live = cycles.filter((c) => !c.deleted).sort((a, b) => a.createdAt - b.createdAt)
  const plans: { blocks: Block[]; start?: string }[] = [{ blocks: [RETURN_BLOCK] }, ...live]
  return plans.map(({ blocks, start }, i) => {
    const first = start ?? workouts.filter((w) => isPlanned(w) && blocks.some((b) => b.id === w.block)).map((w) => w.date).sort()[0]
    const next = live[i]
    const loose = blocks.some((b) => b.days.some((d) => d.weekday === undefined))
    return { blocks, days: first ? plannedDays(blocks, dayNumber(first), next ? localDay(next.createdAt) : Infinity) : [], looseFrom: first && loose ? dayNumber(first) : null }
  })
}

/**
 * Share of the lift's max for each set that has one. The max is the one the person entered or the best
 * estimate from sets up to that session, whichever is higher, so later progress leaves old sessions alone.
 */
function percents(workouts: Workout[], sets: SetLog[], cycles: Cycle[]): Map<string, number> {
  const bySession = Map.groupBy(sets, (s) => s.workout)
  const best = new Map<string, number>()
  const out = new Map<string, number>()
  for (const w of [...workouts].sort((a, b) => a.startedAt - b.startedAt)) {
    const mine = bySession.get(w.id) ?? []
    for (const s of mine) best.set(s.ex, Math.max(best.get(s.ex) ?? 0, estimatedMax(s) ?? 0))
    const maxes = (cycles.find((c) => c.blocks.some((b) => b.id === w.block)) ?? currentCycle(cycles))?.maxes ?? {}
    for (const s of mine) {
      const entry = maxes[s.ex]
      // One from before time off is no longer a max to measure against.
      const entered = entry && !entry.old && entry.at <= (w.finishedAt ?? Infinity) ? oneRep(entry) : 0
      const max = Math.max(entered, best.get(s.ex)!)
      if (s.weight && s.reps && max) out.set(s.id, Math.min(100, (s.weight / max) * 100))
    }
  }
  return out
}

export function summarize(period: Period, allWorkouts: Workout[], allSets: SetLog[], cycles: Cycle[], today: string): Summary {
  const live = allWorkouts.filter((w) => !w.deleted)
  const sets = allSets.filter((s) => !s.deleted)
  const now = dayNumber(today)
  const from = period === 'recent' ? now - RECENT_DAYS + 1 : -Infinity
  const programs = schedule(cycles, live)
  const current = programs.at(-1)!
  const covers = (w: Workout) => (period === 'program' ? current.blocks.some((b) => b.id === w.block) : dayNumber(w.date) >= from)

  const logged = new Set(sets.map((s) => s.workout))
  const sessions = live.filter((w) => w.day !== EXTRA && logged.has(w.id) && covers(w))
  const done = sessions.filter((w) => w.finishedAt !== null)
  const planned = done.filter(isPlanned)
  // Today's session is not missed until the day is over.
  const until = planned.some((w) => w.date === today) ? now : now - 1
  // Without weekdays, this week's sessions are not due yet. The ones done must not make up for earlier misses.
  const { looseFrom } = current
  const thisWeek = looseFrom === null ? Infinity : looseFrom + Math.floor((now - looseFrom) / 7) * 7
  const inPeriod = (d: number) => d >= from && d <= until
  const due = planned.filter((w) => dayNumber(w.date) >= thisWeek && current.blocks.some((b) => b.id === w.block)).length
    + (period === 'program' ? [current] : programs).flatMap((p) => (p === current ? p.days.filter((d) => d < thisWeek) : p.days)).filter(inPeriod).length

  const lengths = done.map((w) => w.finishedAt! - w.startedAt).filter((ms) => ms > 0)
  const timed = lengths.filter((ms) => ms <= LONGEST_MS)
  const minutes = mean(timed)

  const ids = new Set(done.map((w) => w.id))
  const lifting = sets.filter((s) => ids.has(s.workout) && s.reps && !NOT_LIFTING.includes(getExercise(s.ex).pattern))
  const loaded = lifting.filter((s) => s.weight)
  const share = percents(live, sets, cycles)
  const percent = (list: SetLog[]) => mean(list.flatMap((s) => share.get(s.id) ?? []))
  const reps = lifting.map((s) => s.reps!)
  const efforts = done.flatMap((w) => w.effort ?? [])

  return {
    workouts: done.length,
    planned: { done: planned.length, due: Math.max(due, planned.length) },
    quick: done.length - planned.length,
    open: sessions.length - done.length,
    minutes: minutes === null ? null : minutes / 60_000,
    timed: timed.length,
    untimed: lengths.length - timed.length,
    repsPerSet: mean(reps),
    repsPerWorkout: reps.length ? reps.reduce((a, b) => a + b, 0) / new Set(lifting.map((s) => s.workout)).size : null,
    weight: mean(loaded.map((s) => s.weight!)),
    percent: percent(loaded),
    effort: mean(efforts),
    rated: efforts.length,
    lifts: [...Map.groupBy(loaded, (s) => s.ex)].map(([ex, list]) => ({
      ex, sets: list.length, weight: mean(list.map((s) => s.weight!))!, reps: mean(list.map((s) => s.reps!))!, percent: percent(list),
    })).sort((a, b) => b.sets - a.sets || b.weight - a.weight),
  }
}
