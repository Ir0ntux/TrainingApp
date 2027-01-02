import { useEffect, useReducer } from 'preact/hooks'
import type { CheckIn, Cycle, Profile, SetLog, Settings, State, Workout } from '../../shared/types.ts'
import { DEFAULT_SETTINGS } from '../../shared/exercises.ts'
import { stopTimer } from './timer.ts'

/*
 * Every edit is written to the phone first, then sent to the server. Records stay marked
 * `dirty` on the phone until the server has accepted that exact version. Each profile has its
 * own database on the phone, so entries still waiting for one person never reach another.
 */
type Row =
  | { kind: 'workout'; rec: Workout; dirty: boolean }
  | { kind: 'set'; rec: SetLog; dirty: boolean }
  | { kind: 'cycle'; rec: Cycle; dirty: boolean }
  | { kind: 'checkin'; rec: CheckIn; dirty: boolean }

type Auth = 'loading' | 'setup' | 'login' | 'in' | 'unreachable'

const rows = new Map<string, Row>()
export const app = {
  auth: 'loading' as Auth,
  /** Who is signed in on this phone. */
  profile: null as Profile | null,
  profiles: [] as Profile[],
  settings: DEFAULT_SETTINGS,
  unitLocked: false,
  /** Goes up when someone else's change to the shared gym arrives. */
  gymRevision: 0,
  workouts: [] as Workout[],
  sets: [] as SetLog[],
  cycles: [] as Cycle[],
  checkins: [] as CheckIn[],
  pending: 0,
  offline: false,
  error: '',
}

const listeners = new Set<() => void>()
function changed() {
  app.workouts = []
  app.sets = []
  app.cycles = []
  app.checkins = []
  app.pending = 0
  for (const r of rows.values()) {
    if (r.kind === 'workout') app.workouts.push(r.rec)
    else if (r.kind === 'set') app.sets.push(r.rec)
    else if (r.kind === 'cycle') app.cycles.push(r.rec)
    else app.checkins.push(r.rec)
    if (r.dirty) app.pending++
  }
  for (const l of listeners) l()
}
export function useApp() {
  const [, force] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    const l = () => force(undefined as never)
    listeners.add(l)
    // Effects run after the first paint, so catch anything that changed before this listener existed.
    l()
    return () => { listeners.delete(l) }
  }, [])
  return app
}

// Phone storage
/** The profile that data logged before profiles existed belongs to. */
const FIRST = 'first'
const open = (profile: string): Promise<IDBDatabase> => new Promise((resolve, reject) => {
  const req = indexedDB.open(profile === FIRST ? 'training' : `training-${profile}`, 1)
  req.onupgradeneeded = () => {
    req.result.createObjectStore('rows', { keyPath: 'rec.id' })
    req.result.createObjectStore('meta')
  }
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
/** Empty after signing out. Missing on a phone last used before profiles existed. */
let active = localStorage.getItem('profile') ?? FIRST
let opened = open(active || FIRST)
/** Whether this phone holds the active profile's data, so it can work without the server. */
let known = false

async function write(run: (rows: IDBObjectStore, meta: IDBObjectStore) => void): Promise<void> {
  const tx = (await opened).transaction(['rows', 'meta'], 'readwrite')
  run(tx.objectStore('rows'), tx.objectStore('meta'))
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = tx.onabort = () => reject(tx.error)
  })
}
async function readAll(): Promise<{ rows: Row[]; settings?: Settings; profile?: Profile }> {
  const tx = (await opened).transaction(['rows', 'meta'])
  const all = tx.objectStore('rows').getAll()
  const settings = tx.objectStore('meta').get('settings')
  const profile = tx.objectStore('meta').get('profile')
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve({ rows: all.result, settings: settings.result, profile: profile.result })
    tx.onerror = () => reject(tx.error)
  })
}

/** Show what this phone holds for the active profile. */
async function load() {
  const from = active
  const local: Awaited<ReturnType<typeof readAll>> = await readAll().catch(() => ({ rows: [] }))
  if (from !== active) return
  for (const r of local.rows) rows.set(r.rec.id, r)
  known = !!local.settings
  app.settings = { ...DEFAULT_SETTINGS, ...local.settings }
  app.profile = local.profile ?? null
}

async function switchTo(profile: Profile) {
  if (profile.id !== active) {
    rows.clear()
    stopTimer()
    active = profile.id
    opened = open(active)
    await load()
  }
  localStorage.setItem('profile', active)
  app.profile = profile
}

// Server
class ApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method, signal: AbortSignal.timeout(15000),
      headers: { 'x-profile': active, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    app.offline = true
    throw new ApiError(0, 'Cannot reach your server. Check that you are on your home network.')
  }
  // Anything that is not our own JSON came from something in between, such as a proxy.
  const data = await res.json().catch(() => null)
  if (data === null || res.status >= 502) {
    app.offline = true
    throw new ApiError(0, 'Your server is not answering.')
  }
  app.offline = false
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'Something went wrong.')
  return data
}

function save(row: Row) {
  rows.set(row.rec.id, row)
  app.error = ''
  write((r) => r.put(row)).catch(() => {
    app.error = 'This phone could not store your last entry. Keep the app open until it reaches the server.'
    changed()
  })
  changed()
  void flush()
}
const stamp = (previous = 0) => Math.max(Date.now(), previous + 1)
export const saveWorkout = (w: Workout) =>
  save({ kind: 'workout', rec: { ...w, updatedAt: stamp(w.updatedAt) }, dirty: true })
export const saveSet = (s: SetLog) =>
  save({ kind: 'set', rec: { ...s, updatedAt: stamp(s.updatedAt) }, dirty: true })
export const saveCycle = (c: Cycle) =>
  save({ kind: 'cycle', rec: { ...c, updatedAt: stamp(c.updatedAt) }, dirty: true })
export const saveCheckIn = (c: CheckIn) =>
  save({ kind: 'checkin', rec: { ...c, updatedAt: stamp(c.updatedAt) }, dirty: true })

let sending = false
export async function flush(): Promise<void> {
  const batch = [...rows.values()].filter((r) => r.dirty)
  if (sending || app.auth !== 'in' || !batch.length) return
  sending = true
  const from = active
  let sent = false
  try {
    await api('POST', '/api/sync', {
      workouts: batch.filter((r) => r.kind === 'workout').map((r) => r.rec),
      sets: batch.filter((r) => r.kind === 'set').map((r) => r.rec),
      cycles: batch.filter((r) => r.kind === 'cycle').map((r) => r.rec),
      checkins: batch.filter((r) => r.kind === 'checkin').map((r) => r.rec),
    })
    sent = true
    // An entry edited while the request was in flight stays marked for the next one.
    const done = batch.filter((r) => rows.get(r.rec.id) === r).map((r): Row => ({ ...r, dirty: false }))
    for (const r of done) rows.set(r.rec.id, r)
    if (done.length) await write((store) => { for (const r of done) store.put(r) })
  } catch (e) {
    if (from !== active) return
    if (e instanceof ApiError && e.status === 401) {
      app.auth = 'login'
      void refresh()
    }
    if (e instanceof ApiError && e.status > 0 && e.status !== 401) app.error = `The server refused the last save: ${e.message}`
  } finally {
    sending = false
    changed()
  }
  if (sent) void flush()
}

/** Take the server's copy, keeping and resending anything newer on this phone. */
async function pull() {
  const from = active
  const state = await api<State>('GET', '/api/state')
  if (from !== active) return
  const incoming = new Map<string, Row>([
    ...state.workouts.map((rec): [string, Row] => [rec.id, { kind: 'workout', rec, dirty: false }]),
    ...state.sets.map((rec): [string, Row] => [rec.id, { kind: 'set', rec, dirty: false }]),
    ...state.cycles.map((rec): [string, Row] => [rec.id, { kind: 'cycle', rec, dirty: false }]),
    ...state.checkins.map((rec): [string, Row] => [rec.id, { kind: 'checkin', rec, dirty: false }]),
  ])
  for (const [id, mine] of rows) {
    const theirs = incoming.get(id)
    if (!theirs || mine.rec.updatedAt > theirs.rec.updatedAt) incoming.set(id, { ...mine, dirty: true } as Row)
  }
  for (const [id, r] of incoming) rows.set(id, r)
  if (JSON.stringify(app.settings) !== JSON.stringify(state.settings)) app.gymRevision++
  app.settings = state.settings
  app.unitLocked = state.unitLocked
  known = true
  await write((store, meta) => {
    for (const r of incoming.values()) store.put(r)
    meta.put(state.settings, 'settings')
    meta.put(app.profile, 'profile')
  })
}

export async function start() {
  if (active) await load()
  // A phone that has signed in before can work without the server.
  if (known) app.auth = 'in'
  changed()
  await refresh()
}

/** Ask the server who is signed in, and take its copy of their data. */
export async function refresh() {
  try {
    const s = await api<{ profile: Profile | null; profiles: Profile[] }>('GET', '/api/session')
    app.profiles = s.profiles
    if (s.profile) {
      await switchTo(s.profile)
      await pull()
      app.auth = 'in'
    } else app.auth = s.profiles.length ? 'login' : 'setup'
  } catch {
    // After a switch, the phone may hold nothing for the new profile yet.
    if (app.auth !== 'in' || !known) app.auth = 'unreachable'
  }
  changed()
  void flush()
}

/** `setup` sets the first password of a profile, and creates the profile on a new server. */
export async function signIn(path: 'setup' | 'login', who: { profile?: string; name?: string }, password: string) {
  try {
    await api('POST', `/api/${path}`, { ...who, password })
  } catch (e) {
    // The list shown here was out of date: the profile was removed or has just been claimed.
    if (e instanceof ApiError && (e.status === 404 || e.status === 409)) await refresh()
    throw e
  }
  await refresh()
}

export async function signOut() {
  await api('POST', '/api/logout', {})
  rows.clear()
  stopTimer()
  await write((r, m) => { r.clear(); m.clear() })
  localStorage.setItem('profile', '')
  active = ''
  known = false
  app.settings = DEFAULT_SETTINGS
  app.profile = null
  app.auth = 'loading'
  await refresh()
}

async function people(method: string, path: string, body?: unknown) {
  app.profiles = await api<Profile[]>(method, path, body)
  app.profile = app.profiles.find((p) => p.id === active) ?? app.profile
  await write((_, m) => { m.put(app.profile, 'profile') })
  changed()
}
export const addPerson = (name: string) => people('POST', '/api/profiles', { name })
export const rename = (name: string) => people('PUT', '/api/profiles/me', { name })
export const removePerson = (id: string) => people('DELETE', `/api/profiles/${id}`)

export async function saveSettings(s: Settings) {
  const saved = await api<Settings>('PUT', '/api/settings', s)
  app.settings = saved
  await write((_, m) => { m.put(saved, 'settings') })
  changed()
}

addEventListener('online', () => void flush())
document.addEventListener('visibilitychange', () => { if (!document.hidden && (app.auth === 'in' || app.auth === 'login')) void refresh() })
setInterval(() => void flush(), 20_000)
