import type { Block, CheckIn, Cycle, Day, DayType, Goal, Item, Max, Plan, ProgramType, SetLog, Settings, Workout } from '../shared/types.ts'
import { EQUIPMENT } from '../shared/exercises.ts'

export class BadInput extends Error {}

type Raw = Record<string, unknown>
const fail = (what: string): never => { throw new BadInput(`Invalid ${what}`) }

const obj = (v: unknown, what: string): Raw =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : fail(what)
const list = (v: unknown, what: string, max: number): unknown[] =>
  Array.isArray(v) && v.length <= max ? v : fail(what)
const str = (v: unknown, what: string, max = 64): string =>
  typeof v === 'string' && v.length <= max ? v : fail(what)
const id = (v: unknown, what: string): string => str(v, what) || fail(what)
const num = (v: unknown, what: string, min: number, max: number): number =>
  typeof v === 'number' && v >= min && v <= max ? v : fail(what)
const int = (v: unknown, what: string, min: number, max: number): number =>
  Number.isInteger(v) ? num(v, what, min, max) : fail(what)
const bool = (v: unknown, what: string): boolean => (typeof v === 'boolean' ? v : fail(what))
const opt = <T>(v: unknown, read: (v: unknown) => T): T | null => (v === null ? null : read(v))
const time = (v: unknown, what: string) => int(v, what, 0, 1e14)

const day = (v: unknown): string => {
  const date = str(v, 'date')
  return /^\d{4}-\d\d-\d\d$/.test(date) ? date : fail('date')
}

const DAY_SECONDS = 86400
const maybe = <T>(v: unknown, read: (v: unknown) => T): T | undefined => (v === undefined ? undefined : read(v))
/** Leave out absent fields, so a stored record reads back exactly as it was sent. */
const tidy = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

function parseItem(v: unknown): Item {
  const r = obj(v, 'plan item')
  const lo = int(r.lo, 'low target', 1, DAY_SECONDS)
  return tidy<Item>({
    id: id(r.id, 'plan item id'), ex: id(r.ex, 'plan exercise'), sets: int(r.sets, 'planned sets', 1, 20),
    lo, hi: int(r.hi, 'high target', lo, DAY_SECONDS), rest: int(r.rest, 'rest', 0, 1800),
    rir: maybe(r.rir, (x) => {
      const [a, b] = list(x, 'effort target', 2)
      const low = int(a, 'effort target', 0, 10)
      return [low, int(b, 'effort target', low, 10)]
    }),
    pair: maybe(r.pair, (x) => id(x, 'pair')), optional: maybe(r.optional, (x) => bool(x, 'optional')),
    fixed: maybe(r.fixed, (x) => bool(x, 'fixed')), note: maybe(r.note, (x) => str(x, 'item note', 500)),
    why: maybe(r.why, (x) => str(x, 'item reason', 500)),
    weights: maybe(r.weights, (x) => list(x, 'set weights', 50).map((w) => opt(w, (y) => num(y, 'set weight', 0, 2000)))),
  })
}

const dayType = (v: unknown): Day['type'] => (v === 'Lift' || v === 'Condition' ? v : fail('day type'))
const parseItems = (v: unknown) => list(v, 'plan items', 40).map(parseItem)

function parsePlan(v: unknown): Plan {
  const r = obj(v, 'plan')
  return tidy<Plan>({
    name: str(r.name, 'plan name'), type: dayType(r.type), items: parseItems(r.items),
    minutes: maybe(r.minutes, (x) => int(x, 'session minutes', 1, 300)), left: maybe(r.left, parseItems),
  })
}

function parseBlock(v: unknown): Block {
  const r = obj(v, 'block')
  return tidy<Block>({
    id: id(r.id, 'block id'), name: str(r.name, 'block name'), aim: maybe(r.aim, (x) => str(x, 'block aim', 500)),
    weeks: list(r.weeks, 'weeks', 12).map((w) => {
      const o = obj(w, 'week')
      return tidy({ note: str(o.note, 'week note', 500), setChange: int(o.setChange, 'set change', -5, 5), cardio: maybe(o.cardio, (x) => int(x, 'cardio goal', 0, 3000)) })
    }),
    days: list(r.days, 'days', 7).map((d) => {
      const o = obj(d, 'day')
      return tidy<Day>({
        id: id(o.id, 'day id'), name: str(o.name, 'day name'), type: dayType(o.type), aim: str(o.aim, 'day aim', 500), items: parseItems(o.items),
        weekday: maybe(o.weekday, (x) => int(x, 'weekday', 0, 6)),
      })
    }),
  })
}

const GOALS: Goal[] = ['health', 'weight', 'rotation', 'mobility', 'strength', 'muscle']
const PROGRAMS: ProgramType[] = ['general', 'powerlifting', 'golf', 'kettlebell']
const DAY_TYPES: DayType[] = ['lower', 'upper', 'arms', 'full', 'kettlebell', 'bodyweight', 'golf', 'cardio', 'off']
const oneOf = <T extends string>(v: unknown, all: T[], what: string): T => (all.includes(v as T) ? (v as T) : fail(what))

function parseMaxes(v: unknown): Record<string, Max> {
  const entries = list(Object.entries(obj(v, 'maxes')), 'maxes', 100) as [string, unknown][]
  return Object.fromEntries(entries.map(([ex, m]) => {
    const o = obj(m, 'max')
    return [id(ex, 'max lift'), tidy<Max>({
      weight: num(o.weight, 'max weight', 1, 2000), reps: int(o.reps, 'max reps', 1, 12),
      at: time(o.at, 'max time'), old: maybe(o.old, (x) => bool(x, 'max age')),
    })]
  }))
}

export function parseCycle(v: unknown): Cycle {
  const r = obj(v, 'cycle')
  const i = obj(r.inputs, 'cycle inputs')
  return tidy<Cycle>({
    id: id(r.id, 'id'), createdAt: time(r.createdAt, 'creation time'), start: maybe(r.start, day),
    inputs: tidy<Cycle['inputs']>({
      goals: list(i.goals, 'goals', GOALS.length).map((g) => (GOALS.includes(g as Goal) ? (g as Goal) : fail('goal'))),
      days: int(i.days, 'days per week', 2, 7), minutes: int(i.minutes, 'session length', 30, 120),
      returning: bool(i.returning, 'training history'),
      cardio: maybe(i.cardio, (x) => id(x, 'cardio choice')), cardioGoal: maybe(i.cardioGoal, (x) => int(x, 'cardio goal', 0, 3000)),
      liftOnly: maybe(i.liftOnly, (x) => bool(x, 'lifting days')), armDays: maybe(i.armDays, (x) => int(x, 'arm days', 0, 2)),
      program: maybe(i.program, (x) => oneOf(x, PROGRAMS, 'program type')),
      week: maybe(i.week, (x) => {
        const week = list(x, 'training week', 7).map((d) => oneOf(d, DAY_TYPES, 'day of the week'))
        return week.length === 7 ? week : fail('training week')
      }),
      avoid: maybe(i.avoid, (x) => list(x, 'patterns to avoid', 30).map((a) => id(a, 'pattern to avoid'))),
    }),
    blocks: list(r.blocks, 'blocks', 12).map(parseBlock),
    changes: list(r.changes, 'changes', 500).map((c) => {
      const o = obj(c, 'change')
      return { at: time(o.at, 'change time'), block: id(o.block, 'change block'), reason: str(o.reason, 'change reason', 500) }
    }),
    answered: maybe(r.answered, (x) => list(x, 'answered sessions', 1000).map((b) => id(b, 'answered session'))),
    maxes: maybe(r.maxes, parseMaxes),
    reviewed: maybe(r.reviewed, (x) => list(x, 'reviewed blocks', 12).map((b) => id(b, 'reviewed block'))),
    deleted: bool(r.deleted, 'deleted'), updatedAt: time(r.updatedAt, 'update time'),
  })
}

export function parseWorkout(v: unknown): Workout {
  const r = obj(v, 'workout')
  const swaps: Workout['swaps'] = {}
  for (const [k, s] of Object.entries(obj(r.swaps, 'swaps')).slice(0, 50)) {
    const o = obj(s, 'swap')
    swaps[id(k, 'swap item')] = { ex: id(o.ex, 'swap exercise'), keep: bool(o.keep, 'swap keep') }
  }
  return {
    id: id(r.id, 'id'), block: id(r.block, 'block'), week: int(r.week, 'week', 1, 60), day: id(r.day, 'day'), date: day(r.date),
    startedAt: time(r.startedAt, 'start'), finishedAt: opt(r.finishedAt, (x) => time(x, 'finish')),
    effort: opt(r.effort, (x) => int(x, 'effort', 1, 10)), notes: str(r.notes, 'notes', 5000), swaps,
    plan: r.plan === undefined ? null : opt(r.plan, parsePlan),
    deleted: bool(r.deleted, 'deleted'), updatedAt: time(r.updatedAt, 'update time'),
  }
}

export function parseSet(v: unknown): SetLog {
  const r = obj(v, 'set')
  return {
    id: id(r.id, 'id'), workout: id(r.workout, 'workout'), item: id(r.item, 'item'), ex: id(r.ex, 'exercise'),
    n: int(r.n, 'set number', 1, 50),
    weight: opt(r.weight, (x) => num(x, 'weight', 0, 2000)), reps: opt(r.reps, (x) => int(x, 'reps', 0, 1000)),
    seconds: opt(r.seconds, (x) => int(x, 'seconds', 0, 36000)), rir: opt(r.rir, (x) => int(x, 'reps in reserve', 0, 10)),
    deleted: bool(r.deleted, 'deleted'), updatedAt: time(r.updatedAt, 'update time'),
  }
}

export function parseCheckIn(v: unknown): CheckIn {
  const r = obj(v, 'check-in')
  const n = (x: unknown, what: string, min: number, max: number) => opt(x, (y) => num(y, what, min, max))
  return {
    id: id(r.id, 'id'), date: day(r.date), weight: n(r.weight, 'body weight', 1, 1500), waist: n(r.waist, 'waist', 1, 500),
    speed: n(r.speed, 'speed', 1, 400), toes: n(r.toes, 'toe reach', -100, 100), turn: n(r.turn, 'trunk turn', 0, 180),
    deleted: bool(r.deleted, 'deleted'), updatedAt: time(r.updatedAt, 'update time'),
  }
}

export function parseSync(v: unknown): { workouts: Workout[]; sets: SetLog[]; cycles: Cycle[]; checkins: CheckIn[] } {
  const r = obj(v, 'request')
  return {
    workouts: list(r.workouts, 'workouts', 2000).map(parseWorkout),
    sets: list(r.sets, 'sets', 20000).map(parseSet),
    cycles: list(r.cycles ?? [], 'cycles', 200).map(parseCycle),
    checkins: list(r.checkins ?? [], 'check-ins', 5000).map(parseCheckIn),
  }
}

export function parseSettings(v: unknown): Settings {
  const r = obj(v, 'settings')
  const known = new Set(EQUIPMENT.map((e) => e.id))
  const weights = (x: unknown, what: string) => [...new Set(list(x, what, 60).map((d) => num(d, `${what} weight`, 0.5, 300)))].sort((a, b) => a - b)
  return {
    ready: bool(r.ready, 'ready'),
    unit: r.unit === 'lb' || r.unit === 'kg' ? r.unit : fail('unit'),
    smallestPlate: num(r.smallestPlate, 'smallest plate', 0.25, 45),
    dumbbells: weights(r.dumbbells, 'dumbbell'),
    kettlebells: weights(r.kettlebells ?? [], 'kettlebell'),
    kettlebellPairs: weights(r.kettlebellPairs ?? [], 'kettlebell pair'),
    stackStep: num(r.stackStep, 'stack step', 0.5, 50),
    equipment: list(r.equipment, 'equipment', 100).map((e) => str(e, 'equipment')).filter((e) => known.has(e)),
  }
}

export function parsePassword(v: unknown): string {
  return str(obj(v, 'request').password, 'password', 200)
}

export const parseProfileId = (v: unknown): string => id(obj(v, 'request').profile, 'profile')

export function parseName(v: unknown): string {
  const name = str(obj(v, 'request').name, 'name', 200).trim().replace(/\s+/g, ' ')
  if (!name || name.length > 30) throw new BadInput('Use a name of 1 to 30 characters.')
  return name
}
