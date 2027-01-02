/* Drives the built app in a phone-sized browser. Run `npm run build` first. */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createApp } from '../server/app.ts'
import { openStore } from '../server/db.ts'
import { weekOf } from '../shared/stats.ts'
import { sample } from './sample.ts'

const shots = process.env.SHOTS
const store = openStore(join(mkdtempSync(join(tmpdir(), 'training-e2e-')), 'a.db'))
const me = () => store.getProfiles()[0]!.id
const dist = join(import.meta.dirname, '..', 'dist')
const PORT = 8099
const listen = () => createApp(store, dist).listen(PORT)
let server = listen()

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, colorScheme: process.env.DARK ? 'dark' : 'light' })
page.setDefaultTimeout(8000)
const problems: string[] = []
page.on('pageerror', (e) => problems.push(e.message))
const shot = async (name: string) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) }
const button = (name: string | RegExp, exact = true) => page.getByRole('button', { name, exact })
const until = async (what: string, ok: () => boolean) => {
  for (let i = 0; i < 100; i++) { if (ok()) return; await page.waitForTimeout(100) }
  assert.fail(`Timed out: ${what}`)
}

await page.goto(`http://localhost:${PORT}/`)
await page.getByLabel('Your name').fill('Sam')
await page.getByLabel('Password').fill('correct horse')
await button('Set password').click()

// A gym without a trap bar, so the plan has to replace it.
await button('Today').waitFor()
await button('My gym').click()
assert.equal(await page.getByRole('checkbox', { checked: true }).count(), 1)
await page.getByLabel('Trap bar').check()
await page.getByLabel(/^Ball throws/).uncheck()
await page.getByLabel(/^Kettlebells you own, lb/).fill('12kg, 16kg, 32kg, 60')
await page.getByLabel(/^Kettlebells you own two of/).fill('16kg')
await shot('1-gym')
await button('Save gym').click()
await page.getByText('Gym saved').waitFor()
await button('Today').click()
await button(/^Lower body/).waitFor()
await shot('2-today')
assert.deepEqual([store.getSettings().kettlebells, store.getSettings().kettlebellPairs], [[26, 35, 60, 71], [35]])
assert.equal(await page.getByText('Trap bar deadlift').count(), 0)

await button('Start session').click()
await page.getByText('Deadlift', { exact: true }).waitFor()
await page.getByText(/^Started at/).waitFor()
await page.getByText(/^0:0[1-9]$/).waitFor()
const cell = (name: string) => page.getByRole('textbox', { name, exact: true })
await button(/^Log .*, set 1$/).first().click()
for (const n of [1, 2, 3]) await button(`Log Box jump, step down, set ${n}`).click()
// The weight is missing until someone types it, and then every set below has it.
await button('Log Deadlift, set 1').click()
await page.getByText('Add the weight you used for set 1.').waitFor()
await cell('Deadlift, set 1, weight').fill('185')
await cell('Deadlift, set 1, weight').press('Enter')
await page.getByText('Add the weight you used for set 1.').waitFor({ state: 'detached' })
assert.equal(await cell('Deadlift, set 2, weight').inputValue(), '185')
await page.locator('.timer').waitFor()
await shot('3-session')
await until('sets on the server', () => store.getState(me()).sets.length === 5)
assert.ok(store.getState(me()).sets.some((s) => s.weight === 185 && s.reps === 8))

// Server goes away: keep logging, and survive closing and reopening the app.
assert.ok(await page.evaluate(() => Promise.race([
  navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(r, 8000, false)),
])), 'service worker did not install')
const closed = new Promise((r) => server.close(r))
server.closeAllConnections()
await closed
// A tap on the tick straight after typing saves what was typed, once.
await cell('Deadlift, set 2, actual').fill('6')
await button('Log Deadlift, set 2').click()
assert.equal(await page.getByRole('dialog').count(), 0)
await page.getByText(/Saved on this phone/).waitFor()
await shot('4-offline')
await page.reload()
await button(/^Session still open/).click()
await button('Edit Deadlift, set 2').waitFor()
assert.equal(await cell('Deadlift, set 2, actual').inputValue(), '6')
assert.equal(store.getState(me()).sets.length, 5)

// Server comes back.
server = listen()
await page.evaluate(() => dispatchEvent(new Event('online')))
await until('offline set sent', () => store.getState(me()).sets.length === 6)

// Pair alternates between its two exercises, and a typed weight is used by a tick right after it.
await cell('Dumbbell step-up, set 1, weight').fill('25')
await button('Log Dumbbell step-up, set 1').click()
await page.locator('.active').getByText(/Pallof press/).waitFor()
await until('typed weight logged', () => store.getState(me()).sets.some((s) => s.ex === 'step-up' && s.weight === 25 && s.reps === 10))

// Correct a set, then finish.
await button('Edit Deadlift, set 2').click()
await page.getByRole('dialog').getByLabel('Weight, lb', { exact: true }).fill('190')
await page.getByRole('dialog').getByRole('button', { name: '3', exact: true }).click()
await button('Save changes').click()
await until('correction', () => store.getState(me()).sets.some((s) => s.weight === 190 && s.reps === 6 && s.rir === 3))
await button('Finish', true).click()
await page.getByRole('dialog').getByRole('button', { name: '6', exact: true }).click()
await shot('5-finish')
await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
await until('finished on the server', () => store.getState(me()).workouts[0]?.effort === 6)
assert.ok(store.getState(me()).sets.some((s) => s.weight === 190))

await button('Progress').click()
await page.getByText('Workouts completed').waitFor()
assert.match(await page.locator('.stats').innerText(), /Session RPE\s+6 \/ 10/)
await page.getByRole('row', { name: /^Deadlift/ }).waitFor()
await button('Sessions').click()
await shot('6-history')
await button(/Lower body/).click()
await button('Edit notes').waitFor()
await button('Back').click()

// The same session next week shows last time's numbers.
await button('Today').click()
await button('Week 2').click()
await button(/^Lower body/).click()
await button('Start session').click()
await page.getByText(/Last time: 185 lb × 8 reps \/ 190 lb × 6 reps, 3 left/).waitFor()
await shot('7-last-time')

// Write a program from goals, edit the draft, and start it.
await button('Back').click()
await button('Program').click()
for (const g of ['Health and longevity', 'Lose weight', 'Golf and rotational power', 'Flexibility']) await page.getByRole('button', { name: g, exact: true }).click()
// Five days, one type of workout each. Today is always a training day, so the plan starts there.
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const today = new Date().getDay()
const setWeek = async (types: string[]) => {
  for (const [i, t] of types.entries()) await page.getByLabel(WEEK[(today + i) % 7]!, { exact: true }).selectOption({ label: t })
}
await setWeek(['Lower body', 'Cardio', 'Upper body', 'Off', 'Full body', 'Kettlebell, full body', 'Off'])
await shot('8-goals')
await button('Write my program').click()
await page.locator('summary', { hasText: 'Lower body' }).first().click()
await button(/^Dumbbell step-up/).click()
await page.getByRole('combobox').selectOption({ label: 'Dumbbell reverse lunge' })
await shot('9-edit')
await button('Use this').click()
await button(/^Dumbbell reverse lunge/).waitFor()
await shot('10-draft')
// Maxes, including one worked out from a set of five.
await button('Enter maxes').click()
await cell('Bench press, weight').fill('225')
await cell('Back squat, weight').fill('255')
await cell('Back squat, reps').fill('50')
await button('Save maxes').click()
await page.getByText('Use 1 to 12 reps for back squat.').waitFor()
await cell('Back squat, reps').fill('5')
await shot('10b-maxes')
await button('Save maxes').click()
await page.getByRole('row', { name: 'Back squat 298 lb' }).waitFor()
await button('Start this program').click()
await page.getByText(/Block 1 of 3/).waitFor()
await until('program on the server', () => store.getState(me()).cycles.length === 1)
// A start the day after tomorrow puts that day's session first. Then move it back to today.
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const firstDay = page.locator('.days button').first()
await page.getByLabel('Start date').fill(inDays(2))
await page.locator('.days button[aria-pressed=true]', { hasText: 'Upper body' }).waitFor()
assert.match(await firstDay.innerText(), /Upper body/)
await shot('11a-start')
const label = (n: number, o: Intl.DateTimeFormatOptions) => new Date(`${inDays(n)}T12:00`).toLocaleDateString('en-US', o)
const full = { weekday: 'short', month: 'short', day: 'numeric' } as const
assert.ok((await firstDay.innerText()).includes(label(2, full)))
await page.getByRole('group', { name: 'Phase' }).getByRole('button', { name: /^Build/ }).click()
await page.getByRole('group', { name: 'Week' }).getByRole('button', { name: /^Week 3/ }).click()
await page.locator('.plan .date', { hasText: label(2 + 6 * 7, full) }).waitFor()
await shot('11b-ahead')
const box = (await page.getByLabel('Start date').boundingBox())!
const card = (await page.locator('.start').boundingBox())!
assert.ok(box.x + box.width < card.x + card.width, 'date box stays inside its card')
await until('start date on the server', () => store.getState(me()).cycles[0]?.start === inDays(2))
await page.getByLabel('Start date').fill(inDays(0))
await page.locator('.days button[aria-pressed=true]', { hasText: 'Lower body' }).waitFor()
await shot('11-today')
await button('Start session').click()
await button('Dumbbell reverse lunge, details').waitFor()
await button(/^Deadlift, details/).click()
await page.getByRole('dialog').getByText(/Estimated from 190 lb × 6/).waitFor()
await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
// Changing one set changes the ones below it, and leaves the ones above.
await button('Log Deadlift, set 1').click()
const from = Number(await cell('Deadlift, set 1, weight').inputValue())
await cell('Deadlift, set 2, weight').fill('225')
await cell('Deadlift, set 2, weight').press('Enter')
assert.equal(Number(await cell('Deadlift, set 1, weight').inputValue()), from)
await button('Deadlift, details').click()
await button('Add a set').click()
await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
assert.equal(await cell('Deadlift, set 3, weight').inputValue(), '225')
// Squat and bench variations get a weight from the maxes, before anything is logged.
assert.notEqual(await cell('Dumbbell reverse lunge, set 1, weight').inputValue(), '')
await shot('12-sheet')
await until('session keeps its plan', () => store.getState(me()).workouts.some((w) => w.plan?.items.some((i) => i.ex === 'reverse-lunge')))

// Less time mid-session keeps what is logged and drops the rest.
await button('Short on time').click()
await button('10 min').click()
await page.getByText(/cut to 10 min/).waitFor()
assert.equal(await button(/Dumbbell reverse lunge/).count(), 0)
await button('Edit Deadlift, set 1').waitFor()

// Less time before starting shortens the next session.
await button('Back').click()
await page.locator('.days').getByRole('button', { name: 'Upper body' }).click()
await page.getByRole('group', { name: 'Time today' }).getByRole('button', { name: '30 min' }).click()
await page.getByText(/^Left out:/).waitFor()
await shot('13-short')
await button('Full', true).click()
await page.locator('.days').getByRole('button', { name: 'Lower body' }).click()
await button('Resume session').click()

// Changing a block that has begun needs a reason.
await button('Back').click()
await button('Program').click()
await page.locator('summary', { hasText: 'Lower body' }).first().click()
await button(/^Deadlift/).click()
await button('Remove from the day').click()
assert.ok(await button('Save changes').isDisabled())
await page.getByLabel(/Why change it now/).fill('Sore back after travel')
await button('Save changes').click()
await page.getByText(/Sore back after travel/).waitFor()

// Cardio outside sessions counts toward the week.
await button('Today').click()
await page.getByText(/^0 min of 1 h 30 min this week/).waitFor()
await button('Log cardio').click()
await button('Treadmill walk, on an incline').click()
await page.getByLabel('Minutes', { exact: true }).fill('40')
await shot('14-cardio')
await button('Save').click()
await page.getByText(/^40 min of 1 h 30 min this week/).waitFor()

// Plan a cycle with cardio and stretching kept outside the sessions.
await button('Program').click()
await button('Plan a new cycle').click()
await button('Separate').click()
await button(/^Powerlifting/).click()
await setWeek(['Lower body', 'Off', 'Arms and shoulders', 'Upper body', 'Off', 'Arms and shoulders', 'Golf and flexibility'])
await shot('15-questions')
await button('Write my program').click()
await page.locator('summary', { hasText: 'Arms, shoulders and grip A' }).first().waitFor()
await shot('16-lift-only')
await page.locator('summary', { hasText: 'Golf and flexibility' }).first().waitFor()

// A quick session is logged on its own and leaves the planned one waiting.
await button('Today').click()
const planned = await page.locator('.days button').allInnerTexts()
await button('20 min').first().click()
await page.getByLabel('Type of workout').selectOption({ label: 'Kettlebell, full body' })
await page.getByText('Band pull-aparts').first().waitFor()
await shot('16b-quick')
await button('Start quick session').click()
await page.getByText('Shoulder circles').first().waitFor()
await shot('16c-quick-session')
await until('quick session on the server', () => store.getState(me()).workouts.some((w) => w.day === 'quick' && w.plan?.items.some((i) => i.ex.startsWith('kb-'))))
await button('Back').click()
assert.deepEqual(await page.locator('.days button').allInnerTexts(), planned)

// A finished block: charts, a check-in, and the review that shapes the next block.
const monday = new Date(Date.parse(weekOf(new Date().toISOString().slice(0, 10))) - 28 * 86400000).toISOString().slice(0, 10)
const past = sample({ start: monday, gain: 0, loss: 0 })
past.cycle.createdAt = past.cycle.updatedAt = Date.now() + 1000
store.sync(me(), past.workouts, past.sets, [past.cycle], past.checkins)
await page.reload()
await button(/The Return block is over/).click()
await page.getByText('Return block review').waitFor()
await page.getByText('20 of 20 planned so far (100%)').waitFor()
await shot('16d-summary')
await button('All time').click()
await page.getByText(/quick session, on top|still open/).first().waitFor()
await button('Trends').click()
await page.getByText('Estimated one-rep max').waitFor()
await shot('17-progress')
await page.getByRole('img', { name: /^Cardio each week/ }).hover()
await page.getByText(/week of/).first().waitFor()
await button('Add a check-in').click()
await page.getByRole('textbox', { name: /^Body weight/ }).fill('abc')
await button('Save check-in').click()
await page.getByText('Check the number for body weight.').waitFor()
await page.getByRole('textbox', { name: /^Body weight/ }).fill('196.5')
await page.getByRole('textbox', { name: /^Toe reach/ }).fill('-1.5')
await shot('18-check-in')
await button('Save check-in').click()
await until('check-in on the server', () => store.getState(me()).checkins.some((c) => c.weight === 196.5 && c.toes === -1.5))
await button('Update Build').click()
await page.getByText('Return block review').waitFor({ state: 'detached' })
await until('review on the server', () => store.getState(me()).cycles.some((c) => c.reviewed?.length === 1 && c.changes.length > 0))

// A session rated above its planned range offers less work, and waits for an answer.
await button('Today').click()
await button('Start session').click()
await button('Finish', true).click()
await page.getByRole('dialog').getByRole('button', { name: '10', exact: true }).click()
await page.getByText(/^The plan aims for 7 to 8/).waitFor()
await page.getByRole('dialog').getByRole('button', { name: 'Finish session' }).click()
await button('Today').click()
await page.getByText(/was 10 out of 10. The plan aimed for 7 to 8/).waitFor()
await shot('19-volume')
await button('Make the change').click()
await page.getByText(/was 10 out of 10/).waitFor({ state: 'detached' })
await until('volume answer on the server', () => store.getState(me()).cycles.some((c) => c.answered?.length === 1))

const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
assert.ok(wide <= 0, `Page is ${wide}px too wide`)
assert.deepEqual(problems, [])
await browser.close()
server.closeAllConnections()
server.close()
store.close()
console.log('End-to-end check passed')
