import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCycle } from '../server/validate.ts'
import { DEFAULT_SETTINGS, EQUIPMENT, getExercise } from '../shared/exercises.ts'
import { PROGRAMS, STARTER_WEEK, generateBlocks, trainingDays, weekFrom } from '../shared/generate.ts'
import { calendar, estimateMinutes, inOrder, itemMinutes, nextSession } from '../shared/program.ts'
import { advise, stepWeight } from '../shared/progress.ts'
import { QUICK_TIMES, quickPlan, quickTypes } from '../shared/quick.ts'
import { blockToReview } from '../shared/review.ts'
import { warmUp } from '../shared/warmup.ts'
import type { Block, DayType, Inputs, ProgramType, Workout } from '../shared/types.ts'

const FULL = EQUIPMENT.map((e) => e.id)
const GYMS = [FULL, FULL.filter((e) => e !== 'throwing' && e !== 'kbpair'), ['kettlebells'], ['kettlebells', 'kbpair', 'pullup', 'nordic'], ['dumbbells', 'bench', 'bands'], []]
const WEEKS: DayType[][] = [
  ...Object.values(STARTER_WEEK),
  ['lower', 'off', 'arms', 'upper', 'off', 'golf', 'cardio'],
  ['kettlebell', 'kettlebell', 'kettlebell', 'kettlebell', 'kettlebell', 'kettlebell', 'kettlebell'],
  ['lower', 'lower', 'lower', 'arms', 'arms', 'arms', 'off'],
  ['bodyweight', 'bodyweight', 'bodyweight', 'golf', 'golf', 'golf', 'full'],
]
const answers = (program: ProgramType, week: DayType[], more: Partial<Inputs> = {}): Inputs =>
  ({ goals: ['health', 'weight'], program, week, days: trainingDays(week), minutes: 45, returning: true, ...more })
const names = (b: Block) => b.days.flatMap((d) => d.items.map((i) => i.ex))

test('every program type and week gives sessions this gym can do, in the time set', () => {
  for (const { id } of PROGRAMS) for (const week of WEEKS) for (const gym of GYMS) for (const minutes of [30, 45, 75]) for (const liftOnly of [true, false]) {
    const inputs = answers(id, week, { minutes, liftOnly })
    const at = JSON.stringify({ id, week, gym, minutes, liftOnly })
    const blocks = generateBlocks('cycle', inputs, gym)
    for (const b of blocks) {
      assert.deepEqual(b.days.map((d) => d.weekday), week.flatMap((t, i) => (t === 'off' ? [] : [i])))
      assert.equal(new Set(b.days.map((d) => d.name)).size, b.days.length, `${at} names`)
      for (const d of b.days) {
        assert.ok(d.items.length >= 3, `${at} ${d.name}`)
        assert.equal(new Set(d.items.map((i) => i.ex)).size, d.items.length, `${at} repeats in ${d.name}`)
        for (const w of [1, 2, 4]) assert.ok(estimateMinutes(b, d, w) <= minutes, `${at} ${d.name} ${estimateMinutes(b, d, w)}`)
        for (const i of d.items) assert.ok(getExercise(i.ex).needs.every((n) => gym.includes(n)), `${at} ${i.ex}`)
      }
    }
    parseCycle(JSON.parse(JSON.stringify({ id: 'c', createdAt: 1, inputs, blocks, changes: [], deleted: false, updatedAt: 1 })))
  }
})

test('each program type puts its own lifts first', () => {
  const mains = (program: ProgramType, week = STARTER_WEEK[program]) =>
    generateBlocks('c', answers(program, week, { liftOnly: true }), FULL).flatMap((b) => b.days.flatMap((d) => d.items.filter((i) => i.rir && i.rest >= 90).map((i) => i.ex)))
  for (const lift of ['back-squat', 'bench', 'deadlift']) assert.ok(mains('powerlifting').includes(lift), lift)
  const golf = generateBlocks('c', answers('golf', STARTER_WEEK.golf), FULL.filter((e) => e !== 'throwing')).flatMap(names)
  for (const ex of ['cable-turn', 'open-book', 'cable-lift']) assert.ok(golf.includes(ex), ex)
  for (const week of WEEKS) {
    const used = generateBlocks('c', answers('kettlebell', week), FULL).flatMap(names).flatMap((ex) => getExercise(ex).needs)
    for (const n of ['barbell', 'trapbar', 'dumbbells', 'cable', 'bench']) assert.ok(!used.includes(n), n)
  }
})

test('three kettlebell days cover the kettlebell lifts, and each day is different', () => {
  const week: DayType[] = ['off', 'kettlebell', 'off', 'kettlebell', 'off', 'kettlebell', 'off']
  const blocks = generateBlocks('c', answers('kettlebell', week, { liftOnly: true }), FULL)
  const all = blocks.flatMap(names)
  for (const ex of ['kb-swing', 'kb-snatch', 'kb-clean', 'kb-halo', 'kb-clean-press', 'kb-get-up']) assert.ok(all.includes(ex), ex)
  for (const b of blocks) assert.equal(new Set(b.days.map((d) => d.items.find((i) => i.rir)!.ex)).size, 3)
})

test('carries stay out when they are avoided', () => {
  for (const { id } of PROGRAMS) for (const week of WEEKS) {
    const items = generateBlocks('c', answers(id, week, { avoid: ['Carry'] }), FULL).flatMap(names)
    assert.ok(!items.some((ex) => getExercise(ex).pattern === 'Carry'))
  }
})

test('an older program suggests the same kind of week', () => {
  const inputs: Inputs = { goals: ['health'], days: 5, minutes: 45, returning: true, liftOnly: true, armDays: 2 }
  assert.deepEqual(weekFrom(inputs), ['off', 'upper', 'lower', 'arms', 'full', 'arms', 'off'])
  assert.equal(generateBlocks('c', inputs, FULL)[0]!.days[0]!.weekday, undefined)
})

// 2027-01-03 is a Sunday.
const WEEK: DayType[] = ['lower', 'off', 'arms', 'off', 'upper', 'off', 'off']
const blocks = generateBlocks('c', answers('general', WEEK), FULL)
const logged = (...list: [date: string, week: number, day: number, kind?: string][]): Workout[] => list.map(([date, week, day, kind]) => ({
  id: `${date}-${day}-${kind}`, block: blocks[0]!.id, week, day: kind ?? blocks[0]!.days[day]!.id, date, startedAt: Date.parse(date), finishedAt: 1,
  effort: null, notes: '', swaps: {}, plan: null, deleted: false, updatedAt: 1,
}))
const next = (today: string, ...list: Parameters<typeof logged>) => {
  const n = nextSession(blocks, logged(...list), today)
  return n && [blocks.findIndex((b) => b.id === n.block), n.week, blocks.find((b) => b.id === n.block)!.days.findIndex((d) => d.id === n.day)]
}

test('the next session follows the days of the week', () => {
  assert.deepEqual(next('2027-01-03'), [0, 1, 0], 'starts on its day')
  assert.deepEqual(next('2027-01-05'), [0, 1, 1], 'a start on Tuesday begins with Tuesday')
  assert.deepEqual(next('2027-01-04', ['2027-01-03', 1, 0]), [0, 1, 1], 'day off looks ahead')
  assert.deepEqual(next('2027-01-08', ['2027-01-03', 1, 0], ['2027-01-07', 1, 2]), [0, 1, 1], 'a missed day can be made up')
  assert.deepEqual(next('2027-01-10', ['2027-01-03', 1, 0], ['2027-01-07', 1, 2]), [0, 2, 0], 'then it is dropped')
  assert.deepEqual(next('2027-01-10', ['2027-01-04', 1, 0], ['2027-01-07', 1, 2]), [0, 2, 0], 'done a day late')
  assert.deepEqual(next('2027-01-10', ['2027-01-09', 2, 0]), [0, 2, 1], 'done a day early')
  assert.deepEqual(next('2027-01-31', ['2027-01-24', 4, 0]), [1, 1, 0], 'into the next block')
  assert.deepEqual(next('2027-01-03', ['2027-01-03', 1, 0, 'quick']), [0, 1, 0], 'a quick session is extra')
})

test('quick sessions fit the time, suit the gym and change from one to the next', () => {
  for (const gym of GYMS) for (const block of [0, 1, 2]) for (const { id } of quickTypes(gym)) for (const minutes of QUICK_TIMES) {
    const plan = quickPlan(id, minutes, undefined, block, gym, [])
    const at = `${id} ${minutes} ${gym}`
    assert.ok(plan.items.length >= 2, at)
    assert.ok(itemMinutes(plan.items) <= minutes, `${at}: ${itemMinutes(plan.items)}`)
    for (const i of plan.items) assert.ok(getExercise(i.ex).needs.every((n) => gym.includes(n)), at)
  }
  assert.ok(!quickTypes([]).some((t) => t.id === 'kettlebell'))
  const first = quickPlan('kettlebell', 30, undefined, 0, FULL, [])
  const ex = first.items.find((i) => i.rir)!.ex
  const set = { id: 's', workout: 'w', item: 'i', ex, n: 1, weight: 35, reps: 3, seconds: null, rir: 3, deleted: false, updatedAt: 5 }
  assert.notEqual(quickPlan('kettlebell', 30, undefined, 0, FULL, [set]).name, first.name)
})

test('warm-ups name drills with a dose, and suit the session', () => {
  const drills = (type: DayType, gym = FULL) => {
    const d = generateBlocks('c', answers('general', [type, type, 'off', 'off', 'off', 'off', 'off']), gym)[0]!.days[0]!
    return warmUp(d.items[0]!, d.items, gym)
  }
  const arms = drills('arms').map((d) => d.name)
  for (const n of ['Shoulder circles', 'Band pull-aparts', 'Face-down Y, T, W and A raises']) assert.ok(arms.includes(n), n)
  assert.ok(!drills('arms', []).some((d) => d.name.startsWith('Band')))
  assert.ok(drills('lower').some((d) => d.name === 'Glute bridges'))
  for (const t of ['lower', 'upper', 'full', 'kettlebell', 'golf'] as const) for (const d of drills(t)) assert.match(d.dose, /\d/)
})

test('kettlebell steps use the bells owned, and only pairs for double lifts', () => {
  const g = { ...DEFAULT_SETTINGS, kettlebells: [18, 35, 44, 53, 70], kettlebellPairs: [44] }
  assert.equal(stepWeight(35, 1, getExercise('kb-press'), g), 44)
  assert.equal(stepWeight(44, 1, getExercise('kb-front-squat'), g), 44)
  assert.equal(stepWeight(null, 1, getExercise('kb-front-squat'), g), 44)
})

test('kettlebell weights come from barbell maxes, then step up once reps run out', () => {
  const g = { ...DEFAULT_SETTINGS, kettlebells: [18, 35, 44, 53, 70], kettlebellPairs: [44] }
  const press = { id: 'i', ex: 'kb-press', sets: 3, lo: 6, hi: 8, rir: [2, 3] as [number, number], rest: 120 }
  const today = { at: 8 * 86400000, lighter: false, maxes: { ohp: { weight: 155, reps: 1, at: 1 } } }
  assert.equal(advise(press, getExercise('kb-press'), [], g, today).weight, 35)
  const past = (reps: number) => [{ at: 86400000, sets: [{ id: 's', workout: 'w', item: 'i', ex: 'kb-press', n: 1, weight: 35, reps, seconds: null, rir: 2, deleted: false, updatedAt: 1 }] }]
  assert.deepEqual([advise(press, getExercise('kb-press'), past(8), g, today)].map((a) => [a.weight, a.reps]), [[35, 9]])
  assert.equal(advise(press, getExercise('kb-press'), past(13), g, today).weight, 44)
})

test('with a start date, week 1 begins on it and weeks run from it', () => {
  // The sessions are on Sunday, Tuesday and Thursday.
  const from = (start: string) => (today: string, ...list: Parameters<typeof logged>) => {
    const n = nextSession(blocks, logged(...list), today, start)
    return n && [blocks.findIndex((b) => b.id === n.block), n.week, blocks.find((b) => b.id === n.block)!.days.findIndex((d) => d.id === n.day)]
  }
  const sunday = from('2027-01-03')
  assert.deepEqual(sunday('2027-01-01'), [0, 1, 0], 'made on Friday, starts on Sunday')
  assert.deepEqual(sunday('2027-01-03'), [0, 1, 0])
  assert.deepEqual(sunday('2027-01-03', ['2027-01-01', 1, 2]), [0, 1, 0], 'a session before the start does not use up week 1')
  assert.deepEqual(sunday('2027-01-06', ['2027-01-03', 1, 0]), [0, 1, 2])
  assert.deepEqual(sunday('2027-01-08', ['2027-01-03', 1, 0], ['2027-01-07', 1, 2]), [0, 1, 1], 'a missed day can be made up')
  assert.deepEqual(sunday('2027-01-10', ['2027-01-05', 1, 1]), [0, 2, 0], 'a new week begins on Sunday even if the last one began late')
  assert.deepEqual(sunday('2027-01-10', ['2027-01-09', 2, 0]), [0, 2, 1], 'done a day early')
  assert.deepEqual(sunday('2027-02-01', ['2027-01-05', 1, 1]), [0, 2, 1], 'after weeks away it picks up where it was')
  const wednesday = from('2027-01-06')
  assert.deepEqual(wednesday('2027-01-02'), [0, 1, 2], 'a Wednesday start begins with Thursday')
  assert.deepEqual(wednesday('2027-01-08', ['2027-01-07', 1, 2]), [0, 1, 0], 'then Sunday, in the same week')
  assert.deepEqual(wednesday('2027-01-14', ['2027-01-07', 1, 2], ['2027-01-10', 1, 0]), [0, 2, 2])
  assert.deepEqual(inOrder(blocks[0]!.days, '2027-01-06').map((d) => d.weekday), [4, 0, 2])
})

test('a block is not called over on the Monday after a Sunday session', () => {
  const cycle = { id: 'c', createdAt: 1, inputs: answers('general', WEEK), blocks, changes: [], deleted: false, updatedAt: 1 }
  const list = logged(['2027-01-24', 4, 0])
  assert.equal(blockToReview({ ...cycle, start: '2027-01-03' }, list, '2027-01-25'), null)
  assert.ok(blockToReview({ ...cycle, start: '2027-01-03' }, list, '2027-01-31'))
  const sent = JSON.parse(JSON.stringify({ ...cycle, start: '2027-01-03' }))
  assert.equal(parseCycle(sent).start, '2027-01-03')
  assert.ok(!('start' in parseCycle({ ...sent, start: undefined })))
})

test('every session of a cycle has a date, and the dates follow what was trained', () => {
  const on = (today: string, week: number, day: number, list: Workout[] = [], block = 0) =>
    calendar(blocks, list, today, '2027-01-03').dateOf(blocks[block]!.id, week, blocks[block]!.days[day]!)
  assert.equal(on('2027-01-01', 1, 0), '2027-01-03')
  assert.equal(on('2027-01-01', 2, 1), '2027-01-12')
  assert.equal(on('2027-01-01', 1, 0, [], 1), '2027-01-31', 'second block')
  assert.equal(on('2027-01-01', 4, 2, [], 2), '2027-03-25', 'last session of week 12')
  const first = logged(['2027-01-04', 1, 0], ['2027-01-05', 1, 1])
  assert.equal(on('2027-01-08', 1, 0, first), '2027-01-04', 'the day it was really done')
  assert.equal(on('2027-01-08', 1, 2, first), '2027-01-07', 'missed')
  assert.equal(on('2027-01-08', 2, 0, first), '2027-01-10')
  assert.equal(on('2027-01-25', 2, 0, first), '2027-01-24', 'weeks away push the rest back')
  const whole = logged(['2027-01-03', 1, 0], ['2027-01-05', 1, 1], ['2027-01-07', 1, 2])
  assert.equal(on('2027-01-07', 2, 0, whole), '2027-01-10')
  assert.equal(on('2027-01-07', 1, 2, logged(['2027-01-12', 2, 1])), null, 'a week passed over has no date')
  // A week finished early leads to the first day of the next one.
  assert.equal(nextSession(blocks, whole, '2027-01-08', '2027-01-03')!.day, blocks[0]!.days[0]!.id)
  // Across the change to summer time.
  assert.equal(on('2027-03-13', 3, 0, [], 2), calendar(blocks, [], '2027-03-13', '2027-01-03').weekStart(blocks[2]!.id, 3))
})
