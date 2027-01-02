import type { Block, Cycle, Day, Item, Plan, SetLog, Workout } from './types.ts'
import { getExercise } from './exercises.ts'

const EASY: [number, number] = [3, 4]

/** Weeks 1-4 of the first macro cycle, entered by hand. */
export const RETURN_BLOCK: Block = {
  id: 'return-1',
  name: 'Return',
  weeks: [
    { note: 'Find comfortable starting weights. One set fewer on the lifts.', setChange: -1 },
    { note: 'Full sets. Add weight only where last week felt easy.', setChange: 0 },
    { note: 'Full sets. Same effort, slightly more work if it is there.', setChange: 0 },
    { note: 'Lighter week. One set fewer, same weights as last week.', setChange: -1 },
  ],
  days: [
    {
      id: 'd1', name: 'Lower body', type: 'Lift', aim: 'Hinge strength, legs and trunk',
      items: [
        { id: 'd1-warm', ex: 'warm-bike', sets: 1, lo: 360, hi: 360, rest: 0, fixed: true },
        { id: 'd1-jump', ex: 'box-jump', sets: 3, lo: 3, hi: 3, rest: 45, fixed: true },
        { id: 'd1-main', ex: 'trap-deadlift', sets: 3, lo: 6, hi: 8, rir: EASY, rest: 150 },
        { id: 'd1-a1', ex: 'step-up', sets: 3, lo: 8, hi: 10, rir: EASY, rest: 45, pair: 'A' },
        { id: 'd1-a2', ex: 'pallof', sets: 3, lo: 8, hi: 10, rir: EASY, rest: 45, pair: 'A' },
        { id: 'd1-grip', ex: 'gripper', sets: 3, lo: 6, hi: 10, rir: EASY, rest: 45, optional: true },
        { id: 'd1-m1', ex: 'hip-9090', sets: 1, lo: 120, hi: 120, rest: 0, fixed: true },
        { id: 'd1-m2', ex: 'couch-stretch', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
      ],
    },
    {
      id: 'd2', name: 'Easy conditioning', type: 'Condition', aim: 'Aerobic base and a longer mobility session',
      items: [
        { id: 'd2-bike', ex: 'bike-steady', sets: 1, lo: 1500, hi: 1800, rest: 0, fixed: true },
        { id: 'd2-m1', ex: 'open-book', sets: 2, lo: 60, hi: 60, rest: 0, fixed: true },
        { id: 'd2-m2', ex: 'adductor-rock', sets: 2, lo: 45, hi: 45, rest: 0, fixed: true },
        { id: 'd2-m3', ex: 'hamstring', sets: 2, lo: 45, hi: 45, rest: 0, fixed: true },
        { id: 'd2-m4', ex: 'deep-squat', sets: 2, lo: 60, hi: 60, rest: 15, fixed: true, optional: true },
      ],
    },
    {
      id: 'd3', name: 'Upper body', type: 'Lift', aim: 'Press, pull and upper back rotation',
      items: [
        { id: 'd3-warm', ex: 'warm-floor', sets: 1, lo: 360, hi: 360, rest: 0, fixed: true },
        { id: 'd3-throw', ex: 'chest-throw', sets: 3, lo: 5, hi: 5, rest: 45, fixed: true },
        { id: 'd3-main', ex: 'swiss-bench', sets: 3, lo: 8, hi: 10, rir: EASY, rest: 120 },
        { id: 'd3-a1', ex: 'pulldown', sets: 3, lo: 8, hi: 12, rir: EASY, rest: 45, pair: 'A' },
        { id: 'd3-a2', ex: 'hk-db-press', sets: 3, lo: 8, hi: 10, rir: EASY, rest: 45, pair: 'A' },
        { id: 'd3-b1', ex: 'cable-row', sets: 3, lo: 10, hi: 12, rir: EASY, rest: 45, pair: 'B' },
        { id: 'd3-b2', ex: 'ez-curl', sets: 3, lo: 10, hi: 12, rir: EASY, rest: 45, pair: 'B', optional: true },
        { id: 'd3-m1', ex: 'open-book', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
        { id: 'd3-m2', ex: 'lat-stretch', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
      ],
    },
    {
      id: 'd4', name: 'Speed and conditioning', type: 'Condition', aim: 'Fast rotation, then intervals',
      items: [
        { id: 'd4-warm', ex: 'warm-floor', sets: 1, lo: 360, hi: 360, rest: 0, fixed: true },
        { id: 'd4-toss', ex: 'scoop-toss', sets: 4, lo: 4, hi: 4, rest: 60, fixed: true, note: 'Keep it light. Stop when you slow down.' },
        { id: 'd4-slam', ex: 'slam', sets: 3, lo: 5, hi: 5, rest: 60, fixed: true },
        { id: 'd4-int', ex: 'bike-interval', sets: 8, lo: 30, hi: 30, rest: 90, fixed: true, note: 'Swap to the heavy bag when you want a change.' },
        { id: 'd4-m1', ex: 'hip-9090', sets: 2, lo: 60, hi: 60, rest: 0, fixed: true },
        { id: 'd4-m2', ex: 'couch-stretch', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
        { id: 'd4-m3', ex: 'open-book', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true, optional: true },
      ],
    },
    {
      id: 'd5', name: 'Full body', type: 'Lift', aim: 'Squat, overhead press, pull and carry',
      items: [
        { id: 'd5-warm', ex: 'warm-bike', sets: 1, lo: 360, hi: 360, rest: 0, fixed: true },
        { id: 'd5-main', ex: 'back-squat', sets: 3, lo: 6, hi: 8, rir: EASY, rest: 150 },
        { id: 'd5-press', ex: 'log-press', sets: 3, lo: 6, hi: 8, rir: EASY, rest: 90 },
        { id: 'd5-a1', ex: 'band-pull-up', sets: 3, lo: 5, hi: 8, rir: EASY, rest: 45, pair: 'A' },
        { id: 'd5-a2', ex: 'dead-bug', sets: 3, lo: 6, hi: 8, rest: 45, pair: 'A' },
        { id: 'd5-carry', ex: 'trap-carry', sets: 3, lo: 30, hi: 40, rest: 75, optional: true },
        { id: 'd5-m1', ex: 'adductor-rock', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
        { id: 'd5-m2', ex: 'lat-stretch', sets: 1, lo: 60, hi: 60, rest: 0, fixed: true },
      ],
    },
  ],
}

/** Day id of cardio logged outside the planned sessions. */
export const EXTRA = 'extra'
/** Day id of a quick session, which is made on the spot and is not part of the program. */
export const QUICK = 'quick'
/** Whether a session was one of the program's own. */
export const isPlanned = (w: Workout) => w.day !== EXTRA && w.day !== QUICK

/** The newest cycle is the one being trained. */
export const currentCycle = (cycles: Cycle[]): Cycle | undefined =>
  cycles.filter((c) => !c.deleted).sort((a, b) => b.createdAt - a.createdAt)[0]

/** Blocks to train now: the current cycle, or the starter block when there is none. */
export const currentBlocks = (cycles: Cycle[]): Block[] => currentCycle(cycles)?.blocks ?? [RETURN_BLOCK]

/** Any block, including those of finished or replaced cycles, which old sessions refer to. */
export const findBlock = (cycles: Cycle[], id: string): Block | undefined =>
  [RETURN_BLOCK, ...cycles.flatMap((c) => c.blocks)].find((b) => b.id === id)

/** What a logged session planned. Sessions stored without a plan use the program they came from. */
export function planOf(w: Workout, cycles: Cycle[]): Plan | undefined {
  if (w.plan) return w.plan
  const block = findBlock(cycles, w.block)
  const day = block?.days.find((d) => d.id === w.day)
  return block && day && planFor(block, day, w.week)
}

/** A day as it is to be done in one particular week, with that week's set counts. */
export const planFor = (block: Block, day: Day, week: number): Plan => ({
  name: day.name, type: day.type, items: day.items.map((i) => ({ ...i, sets: setsFor(block, i, week) })),
})

/** Sets for an item in a given week (1-based). Never below two unless planned that way. */
export function setsFor(block: Block, item: Item, week: number): number {
  if (item.fixed) return item.sets
  const change = block.weeks[week - 1]?.setChange ?? 0
  // Never below two sets, unless the week is marked as an easy start.
  return Math.max(Math.min(2, change < -1 ? item.sets - 1 : item.sets), item.sets + change, 1)
}

/** Estimated minutes for a list of items, counting work, rest and setup. */
export function itemMinutes(items: Item[], exerciseFor = (i: Item) => i.ex): number {
  let seconds = 0
  for (const item of items) {
    const ex = getExercise(exerciseFor(item))
    const timed = ex.kind === 'time' || ex.kind === 'carry'
    const work = (timed ? item.hi : item.hi * (ex.repSeconds ?? 4)) * (ex.perSide ? 2 : 1)
    // Loaded lifts need time to change weights and do a few build-up sets. A kettlebell is only picked up.
    const setup = ex.loadOn === 'kettlebell' ? 60 : ex.kind === 'load' ? (item.rest >= 90 ? 240 : 60) : 20
    seconds += setup + item.sets * (work + item.rest)
  }
  return Math.round(seconds / 60)
}

export const estimateMinutes = (block: Block, day: Day, week: number, withOptional = true): number =>
  itemMinutes(planFor(block, day, week).items.filter((i) => withOptional || !i.optional))

const DAY_MS = 86400000
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay()

/** Every session has its own day of the week. */
export const isScheduled = (blocks: Block[]) => blocks.every((b) => b.days.every((d) => d.weekday !== undefined))

/** Days in the order they come round, beginning with the weekday the program starts on. */
export const inOrder = (days: Day[], start?: string): Day[] => {
  const first = start ? weekdayOf(start) : 0
  return [...days].sort((a, b) => (((a.weekday ?? 0) - first + 7) % 7) - (((b.weekday ?? 0) - first + 7) % 7))
}

/** Seven-day stretch since the start that a session was meant for, from 0. Sessions are often a day early or some days late. */
function stretchOf(w: Workout, day: Day, start: string): number {
  const early = (day.weekday! - weekdayOf(w.date) + 7) % 7
  const meant = daysBetween(start, w.date) + (early <= 1 ? early : early - 7)
  return Math.max(0, Math.floor(meant / 7))
}

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY_MS).toISOString().slice(0, 10)
const offsetOf = (d: Day, start: string) => (d.weekday! - weekdayOf(start) + 7) % 7
const weeksOf = (blocks: Block[]) => blocks.flatMap((b) => b.weeks.map((_, i) => ({ block: b, week: i + 1 })))

/** Stretch the logged sessions of a program week were meant for. Undefined when there are none. */
function trainedIn(mine: Workout[], { block, week }: { block: Block; week: number }, start: string): number | undefined {
  const all = mine.filter((w) => w.block === block.id && w.week === week).flatMap((w) => {
    const day = block.days.find((d) => d.id === w.day)
    return day ? [stretchOf(w, day, start)] : []
  })
  return all.length ? Math.min(...all) : undefined
}

/**
 * Where a program with a start date has got to: the program week to train, and the stretch of seven
 * days it falls in. A missed week is not skipped: the program picks up where it was left.
 */
function position(blocks: Block[], mine: Workout[], today: string, start: string): { at: number; stretch: number } {
  const weeks = weeksOf(blocks)
  const now = Math.floor(Math.max(0, daysBetween(start, today)) / 7)
  let at = weeks.findLastIndex((w) => trainedIn(mine, w, start) !== undefined)
  if (at < 0) return { at: 0, stretch: now }
  let stretch = trainedIn(mine, weeks[at]!, start)!
  if (now > stretch) { at++; stretch = now }
  const finished = ({ block, week }: (typeof weeks)[number]) => block.days.every((d) => mine.some((w) => w.block === block.id && w.week === week && w.day === d.id))
  while (at < weeks.length && finished(weeks[at]!)) { at++; stretch++ }
  return { at, stretch }
}

/** The next session of a program with a start date: today's own, then the next one due, then anything missed. */
function nextFromStart(blocks: Block[], mine: Workout[], today: string, start: string): { block: string; week: number; day: string } | null {
  const { at, stretch } = position(blocks, mine, today, start)
  const here = weeksOf(blocks)[at]
  if (!here) return null
  const into = Math.max(0, daysBetween(addDays(start, stretch * 7), today))
  const open = inOrder(here.block.days, start).filter((d) => !mine.some((w) => w.block === here.block.id && w.week === here.week && w.day === d.id))
  const day = open.find((d) => offsetOf(d, start) >= into) ?? open[0]!
  return { block: here.block.id, week: here.week, day: day.id }
}

const plannedIn = (blocks: Block[], workouts: Workout[]) => workouts.filter((w) => !w.deleted && isPlanned(w) && blocks.some((b) => b.id === w.block))

/**
 * Calendar dates of a program with a start date. Later weeks follow on from where the program has
 * got to, so the dates move if a week is missed. Null for a week that passed with nothing logged.
 */
export function calendar(blocks: Block[], workouts: Workout[], today: string, start: string) {
  const mine = plannedIn(blocks, workouts)
  const weeks = weeksOf(blocks)
  const { at, stretch } = position(blocks, mine, today, start)
  /** First date of a program week. */
  const weekStart = (block: string, week: number): string | null => {
    const i = weeks.findIndex((w) => w.block.id === block && w.week === week)
    const n = i < 0 ? undefined : trainedIn(mine, weeks[i]!, start) ?? (i < at ? undefined : stretch + i - at)
    return n === undefined ? null : addDays(start, n * 7)
  }
  return {
    weekStart,
    /** The date a session was done, or else the date it is planned for. */
    dateOf(block: string, week: number, day: Day): string | null {
      const done = mine.find((w) => w.block === block && w.week === week && w.day === day.id)
      if (done) return done.date
      const first = weekStart(block, week)
      return first && day.weekday !== undefined ? addDays(first, offsetOf(day, start)) : null
    },
  }
}

/**
 * The next session of a program with fixed training days and no start date. A program week lasts seven days from its
 * first session, so a missed day can be made up within the week and is dropped after it. Today's own
 * session comes first, then the next one due, then anything missed.
 */
function nextScheduled(blocks: Block[], mine: Workout[], today: string): { block: string; week: number; day: string } | null {
  const weeks = blocks.flatMap((b) => b.weeks.map((_, i) => ({ block: b, week: i + 1 })))
  const logged = (at: number) => mine.filter((w) => w.block === weeks[at]!.block.id && w.week === weeks[at]!.week)
  const weekday = weekdayOf(today)
  let at = Math.max(0, weeks.findLastIndex((_, i) => logged(i).length > 0))
  const done = logged(at)
  if (done.length) {
    const first = done.map((w) => w.date).sort()[0]!
    const own = weeks[at]!.block.days.find((d) => d.weekday === weekday)
    // Today's session was done late last time, so this is already the next round of it.
    const again = own && done.some((w) => w.day === own.id && daysBetween(w.date, today) >= 4)
    if (daysBetween(first, today) >= 7 || again) at++
  }
  for (; at < weeks.length; at++) {
    const { block, week } = weeks[at]!
    const had = new Set(logged(at).map((w) => w.day))
    const open = block.days.filter((d) => !had.has(d.id))
    const day = open.find((d) => d.weekday! >= weekday) ?? open[0]
    if (day) return { block: block.id, week, day: day.id }
  }
  return null
}

/**
 * The next session to do. It looks at the week last trained first, then moves forward.
 * Starting a session in a later week leaves the skipped ones behind. Null once nothing is left ahead.
 */
export function nextSession(blocks: Block[], workouts: Workout[], today?: string, start?: string): { block: string; week: number; day: string } | null {
  const mine = plannedIn(blocks, workouts)
  if (today && isScheduled(blocks)) return start ? nextFromStart(blocks, mine, today, start) : nextScheduled(blocks, mine, today)
  const done = new Set(mine.map((w) => `${w.block}:${w.week}:${w.day}`))
  const last = mine.sort((a, b) => b.startedAt - a.startedAt)[0]
  const from = last ? blocks.findIndex((b) => b.id === last.block) : 0
  for (const block of blocks.slice(from)) {
    for (let week = last?.block === block.id ? last.week : 1; week <= block.weeks.length; week++) {
      for (const d of block.days) if (!done.has(`${block.id}:${week}:${d.id}`)) return { block: block.id, week, day: d.id }
    }
  }
  return null
}

/** Swaps marked to keep, taken from the latest earlier session of the same day. */
export function carriedSwaps(workouts: Workout[], blockId: string, day: string): Workout['swaps'] {
  const last = workouts
    .filter((w) => !w.deleted && w.block === blockId && w.day === day)
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  return Object.fromEntries(Object.entries(last?.swaps ?? {}).filter(([, s]) => s.keep))
}

/** Earlier sessions that included this exercise, newest first. */
export function pastSessions(ex: string, before: Workout, workouts: Workout[], sets: SetLog[]): { at: number; sets: SetLog[] }[] {
  const when = new Map(
    workouts.filter((w) => !w.deleted && w.id !== before.id && w.startedAt < before.startedAt).map((w) => [w.id, w.startedAt]),
  )
  const found = new Map<string, SetLog[]>()
  for (const s of sets) {
    if (s.ex !== ex || s.deleted || !when.has(s.workout)) continue
    found.set(s.workout, [...(found.get(s.workout) ?? []), s])
  }
  return [...found]
    .map(([id, list]) => ({ at: when.get(id)!, sets: list.sort((a, b) => a.n - b.n) }))
    .sort((a, b) => b.at - a.at)
}
