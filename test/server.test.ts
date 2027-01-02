import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { backup, restore } from '../server/backup.ts'
import { openStore } from '../server/db.ts'
import { DEFAULT_SETTINGS, EQUIPMENT, byId, fitToGym } from '../shared/exercises.ts'
import { RETURN_BLOCK, carriedSwaps, estimateMinutes, pastSessions, nextSession, setsFor } from '../shared/program.ts'
import type { SetLog, Workout } from '../shared/types.ts'

const workout = (o: Partial<Workout> = {}): Workout => ({
  id: 'w1', block: 'return-1', week: 1, day: 'd1', date: '2027-01-04', startedAt: 1000, finishedAt: null,
  effort: null, notes: '', swaps: {}, plan: null, deleted: false, updatedAt: 1000, ...o,
})
const set = (o: Partial<SetLog> = {}): SetLog => ({
  id: 's1', workout: 'w1', item: 'd1-main', ex: 'trap-deadlift', n: 1, weight: 185, reps: 8, seconds: null,
  rir: 3, deleted: false, updatedAt: 1000, ...o,
})

const dir = mkdtempSync(join(tmpdir(), 'training-'))
const store = openStore(join(dir, 'a.db'))
const server = createApp(store, join(dir, 'dist')).listen(0)
after(() => { server.close(); store.close() })
const base = () => `http://127.0.0.1:${(server.address() as AddressInfo).port}`
let cookie = ''
const me = () => store.getProfiles()[0]?.id ?? 'first'
const call = (method: string, path: string, body?: unknown) =>
  fetch(base() + path, {
    method, headers: { cookie, 'x-profile': me(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

test('data is closed until a password is set, and setup works only once', async () => {
  assert.equal((await call('GET', '/api/state')).status, 401)
  assert.equal((await call('POST', '/api/setup', { name: 'Sam', password: 'short' })).status, 400)
  const ok = await call('POST', '/api/setup', { name: 'Sam', password: 'long enough' })
  assert.equal(ok.status, 200)
  cookie = ok.headers.get('set-cookie')!.split(';')[0]!
  assert.equal((await call('POST', '/api/setup', { profile: me(), password: 'another one' })).status, 409)
  assert.equal((await call('GET', '/api/state')).status, 200)
})

test('syncing twice is harmless and the newest edit wins', async () => {
  await call('POST', '/api/sync', { workouts: [workout()], sets: [set()] })
  await call('POST', '/api/sync', { workouts: [workout()], sets: [set({ weight: 205, updatedAt: 3000 })] })
  await call('POST', '/api/sync', { workouts: [], sets: [set({ weight: 95, updatedAt: 2000 })] })
  const state = await (await call('GET', '/api/state')).json()
  assert.equal(state.sets.length, 1)
  assert.equal(state.sets[0].weight, 205)
  assert.deepEqual(state.workouts[0], workout())
})

test('a bad record is refused and nothing from that request is saved', async () => {
  const res = await call('POST', '/api/sync', { workouts: [workout({ id: 'w2' })], sets: [set({ id: 's2', weight: -5 })] })
  assert.equal(res.status, 400)
  const state = await (await call('GET', '/api/state')).json()
  assert.equal(state.workouts.length, 1)
})

test('settings are cleaned and saved', async () => {
  const res = await call('PUT', '/api/settings', { ...DEFAULT_SETTINGS, smallestPlate: 1.25, dumbbells: [50, 5, 5], kettlebells: [53, 35], kettlebellPairs: [53], equipment: ['bike', 'nope'] })
  assert.deepEqual(await res.json(), { ready: false, unit: 'lb', smallestPlate: 1.25, dumbbells: [5, 50], kettlebells: [35, 53], kettlebellPairs: [53], stackStep: 5, equipment: ['bike'] })
  // An older phone does not know about kettlebells, and must not clear them.
  const { kettlebells: _, kettlebellPairs: __, ...older } = DEFAULT_SETTINGS
  const again = await (await call('PUT', '/api/settings', { ...older, equipment: ['bike'] })).json() as typeof DEFAULT_SETTINGS
  assert.deepEqual([again.kettlebells, again.kettlebellPairs], [[35, 53], [53]])
})

test('files outside the web folder are not served', async () => {
  assert.equal((await fetch(`${base()}/..%2fa.db`)).status, 404)
})

test('repeated wrong passwords lock sign-in', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/login', { profile: me(), password: 'wrong' })).status, 401)
  assert.equal((await call('POST', '/api/login', { profile: me(), password: 'long enough' })).status, 429)
})

test('a backup restores the data that was lost', () => {
  const file = join(dir, 'b.db')
  const backups = join(dir, 'backups')
  let s = openStore(file)
  s.sync('a', [workout()], [set()])
  const saved = backup(file, backups)
  s.sync('a', [], [set({ deleted: true, updatedAt: 9000 })])
  s.close()
  assert.ok(restore(saved, file))
  s = openStore(file)
  assert.deepEqual(s.getState('a').sets, [set()])
  s.close()
  for (let d = 1; d <= 40; d++) backup(file, backups, new Date(2027, 1, d))
  assert.equal(readdirSync(backups).length, 30)
})

test('every planned exercise exists, ids are unique, and sessions fit the time', () => {
  const ids = RETURN_BLOCK.days.flatMap((d) => d.items.map((i) => i.id))
  assert.equal(new Set(ids).size, ids.length)
  for (const day of RETURN_BLOCK.days) {
    for (const item of day.items) assert.ok(byId.has(item.ex), item.ex)
    for (let week = 1; week <= 4; week++) {
      assert.ok(estimateMinutes(RETURN_BLOCK, day, week) <= 60, day.name)
      assert.ok(estimateMinutes(RETURN_BLOCK, day, week, false) <= 48, day.name)
    }
  }
})

test('paired exercises never both use the cable or both use the rack', () => {
  for (const day of RETURN_BLOCK.days) {
    for (const pair of new Set(day.items.flatMap((i) => i.pair ?? []))) {
      const needs = day.items.filter((i) => i.pair === pair).map((i) => byId.get(i.ex)!.needs)
      for (const station of ['cable', 'rack']) assert.ok(needs.filter((n) => n.includes(station)).length < 2)
    }
  }
})

test('sets follow the week, and the next session follows what is done', () => {
  const main = RETURN_BLOCK.days[0]!.items[2]!
  assert.deepEqual([1, 2, 3, 4].map((w) => setsFor(RETURN_BLOCK, main, w)), [2, 3, 3, 2])
  assert.deepEqual(nextSession([RETURN_BLOCK], []), { block: 'return-1', week: 1, day: 'd1' })
  assert.deepEqual(nextSession([RETURN_BLOCK], [workout()]), { block: 'return-1', week: 1, day: 'd2' })
  assert.deepEqual(nextSession([RETURN_BLOCK], [workout(), workout({ id: 'w2', week: 2, day: 'd3', startedAt: 2000 })]), { block: 'return-1', week: 2, day: 'd1' })
  assert.deepEqual(nextSession([RETURN_BLOCK], [workout({ deleted: true })]), { block: 'return-1', week: 1, day: 'd1' })
})

test('last time shows the latest earlier session, and kept swaps carry over', () => {
  const now = workout({ id: 'w3', startedAt: 3000 })
  const old = workout({ id: 'w0', startedAt: 500 })
  const all = [old, workout({ swaps: { a: { ex: 'rdl', keep: true }, b: { ex: 'walk', keep: false } } }), now]
  const sets = [set({ id: 'x', workout: 'w0', weight: 135 }), set(), set({ id: 'y', workout: 'w3', weight: 300 })]
  assert.deepEqual(pastSessions('trap-deadlift', now, all, sets).map((p) => p.sets[0]!.weight), [185, 135])
  assert.deepEqual(carriedSwaps(all.slice(0, 2), 'return-1', 'd1'), { a: { ex: 'rdl', keep: true } })
})

test('the block works in any gym, from a full one to none at all', () => {
  const gyms = [[], ['dumbbells'], ['bands', 'pullup'], ['barbell', 'rack', 'bench'], ['cable', 'medball'], EQUIPMENT.map((e) => e.id)]
  for (const gym of gyms) {
    for (const day of RETURN_BLOCK.days) {
      const swaps = fitToGym(day.items, {}, gym)
      for (const item of day.items) {
        const ex = byId.get(swaps[item.id]?.ex ?? item.ex)!
        assert.ok(ex.needs.every((n) => gym.includes(n)), `${item.ex} with ${gym.join(', ') || 'no equipment'}`)
      }
    }
  }
  assert.deepEqual(fitToGym(RETURN_BLOCK.days[0]!.items, {}, gyms.at(-1)!), {})
})

test('check-ins sync, keep the newest edit, and reject bad numbers', async () => {
  const checkin = { id: 'c1', date: '2027-01-04', weight: 200.5, waist: null, speed: null, toes: -2, turn: null, deleted: false, updatedAt: 10 }
  const send = (c: object) => call('POST', '/api/sync', { workouts: [], sets: [], cycles: [], checkins: [c] })
  assert.equal((await send(checkin)).status, 200)
  await send({ ...checkin, weight: 150, updatedAt: 5 })
  assert.deepEqual(store.getState(me()).checkins, [checkin])
  assert.equal((await send({ ...checkin, weight: 'heavy', updatedAt: 20 })).status, 400)
})
