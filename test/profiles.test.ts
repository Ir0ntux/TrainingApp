import assert from 'node:assert/strict'
import { existsSync, mkdtempSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { clearPassword, checkPassword, sessionProfile } from '../server/auth.ts'
import { FIRST, openStore } from '../server/db.ts'
import { DEFAULT_SETTINGS } from '../shared/exercises.ts'

const dir = mkdtempSync(join(tmpdir(), 'profiles-'))
const store = openStore(join(dir, 'a.db'))
const server = createApp(store, join(dir, 'dist')).listen(0)
after(() => { server.close(); store.close() })

/** One person's phone. */
function phone() {
  let cookie = ''
  const headers: Record<string, string> = {}
  return {
    headers,
    async call(method: string, path: string, body?: unknown) {
      const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, {
        method, headers: { cookie, ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const set = res.headers.get('set-cookie')
      if (set) cookie = set.split(';')[0]!
      return { status: res.status, body: await res.json() }
    },
  }
}
const workout = { id: 'same', block: 'return-1', week: 1, day: 'd1', date: '2027-01-04', startedAt: 1, finishedAt: null, effort: null, notes: 'mine', swaps: {}, plan: null, deleted: false, updatedAt: 5 }
const set = { id: 'same', workout: 'same', item: 'i', ex: 'trap-deadlift', n: 1, weight: 100, reps: 5, seconds: null, rir: 2, deleted: false, updatedAt: 5 }
const checkin = { id: 'same', date: '2027-01-04', weight: 150, waist: null, speed: null, toes: null, turn: null, deleted: false, updatedAt: 5 }
const a = phone()
const b = phone()
const ids = () => store.getProfiles().map((p) => p.id)

test('only someone signed in can add a person, who then sets their own password', async () => {
  assert.equal((await a.call('POST', '/api/setup', { name: ' ', password: 'password a' })).status, 400)
  assert.equal((await a.call('POST', '/api/setup', { name: 'Ann', password: 'password a' })).status, 200)
  a.headers['x-profile'] = ids()[0]!
  assert.equal((await b.call('POST', '/api/profiles', { name: 'Bo' })).status, 401)
  assert.equal((await a.call('POST', '/api/profiles', { name: 'ann' })).status, 409)
  assert.equal((await a.call('POST', '/api/profiles', { name: 'Bo' })).status, 200)
  const seen = (await b.call('GET', '/api/session')).body
  assert.equal(seen.profile, null)
  assert.deepEqual(seen.profiles.map((p: { name: string; claimed: boolean }) => [p.name, p.claimed]), [['Ann', true], ['Bo', false]])
  assert.equal((await b.call('POST', '/api/login', { profile: ids()[1], password: '' })).status, 401)
  assert.equal((await b.call('POST', '/api/setup', { profile: ids()[0], password: 'take over' })).status, 409)
  assert.equal((await b.call('POST', '/api/setup', { name: 'Cy', password: 'password c' })).status, 400)
  assert.equal((await b.call('POST', '/api/setup', { profile: ids()[1], password: 'password b' })).status, 200)
  b.headers['x-profile'] = ids()[1]!
  assert.equal((await b.call('GET', '/api/session')).body.profile.name, 'Bo')
})

test('people never see or overwrite each other, even with the same record ids', async () => {
  const send = (p: typeof a, notes: string, updatedAt: number) => p.call('POST', '/api/sync', {
    workouts: [{ ...workout, notes, updatedAt }], sets: [{ ...set, updatedAt }], cycles: [], checkins: [{ ...checkin, updatedAt }],
  })
  await send(a, 'mine', 5)
  const empty = (await b.call('GET', '/api/state')).body
  assert.deepEqual([empty.workouts, empty.sets, empty.cycles, empty.checkins], [[], [], [], []])
  await send(b, 'theirs', 50)
  assert.equal((await a.call('GET', '/api/state')).body.workouts[0].notes, 'mine')
  assert.equal((await b.call('GET', '/api/state')).body.workouts[0].notes, 'theirs')
})

test('a page left open as one person cannot read or write as another', async () => {
  const stale = { ...b.headers }
  b.headers['x-profile'] = ids()[0]!
  assert.equal((await b.call('GET', '/api/state')).status, 401)
  assert.equal((await b.call('POST', '/api/sync', { workouts: [], sets: [] })).status, 401)
  delete b.headers['x-profile']
  assert.equal((await b.call('GET', '/api/state')).status, 401)
  Object.assign(b.headers, stale)
})

test('weights are shared, left-out equipment is personal, and the unit is fixed once anyone has logged a weight', async () => {
  await b.call('PUT', '/api/settings', { ...DEFAULT_SETTINGS, kettlebells: [35], equipment: ['bike'] })
  const state = (await a.call('GET', '/api/state')).body
  assert.deepEqual(state.settings.kettlebells, [35])
  assert.deepEqual(state.settings.equipment, DEFAULT_SETTINGS.equipment)
  assert.deepEqual((await b.call('GET', '/api/state')).body.settings.equipment, ['bike'])
  assert.equal(state.unitLocked, true)
  assert.equal((await b.call('PUT', '/api/settings', { ...DEFAULT_SETTINGS, unit: 'kg' })).status, 409)
})

test('only an unused profile can be removed, and names stay unique', async () => {
  await a.call('POST', '/api/profiles', { name: 'Typo' })
  assert.equal((await a.call('DELETE', `/api/profiles/${ids()[2]}`)).status, 200)
  assert.equal((await a.call('DELETE', `/api/profiles/${ids()[1]}`)).status, 409)
  clearPassword(store, ids()[1]!)
  assert.equal((await a.call('DELETE', `/api/profiles/${ids()[1]}`)).status, 409, 'cleared password, but has data')
  assert.equal((await b.call('GET', '/api/state')).status, 401, 'clearing a password signs out')
  assert.equal((await a.call('GET', '/api/state')).status, 200, 'others stay signed in')
  assert.equal((await b.call('POST', '/api/setup', { profile: ids()[1], password: 'password b2' })).status, 200)
  assert.equal((await b.call('PUT', '/api/profiles/me', { name: 'ANN' })).status, 409)
  assert.equal((await b.call('PUT', '/api/profiles/me', { name: 'Bobbie' })).status, 200)
})

test('wrong passwords for one person do not lock out another', async () => {
  const guess = phone()
  for (let i = 0; i < 5; i++) await guess.call('POST', '/api/login', { profile: ids()[0], password: 'nope' })
  assert.equal((await guess.call('POST', '/api/login', { profile: ids()[0], password: 'password a' })).status, 429)
  assert.equal((await guess.call('POST', '/api/login', { profile: ids()[1], password: 'password b2' })).status, 200)
})

/** The database as the release before profiles wrote it. */
const OLD = `
  CREATE TABLE workouts (id TEXT PRIMARY KEY, block TEXT NOT NULL, week INTEGER NOT NULL, day TEXT NOT NULL,
    date TEXT NOT NULL, startedAt INTEGER NOT NULL, finishedAt INTEGER, effort INTEGER,
    notes TEXT NOT NULL, swaps TEXT NOT NULL, deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
  CREATE TABLE sets (id TEXT PRIMARY KEY, workout TEXT NOT NULL, item TEXT NOT NULL, ex TEXT NOT NULL, n INTEGER NOT NULL,
    weight REAL, reps INTEGER, seconds INTEGER, rir INTEGER, deleted INTEGER NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
  CREATE INDEX sets_workout ON sets(workout);
  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
  CREATE TABLE sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL) STRICT;
  ALTER TABLE workouts ADD COLUMN plan TEXT;
  CREATE TABLE cycles (id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
  CREATE TABLE checkins (id TEXT PRIMARY KEY, data TEXT NOT NULL, updatedAt INTEGER NOT NULL) STRICT;
  PRAGMA user_version = 3;`

test('updating keeps the password, the sign-in and every record as the first profile', async () => {
  const { createHash, scryptSync } = await import('node:crypto')
  const file = join(dir, 'old.db')
  const old = new DatabaseSync(file)
  old.exec(OLD)
  const salt = Buffer.alloc(16, 1)
  old.prepare('INSERT INTO kv VALUES (?, ?)').run('password', `${salt.toString('hex')}:${scryptSync('old password', salt, 32).toString('hex')}`)
  old.prepare('INSERT INTO kv VALUES (?, ?)').run('settings', JSON.stringify({ ...DEFAULT_SETTINGS, ready: true }))
  old.prepare('INSERT INTO sessions VALUES (?, ?)').run(createHash('sha256').update('token').digest('hex'), Date.now() + 1e6)
  old.prepare('INSERT INTO workouts (id, block, week, day, date, startedAt, finishedAt, effort, notes, swaps, deleted, updatedAt, plan) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('same', 'return-1', 1, 'd1', '2027-01-04', 1, null, 7, 'mine', '{}', 0, 5, '{"name":"Lower","type":"Lift","items":[]}')
  old.prepare('INSERT INTO sets VALUES (?,?,?,?,?,?,?,?,?,?,?)').run('same', 'same', 'i', 'trap-deadlift', 1, 100, 5, null, 2, 0, 5)
  old.prepare('INSERT INTO checkins VALUES (?,?,?)').run('same', JSON.stringify(checkin), 5)
  old.prepare('INSERT INTO cycles VALUES (?,?,?)').run('c', '{"id":"c"}', 5)
  old.close()

  const s = openStore(file)
  assert.deepEqual(s.getProfiles(), [{ id: FIRST, name: '', claimed: true }])
  assert.ok(checkPassword(s, FIRST, 'old password'))
  assert.equal(sessionProfile(s, 'token'), FIRST)
  const state = s.getState(FIRST)
  assert.deepEqual(state.workouts, [{ ...workout, effort: 7, plan: { name: 'Lower', type: 'Lift', items: [] } }])
  assert.deepEqual(state.sets, [set])
  assert.deepEqual(state.checkins, [checkin])
  assert.deepEqual(state.cycles, [{ id: 'c' }])
  assert.equal(state.settings.ready, true)
  s.close()
  assert.ok(existsSync(`${file}.before-update-3`))
  openStore(file).close()
})

test('a gym saved before the full list was the default keeps what it did not have', () => {
  const s = openStore(':memory:')
  assert.deepEqual(s.getSettings('new'), DEFAULT_SETTINGS)
  assert.ok(!DEFAULT_SETTINGS.equipment.includes('throwing'))
  const { kettlebells: _, kettlebellPairs: __, ...older } = DEFAULT_SETTINGS
  const had = DEFAULT_SETTINGS.equipment.filter((e) => !['log', 'kettlebells', 'nordic'].includes(e))
  s.setKv('settings', JSON.stringify({ ...older, unit: 'kg', equipment: had }))
  const expected = DEFAULT_SETTINGS.equipment.filter((e) => e !== 'log')
  assert.deepEqual(s.getSettings('a').equipment, expected, 'equipment newer than the gym is added')
  assert.deepEqual(s.getSettings('a').kettlebells, [8, 12, 16, 20, 24])
  s.saveSettings('a', { ...s.getSettings('a'), kettlebellPairs: [16], equipment: ['bike', 'kettlebells'] })
  assert.deepEqual(s.getSettings('a').equipment, ['kettlebells', 'kbpair', 'bike'])
  assert.deepEqual(s.getSettings('b').equipment.filter((e) => e !== 'kbpair'), expected, 'one person leaving things out changes nobody else')
  s.close()
})

test('updating an unused install still starts at the first setup', () => {
  const file = join(dir, 'unused.db')
  const old = new DatabaseSync(file)
  old.exec(OLD)
  old.close()
  const s = openStore(file)
  assert.deepEqual(s.getProfiles(), [])
  s.close()
})
