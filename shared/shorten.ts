import { getExercise } from './exercises.ts'
import { itemMinutes } from './program.ts'
import type { Item, Plan, Workout } from './types.ts'

/*
 * Cuts a session to the minutes available. The main lift keeps its weight and reps.
 * Everything around it goes first, in a fixed order, and the main lift never drops below two sets.
 */

type Role = 'warm' | 'power' | 'main' | 'second' | 'accessory' | 'small' | 'cardio' | 'mobility'

const BY_PATTERN: Record<string, Role> = {
  'Warm-up': 'warm', Power: 'power', Throw: 'power', 'Steady cardio': 'cardio', Intervals: 'cardio',
  Mobility: 'mobility', Carry: 'small', Grip: 'small', Biceps: 'small', Triceps: 'small', Shoulders: 'small', Traps: 'small', Forearms: 'small',
}

function roles(items: Item[], mainDone: boolean): Map<string, Role> {
  const result = new Map<string, Role>()
  let main = mainDone
  for (const i of items) {
    const known = BY_PATTERN[getExercise(i.ex).pattern]
    if (known) result.set(i.id, known)
    else if (i.rir && i.rest >= 90) { result.set(i.id, main ? 'second' : 'main'); main = true }
    else result.set(i.id, 'accessory')
  }
  return result
}

export interface Short {
  items: Item[]
  left: Item[]
  minutes: number
}

/** A lone half of a pair is done on its own, with a fuller rest. */
const unpair = (items: Item[]): Item[] =>
  items.map((i) => {
    if (!i.pair || items.some((x) => x.pair === i.pair && x.id !== i.id)) return i
    const { pair: _, ...alone } = i
    return { ...alone, rest: Math.max(60, i.rest) }
  })

export function shorten(
  type: Plan['type'], all: Item[], minutes: number, exerciseFor = (i: Item) => i.ex, mainDone = false,
): Short {
  const role = roles(all, mainDone)
  let items = all.map((i) => ({ ...i }))
  const is = (...r: Role[]) => (i: Item) => r.includes(role.get(i.id)!)
  const time = () => itemMinutes(unpair(items), exerciseFor)
  const over = () => time() > minutes

  /** Drop matching items one at a time, last first, leaving `keep` of them. */
  const drop = (test: (i: Item) => boolean, keep = 0) => {
    while (over()) {
      const found = items.filter(test)
      if (found.length <= keep) return
      const gone = found.at(-1)!
      items = items.filter((i) => i !== gone)
    }
  }
  const sets = (test: (i: Item) => boolean, least: number) => {
    while (over()) {
      const most = items.filter((i) => test(i) && i.sets > least).sort((a, b) => b.sets - a.sets)[0]
      if (!most) return
      most.sets--
    }
  }
  const length = (test: (i: Item) => boolean, seconds: number, step: number) => {
    while (over()) {
      const i = items.find((x) => test(x) && x.hi > seconds)
      if (!i) return
      i.hi = Math.max(seconds, i.hi - step)
      i.lo = Math.min(i.lo, i.hi)
    }
  }

  // On a flexibility day the drills are the point, so the lifts around them give way first.
  const flexible = type === 'Lift' && !mainDone && !all.some(is('main')) && all.filter(is('mobility')).length > 2
  length(is('warm'), 240, 60)
  if (flexible) {
    drop(is('cardio'))
    sets(is('power', 'accessory'), 2)
    drop(is('mobility'), 4)
    drop(is('power'), 1)
    length(is('warm'), 180, 60)
    drop(is('accessory'))
    drop(is('power'))
  } else drop(is('mobility'), 1)
  length(is('mobility'), 60, 30)
  if (type === 'Lift') {
    drop((i) => !!i.optional && !is('main', 'second', 'warm', 'mobility')(i))
    drop(is('cardio', 'small'))
    sets(is('power'), 2)
    sets(is('accessory'), 2)
    sets(is('main', 'second'), 3)
    drop(is('power'))
    length(is('warm'), 180, 60)
    sets(is('second'), 2)
    // Kettlebell sessions are built on variety, so two lifts of two sets beat one lift of three.
    if (items.some((i) => is('main')(i) && getExercise(exerciseFor(i)).loadOn === 'kettlebell')) sets(is('main'), 2)
    drop(is('accessory'))
    drop(is('second'))
    sets(is('main'), 2)
  } else {
    sets(is('power'), 2)
    drop(is('power'), 1)
    sets((i) => is('cardio')(i) && i.sets > 1, 6)
    length((i) => is('cardio')(i) && i.sets === 1, 900, 300)
    drop(is('power'))
    length(is('warm'), 180, 60)
    sets((i) => is('cardio')(i) && i.sets > 1, 4)
    length((i) => is('cardio')(i) && i.sets === 1, 600, 60)
  }
  drop(is('mobility'))

  items = unpair(items)
  const kept = new Set(items.map((i) => i.id))
  return { items, left: all.filter((i) => !kept.has(i.id)), minutes: time() }
}

/** Cut a session already under way to the minutes left. Logged sets are never touched. */
export function shortenRest(plan: Plan, logged: (itemId: string) => number, minutes: number, exerciseFor = (i: Item) => i.ex): Plan {
  const started = plan.items.filter((i) => logged(i.id) > 0)
  const ahead = plan.items.filter((i) => logged(i.id) === 0)
  const remaining = (list: Item[]) =>
    itemMinutes(list.map((i) => ({ ...i, sets: i.sets - logged(i.id) })).filter((i) => i.sets > 0), exerciseFor)
  const mainDone = started.some((i) => i.rir && i.rest >= 90)
  const fit = (begun: Item[]) => {
    // Rounding can hide a minute when two parts are added, so check them together.
    for (let budget = minutes - remaining(begun); ; budget--) {
      const rest = shorten(plan.type, ahead, budget, exerciseFor, mainDone)
      if (remaining([...begun, ...rest.items]) <= minutes || budget <= 0) return rest
    }
  }

  let begun = started
  let rest = fit(begun)
  if (remaining([...begun, ...rest.items]) > minutes) {
    begun = started.map((i) => ({ ...i, sets: Math.min(i.sets, Math.max(2, logged(i.id))) }))
    rest = fit(begun)
  }
  const next = new Map([...begun, ...rest.items].map((i) => [i.id, i]))
  return {
    ...plan, minutes,
    items: plan.items.flatMap((i) => next.get(i.id) ?? []),
    left: [...(plan.left ?? []), ...rest.left],
  }
}

/** What changed, in plain words. */
export function describeCuts(all: Item[], short: Short, exerciseFor = (i: Item) => i.ex): string[] {
  const name = (i: Item) => getExercise(exerciseFor(i)).name
  const before = new Map(all.map((i) => [i.id, i]))
  const fewer = short.items.filter((i) => i.sets < before.get(i.id)!.sets).map((i) => `${name(i)} (${i.sets})`)
  const shorter = short.items.filter((i) => i.hi < before.get(i.id)!.hi).map(name)
  return [
    short.left.length ? `Left out: ${short.left.map(name).join('; ')}.` : '',
    fewer.length ? `Fewer sets: ${fewer.join('; ')}.` : '',
    shorter.length ? `Shorter: ${shorter.join('; ')}.` : '',
  ].filter(Boolean)
}

/**
 * Lifts left out earlier this week that fit into this session, at most two.
 * Work that fits nowhere is let go, so a busy week never builds a backlog.
 */
export function returning(plan: Plan, earlier: Workout[], limit: number, exerciseFor = (i: Item) => i.ex): Item[] {
  const week = earlier.filter((w) => !w.deleted && w.plan)
  const done = new Set(week.flatMap((w) => w.plan!.items.map((i) => i.id)))
  const patterns = new Set(plan.items.map((i) => getExercise(exerciseFor(i)).pattern))
  const result: Item[] = []
  for (const w of [...week].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const item of w.plan!.left ?? []) {
      const ex = w.swaps[item.id]?.ex ?? item.ex
      const { pattern } = getExercise(ex)
      if (result.length === 2 || !item.rir || done.has(item.id) || patterns.has(pattern)) continue
      const { pair: _, weights: __, ...alone } = item
      const back: Item = { ...alone, ex, rest: Math.max(60, item.rest), optional: true, why: `Left out of ${w.plan!.name} this week.` }
      if (itemMinutes([...plan.items, ...result, back], exerciseFor) > limit) continue
      result.push(back)
      patterns.add(pattern)
    }
  }
  return result
}

/** Put returning work before the closing cardio and mobility. */
export function withReturning(items: Item[], back: Item[]): Item[] {
  if (!back.length) return items
  const at = items.findLastIndex((i) => !['Mobility', 'Steady cardio', 'Intervals'].includes(getExercise(i.ex).pattern)) + 1
  return [...items.slice(0, at), ...back, ...items.slice(at)]
}
