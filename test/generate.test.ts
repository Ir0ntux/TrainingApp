import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openStore } from '../server/db.ts'
import { parseCycle } from '../server/validate.ts'
import { DEFAULT_SETTINGS, EQUIPMENT, getExercise } from '../shared/exercises.ts'
import { cardioMinutes, cardioRamp, generateBlocks, weekShape } from '../shared/generate.ts'
import { estimateMinutes } from '../shared/program.ts'
import { advise } from '../shared/progress.ts'
import type { Goal, Inputs, Item, SetLog, Settings } from '../shared/types.ts'

const FULL = EQUIPMENT.map((e) => e.id)
const GOAL_SETS: Goal[][] = [
  ['health', 'weight', 'rotation', 'mobility'], ['strength'], ['muscle', 'strength'], ['mobility', 'health'], ['rotation', 'strength', 'health'], ['weight'],
]
const GYMS = [FULL, [], ['dumbbells', 'bench'], ['barbell', 'rack', 'bench', 'pullup'], ['bands', 'medball', 'bike']]

function* everyInput(): Generator<[Inputs, string[]]> {
  for (const goals of GOAL_SETS) for (const days of [2, 3, 4, 5, 6]) for (const minutes of [30, 45, 60, 75, 90])
    for (const returning of [true, false]) for (const gym of GYMS) for (const armDays of [undefined, 0, 2]) yield [{ goals, days, minutes, returning, ...(armDays === undefined ? {} : { liftOnly: true, armDays }) }, gym]
}

test('every mix of goals, days, time and gym gives a program that can be done', () => {
  let count = 0
  for (const [inputs, gym] of everyInput()) {
    const blocks = generateBlocks('cycle', inputs, gym)
    const at = JSON.stringify({ ...inputs, gym })
    assert.equal(blocks.flatMap((b) => b.weeks).length, 12)
    const ids = blocks.flatMap((b) => b.days.flatMap((d) => d.items.map((i) => i.id)))
    assert.equal(new Set(ids).size, ids.length, at)
    for (const b of blocks) {
      assert.equal(b.days.length, inputs.days)
      for (const d of b.days) {
        assert.ok(d.items.length >= 3, `${at} ${d.name}`)
        assert.equal(new Set(d.items.map((i) => i.ex)).size, d.items.length, `${at} repeats in ${d.name}`)
        for (let w = 1; w <= 4; w++) assert.ok(estimateMinutes(b, d, w) <= inputs.minutes, `${at} ${b.name} ${d.name} ${estimateMinutes(b, d, w)}`)
        for (const i of d.items) {
          const ex = getExercise(i.ex)
          assert.ok(ex.needs.every((n) => gym.includes(n)), `${at} ${i.ex}`)
          assert.ok(i.lo <= i.hi && i.sets >= 1)
          const partners = d.items.filter((x) => i.pair && x.pair === i.pair)
          if (i.pair) assert.equal(partners.length, 2, `${at} ${d.name} pair`)
          for (const s of ['rack', 'cable', 'bench', 'barbell']) {
            assert.ok(partners.filter((x) => getExercise(x.ex).needs.includes(s)).length < 2, `${at} ${s}`)
          }
        }
      }
    }
    parseCycle({ id: 'c', createdAt: 1, inputs, blocks, changes: [], deleted: false, updatedAt: 1 })
    count++
  }
  assert.equal(count, 4500)
})

test('the same answers give the same program', () => {
  const inputs: Inputs = { goals: GOAL_SETS[0]!, days: 5, minutes: 60, returning: true }
  assert.deepEqual(generateBlocks('c', inputs, FULL), generateBlocks('c', inputs, FULL))
})

test('with a full gym and 60 minutes, every week trains all the main movements', () => {
  for (const goals of GOAL_SETS) for (const days of [2, 3, 4, 5, 6]) {
    for (const b of generateBlocks('c', { goals, days, minutes: 60, returning: false }, FULL)) {
      const patterns = new Set(b.days.flatMap((d) => d.items.map((i) => getExercise(i.ex).pattern)))
      for (const p of ['Hinge', 'Squat', 'Push', 'Overhead press', 'Row', 'Vertical pull', 'Mobility']) assert.ok(patterns.has(p), `${goals} ${days} days ${b.name}: ${p}`)
    }
  }
})

test('goals change the program', () => {
  const make = (goals: Goal[]) => generateBlocks('c', { goals, days: 5, minutes: 60, returning: false }, FULL)
  const total = (goals: Goal[], f: (b: ReturnType<typeof make>[number]) => number) => make(goals).reduce((n, b) => n + f(b), 0)
  const throws = (b: ReturnType<typeof make>[number]) => b.days.flatMap((d) => d.items).filter((i) => ['scoop-toss', 'shotput-throw'].includes(i.ex)).length
  assert.ok(total(['weight'], cardioMinutes) > total(['strength'], cardioMinutes))
  assert.ok(total(['rotation'], throws) > 0)
  assert.equal(total(['strength'], throws), 0)
  assert.equal(weekShape({ goals: ['strength'], days: 5, minutes: 60, returning: true }, 0).filter((k) => !['easy', 'speed', 'mixed'].includes(k)).length, 3)
  assert.equal(weekShape({ goals: ['strength'], days: 5, minutes: 60, returning: true }, 1).filter((k) => !['easy', 'speed', 'mixed'].includes(k)).length, 4)
})

// Load advice
const gym: Settings = { ...DEFAULT_SETTINGS, dumbbells: [5, 10, 45, 50, 100], equipment: FULL }
const item: Item = { id: 'i', ex: 'trap-deadlift', sets: 2, lo: 6, hi: 8, rir: [2, 3], rest: 150 }
const DAY = 86400000
const past = (...sessions: [weight: number, reps: number, rir: number][][]) =>
  sessions.map((sets, n) => ({
    at: (100 - n * 7) * DAY,
    sets: sets.map(([weight, reps, rir], i): SetLog => ({ id: `${n}${i}`, workout: `w${n}`, item: 'i', ex: 'x', n: i + 1, weight, reps, rir, seconds: null, deleted: false, updatedAt: 1 })),
  }))
const today = { at: 107 * DAY, lighter: false }
const lift = (p: ReturnType<typeof past>, t = today, i = item, ex = 'trap-deadlift') => {
  const { weight, reps } = advise(i, getExercise(ex), p, gym, t)
  return [weight, reps]
}

test('load advice follows the written rules', () => {
  assert.deepEqual(lift([]), [null, null], 'first time')
  assert.deepEqual(lift(past([[200, 8, 2], [200, 8, 2]])), [205, 6], 'top of the range')
  assert.deepEqual(lift(past([[200, 8, 5], [200, 8, 5]])), [210, 6], 'much too easy')
  assert.deepEqual(lift(past([[200, 8, 2], [200, 7, 2]])), [200, 8], 'inside the range')
  assert.deepEqual(lift(past([[200, 5, 1]])), [200, 6], 'missed once')
  assert.deepEqual(lift(past([[200, 5, 1]], [[200, 5, 0]])), [185, 6], 'missed twice')
  assert.deepEqual(lift(past([[200, 8, 2]]), { ...today, lighter: true }), [200, 6], 'lighter week')
  assert.deepEqual(lift(past([[200, 8, 2]]), { ...today, at: 130 * DAY }), [180, 6], 'after a layoff')
  // 200 x 10 with 2 left is about 280 once. 5 reps with 3 left at that strength is about 221.
  assert.deepEqual(lift(past([[200, 10, 2]]), today, { ...item, id: 'other', lo: 3, hi: 5 }), [220, 3], 'new rep range')
})

test('dumbbell advice never crosses a big gap', () => {
  const step = (sets: [number, number, number][]) => lift(past(sets), today, item, 'step-up')
  assert.deepEqual(step([[45, 8, 2]]), [50, 6])
  assert.deepEqual(step([[50, 8, 2]]), [50, 9])
  assert.deepEqual(step([[50, 13, 2]]), [50, 13])
})

test('a database from the first version opens with its sessions intact', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'training-')), 'old.db')
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE workouts (id TEXT PRIMARY KEY, block TEXT NOT NULL, week INTEGER NOT NULL, day TEXT NOT NULL,
      date TEXT NOT NULL, startedAt INTEGER NOT NULL, finishedAt INTEGER, effort INTEGER, notes TEXT NOT NULL, swaps TEXT NOT NULL,
      deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
    CREATE TABLE sets (id TEXT PRIMARY KEY, workout TEXT NOT NULL, item TEXT NOT NULL, ex TEXT NOT NULL, n INTEGER NOT NULL,
      weight REAL, reps INTEGER, seconds INTEGER, rir INTEGER, deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
    CREATE INDEX sets_workout ON sets(workout);
    CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
    INSERT INTO workouts VALUES ('w', 'return-1', 1, 'd1', '2027-01-04', 1, NULL, NULL, '', '{}', 0, 1);
    PRAGMA user_version = 1;`)
  old.close()
  const store = openStore(file)
  const inputs: Inputs = { goals: ['health'], days: 3, minutes: 45, returning: true }
  const cycle = { id: 'c', createdAt: 1, inputs, blocks: generateBlocks('c', inputs, FULL), changes: [], deleted: false, updatedAt: 1 }
  store.sync('first', [], [], [parseCycle(JSON.parse(JSON.stringify(cycle)))])
  const state = store.getState('first')
  assert.equal(state.workouts[0]!.plan, null)
  assert.deepEqual(state.cycles, [cycle])
  store.close()
})

test('chosen cardio is used, avoided patterns stay out, and cardio builds to the goal', () => {
  const inputs: Inputs = { goals: GOAL_SETS[0]!, days: 5, minutes: 60, returning: true, cardio: 'treadmill-walk', cardioGoal: 300, avoid: ['Carry', 'Power'] }
  const blocks = generateBlocks('c', inputs, FULL)
  const items = blocks.flatMap((b) => b.days.flatMap((d) => d.items))
  const patterns = new Set(items.map((i) => getExercise(i.ex).pattern))
  assert.ok(!patterns.has('Carry') && !patterns.has('Power'))
  assert.ok(items.filter((i) => getExercise(i.ex).pattern === 'Steady cardio').every((i) => i.ex === 'treadmill-walk'))
  const weeks = blocks.flatMap((b) => b.weeks.map((w) => w.cardio!))
  assert.equal(weeks[0], 90)
  assert.equal(Math.max(...weeks), 300)
  assert.equal(weeks[10], 300)
  for (const i of [3, 7, 11]) assert.ok(weeks[i]! < weeks[i - 1]!)
  assert.deepEqual(cardioRamp(blocks.map((b) => b.weeks), { ...inputs, cardioGoal: 60 }).flat()[10], 60)
})

test('with cardio and stretching kept separate, every day lifts and two can be for arms', () => {
  const inputs: Inputs = { goals: GOAL_SETS[0]!, days: 5, minutes: 45, returning: true, cardio: 'treadmill-walk', cardioGoal: 300, avoid: ['Carry'], liftOnly: true, armDays: 2 }
  for (const b of generateBlocks('c', inputs, FULL)) {
    assert.ok(b.days.every((d) => d.type === 'Lift'))
    const patterns = b.days.map((d) => d.items.map((i) => getExercise(i.ex).pattern))
    for (const p of ['Steady cardio', 'Intervals', 'Mobility', 'Carry']) assert.ok(!patterns.flat().includes(p), p)
    const arms = patterns.filter((p) => p.includes('Biceps') && p.includes('Triceps'))
    assert.equal(arms.length, 2)
    for (const p of arms) for (const want of ['Shoulders', 'Forearms', 'Grip']) assert.ok(p.includes(want), want)
    for (const p of ['Hinge', 'Squat', 'Push', 'Overhead press', 'Row', 'Vertical pull', 'Throw', 'Traps']) assert.ok(patterns.flat().includes(p), p)
    const minutes = b.days.map((d) => estimateMinutes(b, d, 2))
    assert.ok(minutes.every((m) => m >= 35 && m <= 45), minutes.join())
  }
})

test('without room to throw, rotation power comes from the cable and no ball is thrown', () => {
  const inputs: Inputs = { goals: GOAL_SETS[0]!, days: 5, minutes: 45, returning: true, liftOnly: true, armDays: 2 }
  const ids = generateBlocks('c', inputs, FULL.filter((e) => e !== 'throwing')).map((b) => b.days.flatMap((d) => d.items.map((i) => i.ex)))
  for (const block of ids) {
    assert.ok(block.includes('cable-turn'))
    assert.ok(!block.some((ex) => getExercise(ex).needs.includes('throwing')))
  }
})
