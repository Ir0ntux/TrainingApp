import assert from 'node:assert/strict'
import { test } from 'node:test'
import { QUICK } from '../shared/program.ts'
import { summarize } from '../shared/summary.ts'
import type { Cycle, SetLog, Workout } from '../shared/types.ts'
import { sample } from './sample.ts'

const START = '2027-01-04' // A Monday
const HOUR = 3600_000
const at = (date: string) => new Date(`${date}T12:00`).getTime()

/** A program of Monday, Wednesday and Friday sessions. */
const program = (id: string, start: string, more: Partial<Cycle> = {}): Cycle => ({
  id, createdAt: at(start) - 2 * HOUR, start, inputs: { goals: ['health'], days: 3, minutes: 45, returning: false }, changes: [], deleted: false, updatedAt: 0,
  blocks: [{ id: `${id}-b`, name: 'One', weeks: [1, 2, 3, 4].map(() => ({ note: '', setChange: 0 })),
    days: [1, 3, 5].map((weekday) => ({ id: `d${weekday}`, name: 'Lift', type: 'Lift', aim: '', items: [], weekday })) }],
  ...more,
})
const workout = (date: string, more: Partial<Workout> = {}): Workout => ({
  id: `w-${date}`, block: 'p-b', week: 1, day: 'd1', date, startedAt: at(date), finishedAt: at(date) + HOUR, effort: null, notes: '', swaps: {}, plan: null, deleted: false, updatedAt: 0, ...more,
})
const set = (date: string, n: number, more: Partial<SetLog> = {}): SetLog => ({
  id: `${date}-${n}`, workout: `w-${date}`, item: 'i', ex: 'bench', n, weight: 100, reps: 10, seconds: null, rir: null, deleted: false, updatedAt: 0, ...more,
})

test('an empty app has nothing to average', () => {
  const s = summarize('all', [], [], [], START)
  assert.deepEqual([s.workouts, s.planned.due, s.minutes, s.weight, s.percent, s.effort, s.lifts.length], [0, 0, null, null, null, null, 0])
})

test('completed workouts are set against the sessions planned up to now', () => {
  const p = program('p', START)
  const days = ['2027-01-04', '2027-01-06', '2027-01-11']
  const ws = days.map((d, i) => workout(d, { day: i === 1 ? 'd3' : 'd1' }))
  const ss = days.map((d) => set(d, 1))
  const due = (today: string, list = ws) => summarize('program', list, ss, [p], today).planned
  assert.deepEqual(due('2027-01-11'), { done: 3, due: 4 }, 'Friday was missed, and today counts once it is done')
  assert.deepEqual(due('2027-01-13'), { done: 3, due: 4 }, "today's session is not missed yet")
  assert.deepEqual(due('2027-01-14'), { done: 3, due: 5 })
  assert.deepEqual(due('2027-06-01'), { done: 3, due: 12 }, 'nothing is due after the program ends')
  assert.deepEqual(summarize('recent', ws, ss, [p], '2027-02-03').planned, { done: 1, due: 10 }, 'only the last 28 days')
})

test('a program starting on another weekday, or in the future, is counted from its start', () => {
  assert.equal(summarize('program', [], [], [program('p', '2027-01-07')], '2027-01-12').planned.due, 2)
  assert.equal(summarize('program', [], [], [program('p', '2027-01-20')], '2027-01-12').planned.due, 0)
})

test('a replaced program stops counting on the day it was replaced', () => {
  const old = program('p', START)
  const next = program('q', '2027-01-18', { createdAt: at('2027-01-08') })
  const ws = [workout('2027-01-04')]
  const ss = [set('2027-01-04', 1)]
  assert.deepEqual(summarize('all', ws, ss, [old, next], '2027-01-19').planned, { done: 1, due: 3 })
  assert.deepEqual(summarize('program', ws, ss, [old, next], '2027-01-19').planned, { done: 0, due: 1 })
})

test('a session left open overnight stays out of the average time', () => {
  const [a, b, c] = ['2027-01-04', '2027-01-06', '2027-01-08']
  const ws = [workout(a), workout(b, { finishedAt: at(b) + HOUR / 2 }), workout(c, { finishedAt: at(c) + 11 * HOUR })]
  const s = summarize('all', ws, [a, b, c].map((d) => set(d, 1)), [program('p', START)], c)
  assert.deepEqual([s.workouts, s.minutes, s.timed, s.untimed], [3, 45, 2, 1])
})

test('open, empty, deleted and quick sessions are told apart', () => {
  const ws = [
    workout('2027-01-04', { effort: 8 }), workout('2027-01-05', { day: QUICK }), workout('2027-01-06', { finishedAt: null }),
    workout('2027-01-07'), workout('2027-01-08', { deleted: true }),
  ]
  const ss = ['04', '05', '06', '08'].map((d) => set(`2027-01-${d}`, 1))
  const s = summarize('all', ws, ss, [program('p', START)], '2027-01-08')
  assert.deepEqual([s.workouts, s.planned.done, s.quick, s.open, s.effort, s.rated], [2, 1, 1, 1, 8, 1])
})

test('reps, weight and percent of max average over sets', () => {
  const d = '2027-01-04'
  const maxes = { bench: { weight: 200, reps: 1, at: at(d) - HOUR } }
  const ss = [set(d, 1), set(d, 2, { weight: 150, reps: 4 }), set(d, 3, { ex: 'push-up', weight: null, reps: 16 }), set(d, 4, { ex: 'box-jump', weight: null, reps: 3 }), set(d, 5, { deleted: true, weight: 999 })]
  const s = summarize('all', [workout(d)], ss, [program('p', START, { maxes })], d)
  assert.deepEqual([s.repsPerSet, s.repsPerWorkout, s.weight, s.percent], [10, 30, 125, 62.5])
  assert.deepEqual(s.lifts, [{ ex: 'bench', sets: 2, weight: 125, reps: 7, percent: 62.5 }])
})

test('without an entered max the best estimate so far is used, and later progress leaves it alone', () => {
  const [a, b] = ['2027-01-04', '2027-01-06']
  const first = summarize('all', [workout(a)], [set(a, 1)], [program('p', START)], a)
  assert.equal(Math.round(first.percent!), 71) // 10 reps with 2 assumed left
  const both = summarize('all', [workout(a), workout(b)], [set(a, 1), set(b, 1, { weight: 200 })], [program('p', START)], b)
  assert.equal(Math.round(both.percent!), 71)
  const old = { bench: { weight: 400, reps: 1, at: 0, old: true } }
  assert.equal(Math.round(summarize('all', [workout(a)], [set(a, 1)], [program('p', START, { maxes: old })], a).percent!), 71)
})

test('a program without weekdays is due week by week, and walks are not workouts', () => {
  const s = sample({ start: START })
  for (const b of s.cycle.blocks) for (const d of b.days) delete d.weekday
  const end = summarize('program', s.workouts, s.sets, [s.cycle], '2027-02-01')
  assert.deepEqual([end.workouts, end.planned.due, end.minutes, end.effort], [20, 20, 45, 7])
  assert.equal(summarize('program', s.workouts, s.sets, [s.cycle], '2027-02-08').planned.due, 25)
  const missed = sample({ start: START, attend: 0.8 })
  for (const b of missed.cycle.blocks) for (const d of b.days) delete d.weekday
  const sunday = [...missed.workouts, { ...missed.workouts[0]!, id: 'late', week: 4, date: '2027-01-31' }]
  const late = { ...missed.sets[0]!, id: 'late-1', workout: 'late' }
  assert.deepEqual(summarize('program', sunday, [...missed.sets, late], [missed.cycle], '2027-01-31').planned, { done: 17, due: 20 })
  assert.deepEqual(summarize('program', missed.workouts, missed.sets, [missed.cycle], '2027-01-30').planned, { done: 16, due: 19 }, "this week's sessions do not hide earlier misses")
})
