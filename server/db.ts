import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { CheckIn, Cycle, SetLog, Settings, State, Workout } from '../shared/types.ts'
import { DEFAULT_SETTINGS } from '../shared/exercises.ts'

const MIGRATIONS = [
  `CREATE TABLE workouts (
     id TEXT PRIMARY KEY, block TEXT NOT NULL, week INTEGER NOT NULL, day TEXT NOT NULL,
     date TEXT NOT NULL, startedAt INTEGER NOT NULL, finishedAt INTEGER, effort INTEGER,
     notes TEXT NOT NULL, swaps TEXT NOT NULL, deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL
   ) STRICT;
   CREATE TABLE sets (
     id TEXT PRIMARY KEY, workout TEXT NOT NULL, item TEXT NOT NULL, ex TEXT NOT NULL, n INTEGER NOT NULL,
     weight REAL, reps INTEGER, seconds INTEGER, rir INTEGER,
     deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX sets_workout ON sets(workout);
   CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
   CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;`,
  `ALTER TABLE workouts ADD COLUMN plan TEXT;
   CREATE TABLE cycles (id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL) STRICT;`,
  `CREATE TABLE checkins (id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL) STRICT;`,
]

const WORKOUT_COLS = ['id', 'block', 'week', 'day', 'date', 'startedAt', 'finishedAt', 'effort', 'notes', 'swaps', 'plan', 'deleted', 'updatedAt'] as const
const SET_COLS = ['id', 'workout', 'item', 'ex', 'n', 'weight', 'reps', 'seconds', 'rir', 'deleted', 'updatedAt'] as const

/** Insert, or overwrite only when the incoming edit is at least as new. */
const upsert = (table: string, cols: readonly string[]) =>
  `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
   ON CONFLICT(id) DO UPDATE SET ${cols.slice(1).map((c) => `${c}=excluded.${c}`).join(',')}
   WHERE excluded.updatedAt >= ${table}.updatedAt`

export type Store = ReturnType<typeof openStore>

export function openStore(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec(`BEGIN; ${MIGRATIONS[v]} PRAGMA user_version = ${v + 1}; COMMIT;`)
  }

  const putWorkout = db.prepare(upsert('workouts', WORKOUT_COLS))
  const putSet = db.prepare(upsert('sets', SET_COLS))

  const putCycle = db.prepare(upsert('cycles', ['id', 'data', 'updatedAt']))
  const putCheckIn = db.prepare(upsert('checkins', ['id', 'data', 'updatedAt']))

  const getKv = (key: string): string | null =>
    (db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null
  const setKv = (key: string, value: string) =>
    db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)

  const getSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...JSON.parse(getKv('settings') ?? '{}') })

  return {
    db, getKv, setKv, getSettings,
    saveSettings: (s: Settings) => setKv('settings', JSON.stringify(s)),
    getState(): State {
      const workouts = db.prepare('SELECT * FROM workouts').all().map((r) => ({
        ...r, swaps: JSON.parse(r.swaps as string), plan: r.plan && JSON.parse(r.plan as string), deleted: !!r.deleted,
      })) as unknown as Workout[]
      const sets = db.prepare('SELECT * FROM sets').all().map((r) => ({ ...r, deleted: !!r.deleted })) as unknown as SetLog[]
      const read = <T>(table: string) => db.prepare(`SELECT data FROM ${table}`).all().map((r) => JSON.parse(r.data as string) as T)
      return { settings: getSettings(), workouts, sets, cycles: read<Cycle>('cycles'), checkins: read<CheckIn>('checkins') }
    },
    sync(workouts: Workout[], sets: SetLog[], cycles: Cycle[] = [], checkins: CheckIn[] = []) {
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const w of workouts) {
          putWorkout.run(w.id, w.block, w.week, w.day, w.date, w.startedAt, w.finishedAt, w.effort, w.notes, JSON.stringify(w.swaps), w.plan && JSON.stringify(w.plan), +w.deleted, w.updatedAt)
        }
        for (const s of sets) {
          putSet.run(s.id, s.workout, s.item, s.ex, s.n, s.weight, s.reps, s.seconds, s.rir, +s.deleted, s.updatedAt)
        }
        for (const c of cycles) putCycle.run(c.id, JSON.stringify(c), c.updatedAt)
        for (const c of checkins) putCheckIn.run(c.id, JSON.stringify(c), c.updatedAt)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    close: () => db.close(),
  }
}
