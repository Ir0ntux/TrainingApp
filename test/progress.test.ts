import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextSession } from '../shared/program.ts'
import { answerReview, blockToReview, reviewBlock } from '../shared/review.ts'
import { estimatedMax, liftTrend, sevenDay, trackedLifts, weekOf, weekly } from '../shared/stats.ts'
import { parseCycle, parseWorkout } from '../server/validate.ts'
import type { SetLog } from '../shared/types.ts'
import { sample } from './sample.ts'

const START = '2027-01-04' // A Monday
const AFTER = '2027-02-01' // The Monday after block 1
const ids = (s: ReturnType<typeof sample>) => {
  const due = blockToReview(s.cycle, s.workouts, AFTER)!
  return reviewBlock(s.cycle, due.block, s).suggestions.map((x) => x.id)
}

test('weeks start on Monday and estimated max counts reps in reserve', () => {
  assert.equal(weekOf('2027-01-04'), '2027-01-04')
  assert.equal(weekOf('2027-01-10'), '2027-01-04')
  const set = { weight: 200, reps: 8, rir: 2 } as SetLog
  assert.equal(Math.round(estimatedMax(set)!), 267)
  assert.equal(estimatedMax({ ...set, reps: 20 }), null)
})

test('a whole cycle adds up week by week', () => {
  const s = sample({ start: START, blocks: 3 })
  const weeks = weekly(s.workouts, s.sets, [s.cycle], '2027-03-28')
  assert.equal(weeks.length, 12)
  assert.ok(weeks.every((w) => w.sessions === 5), 'walks are not counted as sessions')
  assert.deepEqual(weeks.map((w) => w.cardio), s.cycle.blocks.flatMap((b) => b.weeks.map((w) => w.cardio)))
  const trend = liftTrend('trap-deadlift', s.workouts, s.sets)
  assert.equal(trend.length, 12)
  assert.ok(trend.at(-1)!.value > trend[0]!.value)
  assert.ok(trackedLifts(s.workouts, s.sets).includes('log-press'))
  assert.equal(nextSession(s.cycle.blocks, s.workouts), null)
  assert.equal(blockToReview(s.cycle, s.workouts, '2027-03-29'), null)
  parseCycle(JSON.parse(JSON.stringify(s.cycle)))
  for (const w of s.workouts) parseWorkout(JSON.parse(JSON.stringify(w)))
})

test('averages use the seven days up to each reading', () => {
  const day = (d: number, value: number) => ({ date: `2027-01-${String(d).padStart(2, '0')}`, value })
  assert.deepEqual(sevenDay([day(1, 200), day(7, 198), day(8, 196)]).map((p) => p.value), [200, 199, 197])
})

test('the review offers changes only when the logs call for them', () => {
  assert.deepEqual(ids(sample({ start: START })), [], 'on track')
  assert.deepEqual(ids(sample({ start: START, attend: 0.6 })), ['attendance'])
  assert.ok(ids(sample({ start: START, rir: 0 })).includes('fatigue'))
  assert.ok(ids(sample({ start: START, effort: 5 })).includes('room'))
  assert.ok(ids(sample({ start: START, gain: 0 })).includes('stall-trap-deadlift'))
  assert.ok(ids(sample({ start: START, loss: 0 })).includes('weight'))
})

test('accepted changes go into the next block, once, with their reasons', () => {
  const s = sample({ start: START, gain: 0, loss: 0 })
  const { block, next } = blockToReview(s.cycle, s.workouts, AFTER)!
  const { suggestions } = reviewBlock(s.cycle, block, s)
  const after = answerReview(s.cycle, block, next, suggestions, 5)
  assert.equal(after.changes.length, suggestions.length)
  assert.deepEqual(after.blocks[0], s.cycle.blocks[0])
  assert.deepEqual(after.blocks[2], s.cycle.blocks[2])
  assert.ok(!after.blocks[1]!.days.some((d) => d.items.some((i) => i.ex === 'trap-deadlift')))
  assert.equal(after.blocks[1]!.weeks[0]!.cardio, next.weeks[0]!.cardio! + 20)
  assert.equal(blockToReview(after, s.workouts, AFTER), null)
  parseCycle(JSON.parse(JSON.stringify(after)))
})

test('a walk logged early does not move the program or hide the review', () => {
  const s = sample({ start: START })
  const next = s.cycle.blocks[1]!
  const walk = { ...s.workouts.find((w) => w.day === 'extra')!, id: 'walk', block: next.id, week: 2, startedAt: Date.parse('2027-02-02') }
  const all = [...s.workouts, walk]
  assert.deepEqual(nextSession(s.cycle.blocks, all), { block: next.id, week: 1, day: next.days[0]!.id })
  assert.ok(blockToReview(s.cycle, all, AFTER))
})

test('a block with missed sessions is reviewed once its last week has passed', () => {
  const s = sample({ start: START, attend: 0.6 })
  assert.equal(blockToReview(s.cycle, s.workouts, '2027-01-31'), null)
  assert.ok(blockToReview(s.cycle, s.workouts, AFTER))
})
