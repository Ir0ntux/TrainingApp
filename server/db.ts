import { mkdirSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { CheckIn, Cycle, Profile, SetLog, Settings, State, Workout } from '../shared/types.ts'
import { DEFAULT_SETTINGS, EQUIPMENT, LEFT_OUT, USUAL, equipmentFor } from '../shared/exercises.ts'

/** Owner of everything logged before profiles existed. */
export const FIRST = 'first'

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
  // Profiles. Keys include the owner, so one person's record can never overwrite another's.
  `CREATE TABLE profiles (id TEXT PRIMARY KEY, name TEXT NOT NULL, password TEXT, createdAt INTEGER NOT NULL) STRICT;
   INSERT INTO profiles SELECT '${FIRST}', '', (SELECT value FROM kv WHERE key = 'password'), 0
     WHERE EXISTS (SELECT 1 FROM kv) OR EXISTS (SELECT 1 FROM workouts) OR EXISTS (SELECT 1 FROM cycles) OR EXISTS (SELECT 1 FROM checkins);
   DELETE FROM kv WHERE key = 'password';
   ALTER TABLE sessions ADD COLUMN profile TEXT NOT NULL DEFAULT '${FIRST}';

   CREATE TABLE new_workouts (
     profile TEXT NOT NULL, id TEXT NOT NULL, block TEXT NOT NULL, week INTEGER NOT NULL, day TEXT NOT NULL,
     date TEXT NOT NULL, startedAt INTEGER NOT NULL, finishedAt INTEGER, effort INTEGER,
     notes TEXT NOT NULL, swaps TEXT NOT NULL, plan TEXT, deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL,
     PRIMARY KEY (profile, id)
   ) STRICT;
   INSERT INTO new_workouts SELECT '${FIRST}', id, block, week, day, date, startedAt, finishedAt, effort, notes, swaps, plan, deleted, updatedAt FROM workouts;
   DROP TABLE workouts;
   ALTER TABLE new_workouts RENAME TO workouts;

   CREATE TABLE new_sets (
     profile TEXT NOT NULL, id TEXT NOT NULL, workout TEXT NOT NULL, item TEXT NOT NULL, ex TEXT NOT NULL, n INTEGER NOT NULL,
     weight REAL, reps INTEGER, seconds INTEGER, rir INTEGER,
     deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL, PRIMARY KEY (profile, id)
   ) STRICT;
   INSERT INTO new_sets SELECT '${FIRST}', id, workout, item, ex, n, weight, reps, seconds, rir, deleted, updatedAt FROM sets;
   DROP TABLE sets;
   ALTER TABLE new_sets RENAME TO sets;

   CREATE TABLE new_cycles (profile TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updatedAt INTEGER NOT NULL, PRIMARY KEY (profile, id)) STRICT;
   INSERT INTO new_cycles SELECT '${FIRST}', id, data, updatedAt FROM cycles;
   DROP TABLE cycles;
   ALTER TABLE new_cycles RENAME TO cycles;

   CREATE TABLE new_checkins (profile TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, updatedAt INTEGER NOT NULL, PRIMARY KEY (profile, id)) STRICT;
   INSERT INTO new_checkins SELECT '${FIRST}', id, data, updatedAt FROM checkins;
   DROP TABLE checkins;
   ALTER TABLE new_checkins RENAME TO checkins;`,
]

const WORKOUT_COLS = ['profile', 'id', 'block', 'week', 'day', 'date', 'startedAt', 'finishedAt', 'effort', 'notes', 'swaps', 'plan', 'deleted', 'updatedAt'] as const
const SET_COLS = ['profile', 'id', 'workout', 'item', 'ex', 'n', 'weight', 'reps', 'seconds', 'rir', 'deleted', 'updatedAt'] as const

/** Insert, or overwrite only when the incoming edit is at least as new. */
const upsert = (table: string, cols: readonly string[]) =>
  `INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})
   ON CONFLICT(profile, id) DO UPDATE SET ${cols.slice(2).map((c) => `${c}=excluded.${c}`).join(',')}
   WHERE excluded.updatedAt >= ${table}.updatedAt`

export type Store = ReturnType<typeof openStore>

export function openStore(file: string) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  if (version > 0 && version < MIGRATIONS.length && file !== ':memory:') {
    // An update is about to change how data is stored. Keep the database as it was.
    const copy = `${file}.before-update-${version}`
    rmSync(copy, { force: true })
    db.prepare('VACUUM INTO ?').run(copy)
  }
  for (let v = version; v < MIGRATIONS.length; v++) {
    db.exec(`BEGIN; ${MIGRATIONS[v]} PRAGMA user_version = ${v + 1}; COMMIT;`)
  }

  const putWorkout = db.prepare(upsert('workouts', WORKOUT_COLS))
  const putSet = db.prepare(upsert('sets', SET_COLS))

  const putCycle = db.prepare(upsert('cycles', ['profile', 'id', 'data', 'updatedAt']))
  const putCheckIn = db.prepare(upsert('checkins', ['profile', 'id', 'data', 'updatedAt']))

  const getKv = (key: string): string | null =>
    (db.prepare('SELECT value FROM kv WHERE key = ?').get(key) as { value: string } | undefined)?.value ?? null
  const setKv = (key: string, value: string) =>
    db.prepare('INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value)

  const stored = (): Partial<Settings> => JSON.parse(getKv('settings') ?? '{}')
  /**
   * Equipment left out by anyone who has not chosen for themselves. A gym saved when everyone shared
   * one equipment list keeps what it did not have, apart from equipment the app did not know then.
   */
  const usualLeftOut = (): string[] => {
    const kept = getKv('left-out')
    if (kept) return JSON.parse(kept)
    const { ready, equipment, kettlebells } = stored()
    if (!ready || !equipment) return LEFT_OUT
    const unknown = kettlebells ? ['kbpair'] : ['kbpair', 'kettlebells', 'nordic']
    return EQUIPMENT.map((e) => e.id).filter((e) => !equipment.includes(e) && !unknown.includes(e))
  }
  const getSettings = (profile = ''): Settings => {
    const own = getKv(`left-out:${profile}`)
    const s = stored()
    const all = { ...DEFAULT_SETTINGS, ...USUAL[s.unit ?? 'lb'], ...s, ready: true }
    return { ...all, equipment: equipmentFor(own ? JSON.parse(own) : usualLeftOut(), all.kettlebellPairs) }
  }

  const unitLocked = () => !!db.prepare('SELECT 1 FROM sets WHERE weight IS NOT NULL AND deleted = 0 LIMIT 1').get()
  const getProfiles = (): Profile[] =>
    db.prepare('SELECT id, name, password FROM profiles ORDER BY createdAt, rowid').all()
      .map((r) => ({ id: r.id as string, name: r.name as string, claimed: r.password !== null }))

  return {
    unitLocked, getProfiles,
    addProfile(id: string, name: string) {
      db.prepare('INSERT INTO profiles VALUES (?, ?, NULL, ?)').run(id, name, Date.now())
    },
    renameProfile: (id: string, name: string) => db.prepare('UPDATE profiles SET name = ? WHERE id = ?').run(name, id),
    /** Only a profile nobody has used yet can be removed. Returns whether it was. */
    removeUnused: (id: string): boolean => db.prepare(`DELETE FROM profiles WHERE id = ? AND password IS NULL
      AND ${['workouts', 'sets', 'cycles', 'checkins'].map((t) => `NOT EXISTS (SELECT 1 FROM ${t} WHERE profile = profiles.id)`).join(' AND ')}`).run(id).changes > 0,
    db, getKv, setKv, getSettings,
    /** Weights are saved for everyone, and equipment for this person only. */
    saveSettings(profile: string, { equipment, ...shared }: Settings) {
      if (!getKv('left-out')) setKv('left-out', JSON.stringify(usualLeftOut()))
      setKv('settings', JSON.stringify(shared))
      // What is left out is stored, so equipment added in a later version is available to everyone.
      setKv(`left-out:${profile}`, JSON.stringify(EQUIPMENT.map((e) => e.id).filter((e) => e !== 'kbpair' && !equipment.includes(e))))
    },
    getState(profile: string): State {
      const workouts = db.prepare('SELECT * FROM workouts WHERE profile = ?').all(profile).map(({ profile: _, ...r }) => ({
        ...r, swaps: JSON.parse(r.swaps as string), plan: r.plan && JSON.parse(r.plan as string), deleted: !!r.deleted,
      })) as unknown as Workout[]
      const sets = db.prepare('SELECT * FROM sets WHERE profile = ?').all(profile).map(({ profile: _, ...r }) => ({ ...r, deleted: !!r.deleted })) as unknown as SetLog[]
      const read = <T>(table: string) => db.prepare(`SELECT data FROM ${table} WHERE profile = ?`).all(profile).map((r) => JSON.parse(r.data as string) as T)
      return { settings: getSettings(profile), unitLocked: unitLocked(), workouts, sets, cycles: read<Cycle>('cycles'), checkins: read<CheckIn>('checkins') }
    },
    sync(profile: string, workouts: Workout[], sets: SetLog[], cycles: Cycle[] = [], checkins: CheckIn[] = []) {
      db.exec('BEGIN IMMEDIATE')
      try {
        for (const w of workouts) {
          putWorkout.run(profile, w.id, w.block, w.week, w.day, w.date, w.startedAt, w.finishedAt, w.effort, w.notes, JSON.stringify(w.swaps), w.plan && JSON.stringify(w.plan), +w.deleted, w.updatedAt)
        }
        for (const s of sets) {
          putSet.run(profile, s.id, s.workout, s.item, s.ex, s.n, s.weight, s.reps, s.seconds, s.rir, +s.deleted, s.updatedAt)
        }
        for (const c of cycles) putCycle.run(profile, c.id, JSON.stringify(c), c.updatedAt)
        for (const c of checkins) putCheckIn.run(profile, c.id, JSON.stringify(c), c.updatedAt)
        db.exec('COMMIT')
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
    close: () => db.close(),
  }
}
