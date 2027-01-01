import type { SetLog, Settings, Workout } from '../shared/types.ts'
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

export function parseWorkout(v: unknown): Workout {
  const r = obj(v, 'workout')
  const swaps: Workout['swaps'] = {}
  for (const [k, s] of Object.entries(obj(r.swaps, 'swaps')).slice(0, 50)) {
    const o = obj(s, 'swap')
    swaps[id(k, 'swap item')] = { ex: id(o.ex, 'swap exercise'), keep: bool(o.keep, 'swap keep') }
  }
  const date = str(r.date, 'date')
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) fail('date')
  return {
    id: id(r.id, 'id'), block: id(r.block, 'block'), week: int(r.week, 'week', 1, 60), day: id(r.day, 'day'), date,
    startedAt: time(r.startedAt, 'start'), finishedAt: opt(r.finishedAt, (x) => time(x, 'finish')),
    effort: opt(r.effort, (x) => int(x, 'effort', 1, 10)), notes: str(r.notes, 'notes', 5000), swaps,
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

export function parseSync(v: unknown): { workouts: Workout[]; sets: SetLog[] } {
  const r = obj(v, 'request')
  return {
    workouts: list(r.workouts, 'workouts', 2000).map(parseWorkout),
    sets: list(r.sets, 'sets', 20000).map(parseSet),
  }
}

export function parseSettings(v: unknown): Settings {
  const r = obj(v, 'settings')
  const known = new Set(EQUIPMENT.map((e) => e.id))
  const dumbbells = list(r.dumbbells, 'dumbbells', 60).map((d) => num(d, 'dumbbell weight', 0.5, 300))
  return {
    ready: bool(r.ready, 'ready'),
    unit: r.unit === 'lb' || r.unit === 'kg' ? r.unit : fail('unit'),
    smallestPlate: num(r.smallestPlate, 'smallest plate', 0.25, 45),
    dumbbells: [...new Set(dumbbells)].sort((a, b) => a - b),
    stackStep: num(r.stackStep, 'stack step', 0.5, 50),
    equipment: list(r.equipment, 'equipment', 100).map((e) => str(e, 'equipment')).filter((e) => known.has(e)),
  }
}

export function parsePassword(v: unknown): string {
  return str(obj(v, 'request').password, 'password', 200)
}
