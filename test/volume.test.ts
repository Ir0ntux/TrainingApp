import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCycle } from '../server/validate.ts'
import { itemMinutes } from '../shared/program.ts'
import type { Block, Workout } from '../shared/types.ts'
import { answerVolume, plannedEffort, volumeChanges } from '../shared/volume.ts'
import { sample } from './sample.ts'

const total = (b: Block) => b.days.flatMap((d) => d.items).reduce((n, i) => n + i.sets, 0)
/** Sample training up to the end of a week, with one RPE for the last session of each day. */
const until = (block: number, week: number, effort: number) => {
  const s = sample({ start: '2027-01-04', blocks: block + 1 })
  const last = s.cycle.blocks[block]!
  const workouts = s.workouts.filter((w) => w.block !== last.id || w.week <= week).map((w): Workout => (w.block === last.id && w.week === week && w.day !== 'extra' ? { ...w, effort } : w))
  return { ...s, workouts, last }
}

test('sessions at the planned effort change nothing', () => {
  const s = until(1, 2, 7)
  assert.deepEqual(plannedEffort(s.last.days[0]!.items), [7, 8])
  assert.deepEqual(volumeChanges(s.cycle, s.workouts, s.sets), [])
  assert.deepEqual(volumeChanges(s.cycle, until(1, 2, 8).workouts, s.sets), [])
})

test('a hard session takes sets off that day only, and harder takes more', () => {
  const hard = until(1, 2, 9)
  const offers = volumeChanges(hard.cycle, hard.workouts, hard.sets)
  assert.equal(offers.length, 5)
  const [first] = offers
  const day = (b: Block) => b.days.findIndex((d) => d.name === first!.day)
  const after = first!.cycle.blocks[1]!
  assert.ok(total(after) < total(hard.last))
  after.days.forEach((d, i) => { if (i !== day(hard.last)) assert.deepEqual(d, hard.last.days[i]) })
  assert.match(first!.change, /^One set fewer/)
  const ten = until(1, 2, 10)
  assert.ok(total(volumeChanges(ten.cycle, ten.workouts, ten.sets)[0]!.cycle.blocks[1]!) < total(after))
})

test('an easy full session offers a set where it fits the time', () => {
  const s = until(1, 2, 5)
  const offers = volumeChanges(s.cycle, s.workouts, s.sets)
  assert.ok(offers.length > 0)
  for (const o of offers) {
    assert.match(o.change, /^One more set/)
    assert.ok(itemMinutes(o.cycle.blocks[1]!.days.find((d) => d.name === o.day)!.items) <= 45)
  }
})

test('light weeks, cut sessions and missing RPE never add work', () => {
  const light = until(0, 1, 3)
  assert.deepEqual(volumeChanges(light.cycle, light.workouts, light.sets), [])
  const s = until(1, 2, 4)
  const edit = (f: (w: Workout) => Workout) => s.workouts.map(f)
  assert.deepEqual(volumeChanges(s.cycle, edit((w) => ({ ...w, plan: w.plan && { ...w.plan, minutes: 20 } })), s.sets), [])
  assert.deepEqual(volumeChanges(s.cycle, edit((w) => ({ ...w, effort: null })), s.sets), [])
  assert.deepEqual(volumeChanges(s.cycle, s.workouts, []), [])
})

test('with only a light week left, the change goes into the next block', () => {
  const s = until(0, 3, 9)
  const [offer] = volumeChanges(s.cycle, s.workouts, s.sets)
  assert.match(offer!.change, /^In Build:/)
  assert.deepEqual(offer!.cycle.blocks[0], s.cycle.blocks[0])
  assert.ok(total(offer!.cycle.blocks[1]!) < total(s.cycle.blocks[1]!))
  const end = until(2, 4, 10)
  assert.deepEqual(volumeChanges(end.cycle, end.workouts, end.sets), [], 'nothing after the last block')
})

test('each session is answered once, either way, and answers can be stored', () => {
  const s = until(1, 2, 9)
  const [first, ...rest] = volumeChanges(s.cycle, s.workouts, s.sets)
  for (const cycle of [first!.cycle, answerVolume(s.cycle, first!.workout.id)]) {
    assert.deepEqual(volumeChanges(cycle, s.workouts, s.sets).map((o) => o.day), rest.map((o) => o.day))
    const stored = parseCycle(JSON.parse(JSON.stringify(cycle)))
    assert.deepEqual(stored.answered, [first!.workout.id])
  }
  assert.equal(first!.cycle.changes.length, 1)
})
