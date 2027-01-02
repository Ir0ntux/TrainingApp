/* Two people, on two phones and then on one. Run `npm run build` first. */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright'
import { createApp } from '../server/app.ts'
import { openStore } from '../server/db.ts'

const shots = process.env.SHOTS
const store = openStore(join(mkdtempSync(join(tmpdir(), 'training-e2e-')), 'a.db'))
const PORT = 8098
const listen = () => createApp(store, join(import.meta.dirname, '..', 'dist')).listen(PORT)
let server = listen()
const stop = () => { const closed = new Promise((r) => server.close(r)); server.closeAllConnections(); return closed }

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })
const problems: string[] = []
async function phone() {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: shots ? 2 : 1 })).newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror', (e) => problems.push(e.message))
  await page.goto(`http://localhost:${PORT}/`)
  return page
}
const tap = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: true }).first().click()
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) }
const until = async (what: string, ok: () => boolean) => {
  for (let i = 0; i < 100; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 100)) }
  assert.fail(`Timed out: ${what}`)
}
const id = (name: string) => store.getProfiles().find((p) => p.name === name)!.id
const sets = (name: string) => store.getState(id(name)).sets.length

// Sam sets up the server and adds Alex.
const sam = await phone()
await shot(sam, 'p1-create')
await sam.getByLabel('Your name').fill('Sam')
await sam.getByLabel('Password').fill('sam password')
await tap(sam, 'Set password')
await tap(sam, 'Select all')
await tap(sam, 'Save and see the plan')
await tap(sam, 'My gym')
await sam.getByLabel('Add a person').fill('Alex')
await tap(sam, 'Add')
await sam.getByText('Has not signed in yet').waitFor()
await shot(sam, 'p2-people')

// Alex picks that name on another phone. The gym is already filled in, and the log is empty.
const alex = await phone()
await alex.getByText('Who is training?').waitFor()
await shot(alex, 'p3-choose')
await tap(alex, /^Alex/)
await shot(alex, 'p4-welcome')
await alex.getByLabel('Password').fill('alex password')
await tap(alex, 'Set password')
await tap(alex, 'Start session')
await tap(alex, /^Log .*, set 1$/)
await until('a set for Alex', () => sets('Alex') === 1)
assert.equal(sets('Sam'), 0)

// Sam logs a set that cannot be sent, and is then signed out by a password reset.
await tap(sam, 'Today')
await tap(sam, 'Start session')
await sam.getByRole('button', { name: /^Log .*, set 1$/ }).first().waitFor()
await until('a session for Sam', () => store.getState(id('Sam')).workouts.length === 1)
await stop()
await tap(sam, /^Log .*, set 1$/)
await sam.getByText(/Saved on this phone/).waitFor()
store.db.prepare('DELETE FROM sessions WHERE profile = ?').run(id('Sam'))
server = listen()
await sam.evaluate(() => dispatchEvent(new Event('online')))

// Alex signs in on Sam's phone. Sam's waiting set must stay Sam's.
await tap(sam, 'Alex')
await sam.getByLabel('Password').fill('alex password')
await tap(sam, 'Sign in')
await sam.getByText(/Session still open/).waitFor()
await sam.reload()
await sam.getByText(/Session still open/).waitFor()
assert.deepEqual([sets('Sam'), sets('Alex')], [0, 1])

// Back to Sam: the waiting set is sent to the right profile.
await tap(sam, 'My gym')
await tap(sam, 'Sign out or switch profile')
await sam.getByText('Who is training?').waitFor()
await stop()
await sam.reload().catch(() => {})
assert.equal(await sam.getByText(/Session still open/).count(), 0, 'signed out means nobody is shown offline')
server = listen()
await sam.goto(`http://localhost:${PORT}/`)
await tap(sam, 'Sam')
await sam.getByLabel('Password').fill('wrong one')
await tap(sam, 'Sign in')
await sam.getByText('That password is not right.').waitFor()
await sam.getByLabel('Password').fill('sam password')
await tap(sam, 'Sign in')
await until('the waiting set', () => sets('Sam') === 1)
assert.equal(sets('Alex'), 1)

assert.ok(await sam.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'page is too wide')
assert.deepEqual(problems, [])
await browser.close()
await stop()
store.close()
console.log('Profiles end-to-end check passed')
