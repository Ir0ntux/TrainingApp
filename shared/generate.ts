import { EXERCISES, fitToGym, getExercise } from './exercises.ts'
import { estimateMinutes } from './program.ts'
import type { Block, Day, Goal, Inputs, Item } from './types.ts'

/*
 * Writes a 12-week cycle from goals, days, session length and equipment.
 * Everything here is a fixed rule: the same inputs always give the same program.
 */

export const GOALS: { id: Goal; name: string; short: string }[] = [
  { id: 'health', name: 'Health and longevity', short: 'health and longevity' },
  { id: 'weight', name: 'Lose weight', short: 'weight loss' },
  { id: 'rotation', name: 'Golf and rotational power', short: 'rotational power' },
  { id: 'mobility', name: 'Flexibility', short: 'flexibility' },
  { id: 'strength', name: 'Strength', short: 'strength' },
  { id: 'muscle', name: 'Build muscle', short: 'building muscle' },
]
/** Lower end of the weekly health guideline for moderate activity. */
export const CARDIO_TARGET = 150
/** Patterns a person can leave out of their program. */
export const AVOIDABLE = [{ id: 'Carry', name: 'Carries' }, { id: 'Power', name: 'Jumps' }, { id: 'Throw', name: 'Throws' }]

export const steadyChoices = (equipment: string[]) =>
  EXERCISES.filter((e) => e.pattern === 'Steady cardio' && e.needs.every((n) => equipment.includes(n)))

/** The last week of a block is the lighter one. Earlier weeks with fewer sets are a run-in. */
const LIGHT = (w: Block['weeks'][number], i: number, all: Block['weeks']) => i === all.length - 1 && w.setChange < 0

/**
 * Weekly cardio goals. They climb in even steps to the goal and ease to 80% in lighter weeks,
 * so the longest week is the last full one.
 */
export function cardioRamp(weeks: Block['weeks'][], { cardioGoal = CARDIO_TARGET, returning }: Inputs): number[][] {
  const start = Math.min(cardioGoal, returning ? 90 : 120)
  const loading = weeks.flat().length - weeks.flatMap((b) => b.filter(LIGHT)).length
  let step = 0
  let last = start
  return weeks.map((b) => b.map((w, i) => {
    if (LIGHT(w, i, b)) return Math.round((last * 0.8) / 5) * 5
    last = start + ((cardioGoal - start) * step++) / Math.max(1, loading - 1)
    return Math.round(last / 5) * 5
  }))
}

interface Phase {
  name: string
  aim: string
  rir: [number, number]
  main: [sets: number, lo: number, hi: number]
  second: [sets: number, lo: number, hi: number]
  other: [sets: number, lo: number, hi: number]
  throws: number
  steady: number
  intervals: { rounds: number; rest: number }
  weeks: Block['weeks']
}

const LIGHTER = { note: 'Lighter week. One set fewer, same weights.', setChange: -1 }
const START = { note: 'Find your starting weights. One set fewer on the lifts.', setChange: -1 }
// Lifting every day after time off: the first two weeks step up to full volume.
const EASE_IN = [
  { note: 'Find your starting weights. Two sets on main lifts, one on the rest.', setChange: -2 },
  { note: 'One set fewer on main lifts.', setChange: -1 },
]
const FULL = { note: 'Full sets. Add weight where the app suggests it.', setChange: 0 }

function phases({ returning, goals, liftOnly, days }: Inputs): Phase[] {
  const daily = !!liftOnly && days > 3
  const first: Phase = returning
    ? {
        name: 'Return', aim: 'Rebuild tolerance and technique before anything is pushed.', rir: [3, 4],
        main: [3, 6, 8], second: [3, 6, 8], other: [daily ? 2 : 3, 8, 10], throws: 3, steady: 30, intervals: { rounds: 8, rest: 90 },
        weeks: daily ? [...EASE_IN, FULL, { ...LIGHTER, note: 'Lighter week. Fewer sets, same weights.', setChange: -2 }] : [START, FULL, FULL, LIGHTER],
      }
    : {
        name: 'Base', aim: 'Set a steady base of lifting and cardio for the cycle.', rir: [2, 3],
        main: [3, 8, 10], second: [3, 8, 10], other: [3, 10, 12], throws: 3, steady: 35, intervals: { rounds: 8, rest: 75 },
        weeks: [START, FULL, FULL, LIGHTER],
      }
  const heavy = weigh(goals).strength >= 3
  return [
    first,
    {
      name: 'Build', aim: 'More weekly work and longer cardio.', rir: [2, 3],
      main: heavy ? [4, 5, 7] : [4, 6, 8], second: [3, 6, 8], other: [3, 10, 12], throws: 4, steady: 40, intervals: { rounds: 10, rest: 75 },
      weeks: [START, FULL, FULL, LIGHTER],
    },
    {
      name: 'Strength and speed', aim: 'Heavier main lifts, faster throws and jumps.', rir: [1, 3],
      main: heavy ? [5, 3, 5] : [4, 4, 6], second: [4, 5, 7], other: [3, 8, 10], throws: 5, steady: 50, intervals: { rounds: 10, rest: 60 },
      weeks: [START, FULL, FULL, LIGHTER],
    },
  ]
}

/** First choice counts 4, then 3, 2, 1. Goals not chosen count 0. */
export function weigh(goals: Goal[]): Record<Goal, number> {
  const w = Object.fromEntries(GOALS.map((g) => [g.id, 0])) as Record<Goal, number>
  goals.slice(0, 4).forEach((g, i) => { w[g] = 4 - i })
  return w
}

type LiftDay = 'arms' | 'arms2' | 'lower' | 'upper' | 'full' | 'fullA' | 'fullB' | 'lower2' | 'upper2'
type DayKind = LiftDay | 'easy' | 'speed' | 'mixed'

/** Which days make up the week. Hard days are spread out. */
export function weekShape({ days, goals, returning, liftOnly, armDays = 0 }: Inputs, blockIndex: number): DayKind[] {
  if (liftOnly) {
    const arms = Math.max(days === 6 ? 1 : 0, Math.min(armDays, days - 2))
    const week: DayKind[] = days - arms === 2 ? ['fullA', 'fullB']
      : days - arms === 3 ? ['upper', 'lower', 'full']
      : days - arms === 4 ? ['upper', 'lower', 'upper2', 'lower2']
      : ['upper', 'lower', 'full', 'upper2', 'lower2']
    // One arm day goes mid-week and the other last, so grip is fresh for the deadlift day.
    if (arms > 0) week.splice(Math.ceil(week.length / 2), 0, 'arms')
    if (arms > 1) week.push('arms2')
    return week
  }
  const w = weigh(goals)
  const liftFirst = Math.max(w.strength, w.muscle) > Math.max(w.health, w.weight, w.rotation, w.mobility)
  // Coming back from time off, the first block never has more than three lifting days.
  const canLiftFour = liftFirst && !(returning && blockIndex === 0)
  switch (days) {
    case 2: return ['fullA', 'fullB']
    case 3: return liftFirst ? ['lower', 'upper', 'full'] : ['fullA', 'mixed', 'fullB']
    case 4: return canLiftFour ? ['lower', 'upper', 'lower2', 'upper2'] : ['lower', 'upper', 'mixed', 'full']
    case 5: return canLiftFour ? ['lower', 'upper', 'mixed', 'lower2', 'upper2'] : ['lower', 'easy', 'upper', 'speed', 'full']
    default: return canLiftFour ? ['lower', 'upper', 'easy', 'lower2', 'upper2', 'speed'] : ['lower', 'easy', 'upper', 'speed', 'full', 'easy']
  }
}

/** Exercise choices per slot. Accessories change by block, main lifts stay so they can progress. */
type Pick = [string, string, string]
const same = (ex: string): Pick => [ex, ex, ex]
interface Lifts { name: string; aim: string; main: Pick; second?: Pick; a: [Pick, Pick]; b: [Pick, Pick]; c?: [Pick, Pick]; bBonus: number; warm: string; mobility: string[] }

const LIFTS: Record<LiftDay, Lifts> = {
  arms: {
    name: 'Arms, shoulders and grip A', aim: 'Overhead press, arms, traps and grip', main: same('log-press'), warm: 'warm-floor',
    a: [same('ez-curl'), same('triceps')], b: [same('lateral-raise'), same('thick-hold')],
    c: [['trap-shrug', 'trap-shrug', 'bb-shrug'], same('wrist-curl')], bBonus: 12, mobility: ['lat-stretch', 'open-book'],
  },
  arms2: {
    name: 'Arms, shoulders and grip B', aim: 'Triceps strength, upper back, forearms and grip', main: same('close-bench'), warm: 'warm-floor',
    a: [same('hammer-curl'), same('cable-extension')], b: [same('face-pull'), same('gripper')],
    c: [['lateral-raise', 'lateral-raise', 'rear-raise'], same('reverse-curl')], bBonus: 12, mobility: ['open-book', 'lat-stretch'],
  },
  lower: {
    name: 'Lower body', aim: 'Hinge strength, legs and trunk', main: same('trap-deadlift'), warm: 'warm-bike',
    a: [['step-up', 'rfe-split-squat', 'split-squat'], ['pallof', 'cable-lift', 'cable-chop']],
    b: [same('goblet-squat'), same('gripper')], bBonus: 2, mobility: ['hip-9090', 'couch-stretch'],
  },
  upper: {
    name: 'Upper body', aim: 'Press, pull and upper back', main: same('swiss-bench'), warm: 'warm-floor',
    a: [['cable-row', 'cable-row', 'db-row'], ['hk-db-press', 'hk-db-press', 'swiss-ohp']],
    b: [same('pulldown'), same('ez-curl')], bBonus: 6, mobility: ['open-book', 'lat-stretch'],
  },
  full: {
    name: 'Full body', aim: 'Squat, overhead press and pull', main: same('back-squat'), second: same('log-press'), warm: 'warm-bike',
    a: [['band-pull-up', 'band-pull-up', 'pull-up'], same('dead-bug')],
    b: [same('chest-row'), same('side-plank')], bBonus: 2, mobility: ['adductor-rock', 'lat-stretch'],
  },
  fullA: {
    name: 'Full body A', aim: 'Hinge, press and row', main: same('trap-deadlift'), second: same('swiss-bench'), warm: 'warm-bike',
    a: [['cable-row', 'cable-row', 'db-row'], ['step-up', 'rfe-split-squat', 'split-squat']],
    b: [['pallof', 'cable-lift', 'cable-chop'], same('gripper')], bBonus: 2, mobility: ['hip-9090', 'open-book'],
  },
  fullB: {
    name: 'Full body B', aim: 'Squat, overhead press and pull', main: same('back-squat'), second: same('log-press'), warm: 'warm-bike',
    a: [same('pulldown'), same('db-rdl')],
    b: [same('dead-bug'), same('ez-curl')], bBonus: 2, mobility: ['adductor-rock', 'lat-stretch'],
  },
  lower2: {
    name: 'Lower body 2', aim: 'Squat strength, hips and trunk', main: same('back-squat'), warm: 'warm-bike',
    a: [same('sl-rdl'), same('dead-bug')],
    b: [['hip-thrust', 'hip-thrust', 'db-rdl'], same('side-plank')], bBonus: 4, mobility: ['adductor-rock', 'hamstring'],
  },
  upper2: {
    name: 'Upper body 2', aim: 'Overhead press, pull-ups and rows', main: same('log-press'), warm: 'warm-floor',
    a: [['band-pull-up', 'band-pull-up', 'pull-up'], same('db-bench')],
    b: [same('chest-row'), same('face-pull')], bBonus: 6, mobility: ['lat-stretch', 'open-book'],
  },
}

const ORDER = ['warm', 'power', 'main', 'second', 'a', 'b', 'c', 'carry', 'cardio', 'mobility'] as const
type Part = (typeof ORDER)[number]
type Draft = Omit<Item, 'id'> & { part: Part }
/** Work added in order of score while the session has room. */
interface Extra { score: number; items: Draft[] }

const SECONDS = new Set(['time', 'carry'])

function accessory(ex: string, p: Phase, part: Part, pair: string | undefined, why: string): Draft {
  const e = getExercise(ex)
  const [sets, lo, hi] = p.other
  const shared = { part, ex, sets, pair, why }
  if (SECONDS.has(e.kind)) return { ...shared, lo: 30, hi: 30, rest: 45 }
  if (e.kind === 'reps') return { ...shared, lo: 5, hi: 8, rest: 45, ...(e.pattern === 'Trunk' ? {} : { rir: p.rir }) }
  return { ...shared, lo, hi, rir: p.rir, rest: 45 }
}

const mobility = (ex: string, seconds: number, why: string): Draft => ({
  part: 'mobility', ex, sets: 1, lo: seconds, hi: seconds, rest: 0, fixed: true, why,
})

const warm = (ex: string): Draft => ({ part: 'warm', ex, sets: 1, lo: 360, hi: 360, rest: 0, fixed: true, why: 'Raises temperature and opens the joints used today.' })

function power(w: Record<Goal, number>, upper: boolean, p: Phase, b: number): Draft {
  const base = { part: 'power' as const, sets: p.throws, rest: 60, fixed: true }
  if (w.rotation && upper) {
    return { ...base, ex: b === 2 ? 'shotput-throw' : 'scoop-toss', lo: 4, hi: 4, note: 'Light ball. Stop if throws slow down.', why: 'Fast rotation goes early, while you are fresh.' }
  }
  return upper
    ? { ...base, ex: 'chest-throw', lo: 5, hi: 5, why: 'Trains upper body speed, which fades faster than strength with age.' }
    : { ...base, ex: 'box-jump', lo: 3, hi: 3, why: 'Jumping keeps leg power, which matters for speed and for ageing well.' }
}

function assemble(
  id: string, name: string, type: Day['type'], aim: string, core: Draft[], extras: Extra[], inputs: Inputs, equipment: string[],
): Day {
  const build = (parts: Draft[]): Day => {
    const sorted = [...parts].sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part))
    return { id, name, type, aim, items: clean(sorted.map(({ part: _, ...i }, n) => ({ id: `${id}-${n + 1}`, ...i })), equipment) }
  }
  const time = (parts: Draft[], optional = true) => {
    const day = build(parts)
    return estimateMinutes({ id: '', name: '', days: [], weeks: [FULL] }, day, 1, optional)
  }

  // Too long already: shorten cardio first, then take accessory sets, then main sets, never below two.
  let parts = core.map((i) => ({ ...i }))
  const trim = (test: (i: Draft) => boolean, change: (i: Draft) => void) => {
    while (time(parts) > inputs.minutes) {
      const i = parts.filter(test).sort((a, b) => b.sets - a.sets)[0]
      if (!i) return
      change(i)
    }
  }
  const pattern = (i: Draft) => getExercise(i.ex).pattern
  trim((i) => pattern(i) === 'Steady cardio' && i.hi > 600, (i) => { i.hi -= 300; i.lo = Math.min(i.lo, i.hi) })
  trim((i) => pattern(i) === 'Intervals' && i.sets > 4, (i) => { i.sets-- })
  trim((i) => i.part === 'warm' && i.hi > 240, (i) => { i.lo = i.hi = 240 })
  trim((i) => i.part === 'power' && i.sets > 2, (i) => { i.sets-- })
  trim((i) => i.part === 'a' && i.sets > 2, (i) => { i.sets-- })
  trim((i) => (i.part === 'main' || i.part === 'second') && i.sets > 2, (i) => { i.sets-- })
  for (const drop of ['power', 'a'] as const) if (time(parts) > inputs.minutes) parts = parts.filter((i) => i.part !== drop)

  const added: Extra[] = []
  for (const extra of [...extras].sort((a, b) => b.score - a.score)) {
    // Work that does not fit at full volume may still fit with two sets.
    const two = { ...extra, items: extra.items.map((i) => (i.rir ? { ...i, sets: Math.min(2, i.sets) } : i)) }
    const fits = [extra, two].find((e) => time([...parts, ...added.flatMap((x) => x.items), ...e.items]) <= inputs.minutes)
    if (fits) added.push(fits)
  }
  // The least important additions become optional, which gives a version about 10 minutes shorter.
  for (const extra of [...added].reverse()) {
    const all = [...parts, ...added.flatMap((e) => e.items)]
    if (time(all, false) <= inputs.minutes - 10) break
    for (const i of extra.items) i.optional = true
  }
  return build([...parts, ...added.flatMap((e) => e.items)])
}

const STATIONS = ['rack', 'cable', 'pulldown', 'barbell', 'bench']

/** Put in exercises this gym can do, drop repeats, and split pairs that would fight over a station. */
function clean(items: Item[], equipment: string[]): Item[] {
  const swaps = fitToGym(items, {}, equipment)
  const seen = new Set<string>()
  const kept = items
    .map((i): Item => {
      const ex = swaps[i.id]?.ex ?? i.ex
      if (ex === i.ex) return i
      const kind = getExercise(ex).kind
      const item = { ...i, ex }
      // The replacement may be counted differently from the original.
      if (getExercise(i.ex).kind === 'load' && kind === 'reps') return { ...item, lo: 8, hi: 15 }
      if (SECONDS.has(kind) && !SECONDS.has(getExercise(i.ex).kind)) return { ...item, lo: 30, hi: 30, rir: undefined }
      if (!SECONDS.has(kind) && SECONDS.has(getExercise(i.ex).kind)) return { ...item, lo: 8, hi: 12 }
      return item
    })
    .filter((i) => !seen.has(i.ex) && seen.add(i.ex))
  return kept.map((i) => {
    const partner = i.pair && kept.find((x) => x.pair === i.pair && x.id !== i.id)
    const clash = partner && getExercise(i.ex).needs.some((n) => STATIONS.includes(n) && getExercise(partner.ex).needs.includes(n))
    const { pair: _, ...alone } = i
    return Object.fromEntries(Object.entries(!partner || clash ? { ...alone, ...(i.pair ? { rest: 75 } : {}) } : i).filter(([, v]) => v !== undefined)) as unknown as Item
  })
}

function steadyOf(inputs: Inputs, equipment: string[]): string {
  const choices = steadyChoices(equipment)
  return (choices.find((e) => e.id === inputs.cardio) ?? choices[0]!).id
}

function liftDay(kind: LiftDay, id: string, p: Phase, b: number, inputs: Inputs, equipment: string[]): Day {
  const { liftOnly } = inputs
  const w = weigh(inputs.goals)
  // Short, regular sessions: fewer hard sets per lift, and room for more lifts.
  if (liftOnly) {
    const cap = b === 2 || w.strength >= 3 ? 4 : 3
    p = { ...p, main: [Math.min(cap, p.main[0]), p.main[1], p.main[2]], other: [p.other[0], 8, 10], throws: 3 }
  }
  const small: Phase = liftOnly ? { ...p, other: [2, p.other[1], p.other[2]] } : p
  const arms = kind === 'arms' || kind === 'arms2'
  // With lifting every day, the full body day pulls twice and leaves pressing to the other days.
  const plan: Lifts = liftOnly && kind === 'full'
    ? { ...LIFTS.full, aim: 'Squat, pull-ups and rows', second: undefined, b: [same('chest-row'), same('sl-rdl')], bBonus: 8 }
    : LIFTS[kind]
  const upper = kind.startsWith('upper')
  const [sets, lo, hi] = p.main
  const core: Draft[] = [
    { ...warm(plan.warm), ...(liftOnly ? { lo: 300, hi: 300 } : {}) },
    { part: 'main', ex: plan.main[b]!, sets, lo, hi, rir: p.rir, rest: arms ? 90 : liftOnly ? 120 : 150, why: 'Main lift of the day. It stays for the whole cycle so you can see it progress.' },
    accessory(plan.a[0][b]!, p, 'a', 'A', arms ? 'Direct arm work, one muscle resting while the other works.' : 'Covers a movement the main lift misses.'),
    accessory(plan.a[1][b]!, p, 'a', 'A', 'Paired so one area rests while the other works.'),
  ]
  if (!liftOnly) core.push(mobility(plan.mobility[0]!, 90, 'Keeps range of motion in the joints used today.'))
  if (plan.second) {
    const [s, l, h] = p.second
    core.push({ part: 'second', ex: plan.second[b]!, sets: s, lo: l, hi: h, rir: p.rir, rest: 90, why: 'Second main lift, so the whole body is trained today.' })
  }
  const avoid = new Set(inputs.avoid)
  const extras: Extra[] = [
    { score: arms ? 0 : 4 + w.rotation * 2 + w.strength + w.health * 0.5, items: [power(w, upper || kind === 'fullB' || (!!liftOnly && kind === 'full'), p, b)] },
    {
      score: plan.bBonus + w.muscle * 2 + w.strength,
      items: [accessory(plan.b[0][b]!, small, 'b', 'B', 'Extra weekly work for muscle and balance.'), accessory(plan.b[1][b]!, small, 'b', 'B', 'Small work that fits in the rest time.')],
    },
    {
      score: liftOnly ? 0 : w.weight * 1.5 + w.health,
      items: [{ part: 'cardio', ex: steadyOf(inputs, equipment), sets: 1, lo: 480, hi: 480, rest: 0, fixed: true, why: `Adds to your weekly cardio${w.weight ? ' and energy use' : ''}.` }],
    },
    { score: liftOnly ? 0 : 1 + w.mobility * 2, items: [mobility(plan.mobility[1]!, 60, 'Extra flexibility work.')] },
  ]
  if (plan.c) {
    extras.push({ score: 10, items: [
      accessory(plan.c[0][b]!, small, 'c', 'C', 'Builds the shoulders and upper back.'), accessory(plan.c[1][b]!, small, 'c', 'C', 'Forearm work that carries over to grip.'),
    ] })
  }
  if (!upper && !liftOnly) extras.push({ score: 1 + w.health * 0.5 + w.strength, items: [
    avoid.has('Carry')
      ? { part: 'carry', ex: 'thick-hold', sets: 3, lo: 20, hi: 30, rest: 60, why: 'Grip and posture, standing in one place.' }
      : { part: 'carry', ex: 'trap-carry', sets: 3, lo: 30, hi: 40, rest: 75, why: 'Grip, trunk and posture in one exercise.' },
  ] })
  return assemble(id, plan.name, 'Lift', plan.aim, core, extras.filter((e) => e.score > 0 && e.items.every((i) => !avoid.has(getExercise(i.ex).pattern))), inputs, equipment)
}

function conditionDay(kind: 'easy' | 'speed' | 'mixed', id: string, p: Phase, b: number, inputs: Inputs, equipment: string[]): Day {
  const w = weigh(inputs.goals)
  const steady = (minutes: number): Draft => ({
    part: 'cardio', ex: steadyOf(inputs, equipment), sets: 1, lo: (minutes - 5) * 60, hi: minutes * 60, rest: 0, fixed: true,
    why: 'Easy cardio builds the aerobic base behind health and recovery.',
  })
  const drills = ['open-book', 'adductor-rock', 'hamstring', 'hip-9090'].map((ex) => mobility(ex, 60, 'Flexibility is trained as its own goal, on easier days.'))
  const extras: Extra[] = drills.slice(1).map((d, i) => ({ score: 2 + w.mobility * 2 - i, items: [d] }))
  const fast: Draft[] = [
    power(w, true, p, b),
    { part: 'power', ex: 'slam', sets: 3, lo: 5, hi: 5, rest: 60, fixed: true, why: 'Full-body speed with little soreness.' },
  ].filter((i) => !inputs.avoid?.includes(getExercise(i.ex).pattern)) as Draft[]
  if (kind === 'easy') return assemble(id, 'Easy conditioning', 'Condition', 'Aerobic base and mobility', [steady(p.steady), drills[0]!], extras, inputs, equipment)
  if (kind === 'mixed') {
    return assemble(id, 'Conditioning', 'Condition', 'Speed, cardio and mobility', [warm('warm-floor'), ...fast.slice(0, 1), steady(p.steady - 10), drills[0]!], extras, inputs, equipment)
  }
  const intervals: Draft = {
    part: 'cardio', ex: 'bike-interval', sets: p.intervals.rounds, lo: 30, hi: 30, rest: p.intervals.rest, fixed: true,
    why: 'Short hard efforts raise fitness in little time.',
  }
  return assemble(id, 'Speed and conditioning', 'Condition', w.rotation ? 'Fast rotation, then intervals' : 'Fast throws, then intervals',
    [warm('warm-floor'), ...fast, intervals, drills[0]!], extras, inputs, equipment)
}

export function generateBlocks(cycleId: string, inputs: Inputs, equipment: string[]): Block[] {
  const plan = phases(inputs)
  const ramp = cardioRamp(plan.map((p) => p.weeks), inputs)
  return plan.map((p, b) => ({
    id: `${cycleId}-${b + 1}`,
    name: p.name,
    aim: p.aim,
    weeks: p.weeks.map((w, i) => ({ ...w, cardio: ramp[b]![i]! })),
    days: weekShape(inputs, b).map((kind, d) => {
      const id = `${cycleId.slice(0, 8)}-b${b + 1}d${d + 1}`
      return kind === 'easy' || kind === 'speed' || kind === 'mixed'
        ? conditionDay(kind, id, p, b, inputs, equipment)
        : liftDay(kind, id, p, b, inputs, equipment)
    }),
  }))
}

/** Planned cardio in a full week, counting interval rests, in minutes. */
export function cardioMinutes(block: Block): number {
  let seconds = 0
  for (const day of block.days) {
    for (const i of day.items) {
      const { pattern } = getExercise(i.ex)
      if (pattern === 'Steady cardio' || pattern === 'Intervals') seconds += i.sets * (i.hi + i.rest)
    }
  }
  return Math.round(seconds / 60)
}
