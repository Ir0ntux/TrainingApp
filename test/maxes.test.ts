import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCycle, parseWorkout } from '../server/validate.ts'
import { DEFAULT_SETTINGS, getExercise } from '../shared/exercises.ts'
import { liftsToEnter, maxFor, oneRep } from '../shared/maxes.ts'
import { advise } from '../shared/progress.ts'
import { changeWeight, setRows } from '../shared/rows.ts'
import type { Item, Max, SetLog } from '../shared/types.ts'
import { sample } from './sample.ts'

const gym = { ...DEFAULT_SETTINGS, dumbbells: [10, 20, 30, 40, 50, 100] }
const item: Item = { id: 'i', ex: 'bench', sets: 3, lo: 8, hi: 10, rir: [2, 3], rest: 120 }
const max = (weight: number, reps = 1, more: Partial<Max> = {}): Max => ({ weight, reps, at: 1000, ...more })
const log = (n: number, weight: number | null, reps = 10, at = 500): SetLog =>
  ({ id: `s${n}-${weight}`, workout: 'w', item: 'i', ex: 'bench', n, weight, reps, seconds: null, rir: null, deleted: false, updatedAt: at })
const first = (ex: string, maxes: Record<string, Max>, past: Parameters<typeof advise>[2] = []) =>
  advise({ ...item, ex }, getExercise(ex), past, gym, { at: 2000, lighter: false, maxes })

test('weights come from the entered max and the planned reps', () => {
  // 10 reps with 3 left is 13 reps: 225 / (1 + 13 / 30) = 157.
  assert.deepEqual([first('bench', { bench: max(225) }).weight, first('bench', { bench: max(225) }).reps], [155, 10])
  assert.equal(Math.round(oneRep(max(185, 6))), 222)
  assert.equal(first('bench', { bench: max(225, 1, { old: true }) }).weight, 130)
  assert.equal(first('bench', { bench: max(50) }).weight, 45, 'never below the empty bar')
  assert.equal(first('bench', {}).weight, null)
})

test('related lifts are estimated, and say so', () => {
  const a = first('swiss-bench', { bench: max(225) })
  assert.equal(a.weight, 145)
  assert.match(a.why, /^Estimated from your bench press max of 225 lb/)
  assert.equal(first('db-bench', { bench: max(225) }).weight, 50, 'a dumbbell that is owned')
  assert.equal(Math.round(maxFor('bench', { 'swiss-bench': max(190) })!.value), 200, 'works from a variation too')
  assert.equal(maxFor('back-squat', { bench: max(225) }), null)
})

test('a logged lift moves on from its own results until a newer max is entered', () => {
  const past = [{ at: 1500, sets: [log(1, 135), log(2, 135), log(3, 135)] }]
  assert.equal(first('bench', { bench: max(225) }, past).weight, 140)
  assert.equal(first('bench', { bench: max(225, 1, { at: 1600 }) }, past).weight, 155)
  assert.equal(first('swiss-bench', { bench: max(225, 1, { at: 1600 }) }, past).weight, 140, 'an estimate never overrides results')
})

test('dropping the weight mid-session sets the next session from the lower weight', () => {
  const past = [{ at: 1500, sets: [log(1, 135, 6), log(2, 125, 9), log(3, 125, 8)] }]
  assert.equal(first('bench', {}, past).weight, 125)
})

test('a weight change carries down to the sets still to come', () => {
  const weights = (i: Item, logs: SetLog[] = [], start: number | null = 135) => setRows(i, start, logs).map((r) => r.weight)
  assert.deepEqual(weights(item), [135, 135, 135])
  assert.deepEqual(weights(changeWeight(item, 2, 145)), [135, 145, 145])
  assert.deepEqual(weights(changeWeight(changeWeight(item, 3, 155), 2, 125)), [135, 125, 125], 'a later change is replaced')
  assert.deepEqual(weights(item, [log(1, 125)]), [125, 125, 125])
  assert.deepEqual(weights(item, [log(1, 135), log(2, 115)]), [135, 115, 115])
  assert.deepEqual(weights(item, [log(1, 95)], null), [95, 95, 95], 'no weight to start from')
  assert.equal(changeWeight(changeWeight(item, 1, 95), 1, null).weights, undefined)
  assert.equal(setRows(item, null, [log(1, 95), log(5, 95)]).length, 5)
  assert.equal(setRows(item, null, [log(1, 95), log(1, 100)]).length, 4, 'both of two phones')
})

test('maxes and changed weights survive being stored', () => {
  const s = sample({ start: '2027-01-04' })
  const cycle = { ...s.cycle, maxes: { bench: max(225), deadlift: max(315, 3, { old: true }) } }
  assert.deepEqual(parseCycle(JSON.parse(JSON.stringify(cycle))), cycle)
  assert.throws(() => parseCycle({ ...cycle, maxes: { bench: max(225, 40) } }))
  const w = { ...s.workouts[0]!, plan: { name: 'A', type: 'Lift' as const, items: [changeWeight(item, 2, 145)] } }
  assert.deepEqual(parseWorkout(JSON.parse(JSON.stringify(w))), w)
  const lifts = liftsToEnter(cycle.blocks)
  for (const id of ['trap-deadlift', 'swiss-bench', 'back-squat', 'bench']) assert.ok(lifts.includes(id), id)
})
