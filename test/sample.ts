import { EQUIPMENT, getExercise } from '../shared/exercises.ts'
import { generateBlocks } from '../shared/generate.ts'
import { EXTRA, planFor } from '../shared/program.ts'
import type { CheckIn, Cycle, Inputs, SetLog, Workout } from '../shared/types.ts'

const DAY = 86400000
const iso = (at: number) => new Date(at).toISOString().slice(0, 10)

interface Options {
  /** Monday the first session falls in the week of, YYYY-MM-DD. */
  start: string
  /** Blocks to fill with logs. */
  blocks?: number
  inputs?: Partial<Inputs>
  /** Weight added to every lift each week, as a share. */
  gain?: number
  rir?: number
  effort?: number
  /** Share of sessions trained, 0 to 1. */
  attend?: number
  /** Body weight change per week. */
  loss?: number
}

/** A made-up training history, for tests and screenshots. */
export function sample({ start, blocks: filled = 1, inputs: change, gain = 0.02, rir = 3, effort = 7, attend = 1, loss = 1 }: Options) {
  const inputs: Inputs = { goals: ['health', 'weight'], days: 5, minutes: 45, returning: true, cardio: 'treadmill-walk', cardioGoal: 300, liftOnly: true, armDays: 2, ...change }
  const from = Date.parse(`${start}T17:00:00Z`)
  const id = `sample-${start}`
  const cycle: Cycle = { id, createdAt: from, inputs, blocks: generateBlocks(id, inputs, EQUIPMENT.map((e) => e.id)), changes: [], deleted: false, updatedAt: from }
  const workouts: Workout[] = []
  const sets: SetLog[] = []
  const checkins: CheckIn[] = []
  let week = 0
  for (const block of cycle.blocks.slice(0, filled)) {
    block.weeks.forEach((w, n) => {
      const monday = from + week * 7 * DAY
      block.days.forEach((d, i) => {
        if (i >= Math.round(block.days.length * attend)) return
        const at = monday + i * DAY
        const plan = planFor(block, d, n + 1)
        const workout = `${id}-${block.name.slice(0, 2)}-${n + 1}-${i + 1}`
        workouts.push({ id: workout, block: block.id, week: n + 1, day: d.id, date: iso(at), startedAt: at, finishedAt: at + 2700000, effort, notes: '', swaps: {}, plan, deleted: false, updatedAt: at })
        for (const item of plan.items) {
          const { kind } = getExercise(item.ex)
          const timed = kind === 'time' || kind === 'carry'
          for (let s = 1; s <= item.sets; s++) {
            sets.push({
              id: `${workout}-${item.id.split('-').at(-1)}-${s}`, workout, item: item.id, ex: item.ex, n: s,
              weight: kind === 'load' ? Math.round(100 * (1 + gain * week)) : null, reps: timed ? null : item.lo, seconds: timed ? item.hi : null,
              rir: item.rir ? rir : null, deleted: false, updatedAt: at,
            })
          }
        }
      })
      const sunday = monday + 6 * DAY
      const walk = `${id}-walk-${week}`
      const minutes = w.cardio ?? 0
      workouts.push({ id: walk, block: block.id, week: n + 1, day: EXTRA, date: iso(sunday), startedAt: sunday, finishedAt: sunday, effort: null, notes: '', swaps: {}, deleted: false, updatedAt: sunday,
        plan: { name: 'Cardio', type: 'Condition', items: [{ id: EXTRA, ex: 'treadmill-walk', sets: 1, lo: minutes * 60, hi: minutes * 60, rest: 0, fixed: true }] } })
      sets.push({ id: `${walk}-1`, workout: walk, item: EXTRA, ex: 'treadmill-walk', n: 1, weight: null, reps: null, seconds: minutes * 60, rir: null, deleted: false, updatedAt: sunday })
      for (const d of [0, 3]) {
        const at = monday + d * DAY
        checkins.push({ id: `${id}-check-${week}-${d}`, date: iso(at), weight: 200 - loss * week + (d ? 0.6 : 0), waist: d || n ? null : 38, speed: null, toes: d || n ? null : week / 4, turn: null, deleted: false, updatedAt: at })
      }
      week++
    })
  }
  return { cycle, workouts, sets, checkins, equipment: EQUIPMENT.map((e) => e.id) }
}
