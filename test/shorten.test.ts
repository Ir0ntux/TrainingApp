import assert from 'node:assert/strict'
import { test } from 'node:test'
import { EQUIPMENT, getExercise } from '../shared/exercises.ts'
import { generateBlocks } from '../shared/generate.ts'
import { RETURN_BLOCK, itemMinutes, planFor } from '../shared/program.ts'
import { describeCuts, returning, shorten, shortenRest, withReturning } from '../shared/shorten.ts'
import type { Goal, Plan, Workout } from '../shared/types.ts'

const FULL = EQUIPMENT.map((e) => e.id)
const goals: Goal[][] = [['health', 'weight', 'rotation', 'mobility'], ['strength', 'muscle'], ['mobility']]
function* sessions() {
  const blocks = [RETURN_BLOCK]
  for (const g of goals) for (const days of [2, 3, 4, 5, 6]) for (const gym of [FULL, [], ['dumbbells']]) {
    blocks.push(...generateBlocks('c', { goals: g, days, minutes: 60, returning: false }, gym))
  }
  for (const b of blocks) for (const d of b.days) for (let w = 1; w <= 4; w++) yield planFor(b, d, w)
}

test('every session fits 20, 30 and 45 minutes and keeps what it is for', () => {
  let count = 0
  for (const plan of sessions()) {
    const main = plan.items.find((i) => i.rir && i.rest >= 90)
    for (const minutes of [20, 30, 45]) {
      const short = shorten(plan.type, plan.items, minutes)
      const at = `${plan.name} at ${minutes}: ${short.minutes} min`
      assert.ok(short.minutes <= minutes, at)
      assert.equal(short.minutes, itemMinutes(short.items))
      assert.equal(short.items.length + short.left.length, plan.items.length)
      if (plan.type === 'Lift' && main) {
        const kept = short.items.find((i) => i.id === main.id)
        assert.ok(kept && kept.sets >= 2, at)
        assert.deepEqual([kept.lo, kept.hi, kept.rir], [main.lo, main.hi, main.rir])
      }
      if (plan.type === 'Condition') {
        assert.ok(short.items.some((i) => ['Steady cardio', 'Intervals'].includes(getExercise(i.ex).pattern)), at)
      }
      for (const i of short.items) if (i.pair) assert.equal(short.items.filter((x) => x.pair === i.pair).length, 2)
      count++
    }
  }
  assert.ok(count > 1000)
})

test('a session that already fits is left alone', () => {
  const plan = planFor(RETURN_BLOCK, RETURN_BLOCK.days[0]!, 2)
  const short = shorten(plan.type, plan.items, 90)
  assert.deepEqual(short.items, plan.items)
  assert.deepEqual(describeCuts(plan.items, short), [])
})

test('less time never keeps more work', () => {
  for (const plan of sessions()) {
    const work = [20, 25, 30, 35, 40, 45, 50].map((m) => itemMinutes(shorten(plan.type, plan.items, m).items))
    assert.deepEqual(work, [...work].sort((a, b) => a - b), plan.name)
  }
})

test('left out work returns once, only when it fits and is not already covered', () => {
  const [lower, , upper, , full] = RETURN_BLOCK.days.map((d) => planFor(RETURN_BLOCK, d, 2)) as [Plan, Plan, Plan, Plan, Plan]
  const cut = shorten(lower.type, lower.items, 20)
  const workout = (id: string, plan: Plan): Workout => ({
    id, block: 'return-1', week: 2, day: id, date: '2027-01-11', startedAt: 1, finishedAt: 2, effort: null, notes: '', swaps: {}, plan, deleted: false, updatedAt: 1,
  })
  const first = workout('a', { ...lower, items: cut.items, left: cut.left })
  const back = returning(upper, [first], 65)
  assert.ok(back.length > 0 && back.length <= 2)
  const merged = { ...upper, items: withReturning(upper.items, back) }
  assert.ok(itemMinutes(merged.items) <= 65)
  assert.equal(getExercise(merged.items.at(-1)!.ex).pattern, 'Mobility')
  assert.deepEqual(returning(upper, [first], itemMinutes(upper.items)), [], 'no room')
  const again = returning(full, [first, { ...workout('b', merged), startedAt: 3 }], 90).map((i) => i.id)
  for (const b of back) assert.ok(!again.includes(b.id), 'already done')
})

test('cutting a session under way keeps logged work and fits the rest', () => {
  for (const plan of sessions()) {
    if (plan.type !== 'Lift') continue
    const main = plan.items.find((i) => i.rir && i.rest >= 90)
    if (!main) continue
    const before = plan.items.indexOf(main)
    const logged = (id: string) => {
      const at = plan.items.findIndex((i) => i.id === id)
      return at < before ? plan.items[at]!.sets : at === before ? 1 : 0
    }
    const cut = shortenRest(plan, logged, 15)
    for (const i of cut.items) assert.ok(i.sets >= logged(i.id))
    for (const i of plan.items) if (logged(i.id)) assert.ok(cut.items.some((x) => x.id === i.id))
    const remaining = itemMinutes(cut.items.map((i) => ({ ...i, sets: i.sets - logged(i.id) })).filter((i) => i.sets > 0))
    assert.ok(remaining <= 15, `${plan.name}: ${remaining}`)
  }
})
