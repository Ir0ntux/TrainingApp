import { useState } from 'preact/hooks'
import { fitToGym, getExercise } from '../../shared/exercises.ts'
import { steadyChoices } from '../../shared/generate.ts'
import { blockToReview } from '../../shared/review.ts'
import { weekOf, weekly } from '../../shared/stats.ts'
import { EXTRA, QUICK, calendar, isPlanned, carriedSwaps, currentBlocks, currentCycle, inOrder, isScheduled, itemMinutes, nextSession, planFor } from '../../shared/program.ts'
import { QUICK_TIMES, quickPlan, quickTypes, type QuickType } from '../../shared/quick.ts'
import { describeCuts, returning, shorten, withReturning } from '../../shared/shorten.ts'
import { answerVolume, volumeChanges } from '../../shared/volume.ts'
import type { Inputs, Item, Plan } from '../../shared/types.ts'
import { Sheet } from './app.tsx'
import { StartDate, canMove } from './start.tsx'
import { Stepper } from './stepper.tsx'
import { WEEKDAYS, hours, localDate, newId, shortDate, showDate, target } from './format.ts'
import { WarmUp } from './warmup.tsx'
import { saveCycle, saveSet, saveWorkout, useApp } from './store.ts'

/** Minutes offered when there is less time than planned. */
const TIMES = [20, 30, 45]

export function Today({ onOpen, onPlan, onReview }: { onOpen: (id: string) => void; onPlan: () => void; onReview: () => void }) {
  const app = useApp()
  const cycle = currentCycle(app.cycles)
  const blocks = currentBlocks(app.cycles)
  const next = nextSession(blocks, app.workouts, localDate(), cycle?.start)
  const end = blocks.at(-1)!
  const [pick, setPick] = useState(next ?? { block: end.id, week: end.weeks.length, day: end.days[0]!.id })
  const [minutes, setMinutes] = useState<number | null>(null)
  const block = blocks.find((b) => b.id === pick.block) ?? end
  const all = app.workouts.filter((w) => !w.deleted)
  const live = all.filter((w) => w.block === block.id)
  const day = block.days.find((d) => d.id === pick.day) ?? block.days[0]!
  const logged = live.find((w) => w.week === pick.week && w.day === day.id)
  const unfinished = all.find((w) => !w.finishedAt && w.id !== logged?.id)
  const full = planFor(block, day, pick.week)
  const swaps = fitToGym(full.items, carriedSwaps(app.workouts, block.id, day.id), app.settings.equipment)
  const exerciseFor = (i: Item) => swaps[i.id]?.ex ?? i.ex
  const back = returning(full, live.filter((w) => w.week === pick.week), cycle?.inputs.minutes ?? 60, exerciseFor)
  const whole = withReturning(full.items, back)
  const fullMinutes = itemMinutes(whole, exerciseFor)
  const choices = TIMES.filter((m) => m < fullMinutes)
  const limit = minutes !== null && choices.includes(minutes) ? minutes : null
  const short = limit === null ? null : shorten(day.type, full.items, limit, exerciseFor)
  // A session already started shows what was planned for it then.
  const plan: Plan = logged?.plan ?? (short ? { ...full, items: short.items, minutes: limit!, left: short.left } : { ...full, items: whole })
  const shownAs = (i: Item) => (logged ?? { swaps }).swaps[i.id]?.ex ?? i.ex

  // Cardio runs by calendar week, so a walk on the weekend still counts after the last session.
  const trained = all.filter((w) => isPlanned(w) && weekOf(w.date) === weekOf(localDate()) && blocks.some((b) => b.id === w.block))
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  const now = trained ?? next ?? pick
  const goal = blocks.find((b) => b.id === now.block)?.weeks[now.week - 1]?.cardio
  const cardio = weekly(app.workouts, app.sets, app.cycles, localDate(), 1)[0]?.cardio ?? 0
  const [walking, setWalking] = useState(false)
  const dates = cycle?.start && isScheduled(blocks) ? calendar(blocks, app.workouts, localDate(), cycle.start) : null
  const date = dates?.dateOf(block.id, pick.week, day)
  const from = (b: string, week: number) => { const d = dates?.weekStart(b, week); return d && <small>{shortDate(d)}</small> }
  const review = cycle && blockToReview(cycle, app.workouts, localDate())

  const offer = cycle && volumeChanges(cycle, app.workouts, app.sets)[0]

  const fixed = block.days.every((d) => d.weekday !== undefined)
  const due = next && blocks.find((b) => b.id === next.block)!.days.find((d) => d.id === next.day)!
  const weekday = new Date().getDay()
  const waiting = !!cycle?.start && cycle.start > localDate()
  // Until the first session, the start is easy to get wrong, so it can be set here too.
  const starting = cycle && canMove(cycle, app.workouts) && (waiting || !all.some((w) => isPlanned(w) && blocks.some((b) => b.id === w.block)))
  const resting = !waiting && fixed && due && due.weekday !== weekday

  const begin = () => {
    const id = newId()
    saveWorkout({
      id, block: block.id, week: pick.week, day: day.id, date: localDate(), startedAt: Date.now(),
      finishedAt: null, effort: null, notes: '', swaps, plan, deleted: false, updatedAt: 0,
    })
    onOpen(id)
  }

  return (
    <>
      <Quick block={now.block} week={now.week} at={Math.max(0, blocks.findIndex((b) => b.id === now.block))} inputs={cycle?.inputs} onOpen={onOpen} />
      {starting && (
        <StartDate start={cycle.start} onChange={(start) => saveCycle({ ...cycle, start })}>
          {waiting ? 'Week 1 begins on this date. You can still start a session before then.' : undefined}
        </StartDate>
      )}
      <header class="top">
        <h1>{block.name} block</h1>
        {cycle && <p>Block {blocks.indexOf(block) + 1} of {blocks.length}{block.aim && `. ${block.aim}`}</p>}
        {blocks.length > 1 && (
          <div class="phases" role="group" aria-label="Phase">
            {blocks.map((b) => (
              <button key={b.id} aria-pressed={b.id === block.id} onClick={() => b.id !== block.id && setPick(next?.block === b.id ? next : { block: b.id, week: 1, day: inOrder(b.days, cycle?.start)[0]!.id })}>{b.name}{from(b.id, 1)}</button>
            ))}
          </div>
        )}
        <div class="weeks" role="group" aria-label="Week">
          {block.weeks.map((_, i) => (
            <button key={i} aria-pressed={pick.week === i + 1} onClick={() => setPick({ ...pick, week: i + 1 })}>Week {i + 1}{from(block.id, i + 1)}</button>
          ))}
        </div>
        <p>{block.weeks[pick.week - 1]!.note}</p>
        {resting && !unfinished && <p><b>{blocks.flatMap((b) => b.days).some((d) => d.weekday === weekday) ? `${WEEKDAYS[weekday]}'s session is done.` : `${WEEKDAYS[weekday]} is a day off.`}</b> Next is {due.name}, planned for {WEEKDAYS[due.weekday!]}.</p>}
      </header>

      {review && (
        <button class="resume" onClick={onReview}><span>The {review.block.name} block is over. See how it went before {review.next.name} starts.</span><b>Review</b></button>
      )}
      {offer && (
        <section class="card volume">
          <h2>{offer.change}</h2>
          <p>{offer.why}</p>
          <div class="row">
            <button onClick={() => saveCycle(answerVolume(cycle, offer.workout.id))}>Keep as is</button>
            <button onClick={() => saveCycle(offer.cycle)}>Make the change</button>
          </div>
        </section>
      )}
      {!cycle && (
        <button class="resume" onClick={onPlan}>
          <span>Write a 12-week program from your goals. This starter block stays until you do.</span><b>Set goals</b>
        </button>
      )}
      {cycle && !cycle.maxes && (
        <button class="resume" onClick={onPlan}><span>Enter your lifting maxes and the app fills in your weights.</span><b>Add maxes</b></button>
      )}
      {!next && cycle && (
        <button class="resume" onClick={onPlan}><span>Every session in this cycle is logged.</span><b>Plan the next one</b></button>
      )}
      {unfinished && (
        <button class="resume" onClick={() => onOpen(unfinished.id)}>
          <span>Session still open from {showDate(unfinished.date)}</span><b>Resume</b>
        </button>
      )}

      <div class="days" role="group" aria-label="Session">
        {inOrder(block.days, cycle?.start).map((d) => {
          const w = live.find((x) => x.week === pick.week && x.day === d.id)
          const on = dates?.dateOf(block.id, pick.week, d)
          return (
            <button key={d.id} class={d.type} aria-pressed={d.id === day.id} onClick={() => setPick({ ...pick, day: d.id })}>
              <span>{d.weekday !== undefined && <em>{on ? showDate(on) : WEEKDAYS[d.weekday]}</em>}{d.name}</span>
              <small>{w ? (w.finishedAt ? 'Done' : 'Open') : d.type === 'Lift' ? 'Lift' : 'Cardio'}</small>
            </button>
          )
        })}
      </div>

      {goal !== undefined && (
        <section class="card Condition cardio">
          <div><h2>Cardio</h2><p>{hours(cardio)} of {hours(goal)} this week</p></div>
          <button onClick={() => setWalking(true)}>Log cardio</button>
          <progress max={goal} value={Math.min(goal, cardio)} aria-label="Cardio toward this week's goal" />
        </section>
      )}
      {walking && <ExtraCardio block={now.block} week={now.week} usual={cycle?.inputs.cardio} onClose={() => setWalking(false)} />}

      <section class={`card plan ${day.type}`}>
        {date && <p class="date">{showDate(date)}</p>}
        <h2>{day.name}</h2>
        <p>{day.aim}. About {logged ? itemMinutes(plan.items, shownAs) : short?.minutes ?? fullMinutes} minutes.</p>
        {!logged && choices.length > 0 && (
          <fieldset>
            <legend>Time today</legend>
            <div class="times">
              {choices.map((m) => <button key={m} aria-pressed={limit === m} onClick={() => setMinutes(m)}>{m} min</button>)}
              <button aria-pressed={limit === null} onClick={() => setMinutes(null)}>Full</button>
            </div>
          </fieldset>
        )}
        {short && !logged && <div class="note">{describeCuts(full.items, short, exerciseFor).map((t) => <p key={t}>{t}</p>)}</div>}
        {!short && !logged && back.length > 0 && <p class="note">Added from earlier this week: {back.map((i) => getExercise(i.ex).name).join(', ')}.</p>}
        <ol>
          {plan.items.map((item) => {
            const ex = getExercise(shownAs(item))
            return (
              <li key={item.id}>
                <b>{ex.name}</b>{item.optional && <em>Optional</em>}
                <small>{target(item, ex, item.sets)}</small>
                <WarmUp item={item} items={plan.items} exerciseFor={shownAs} />
              </li>
            )
          })}
        </ol>
        <button class="primary" onClick={() => (logged ? onOpen(logged.id) : begin())}>
          {!logged ? 'Start session' : logged.finishedAt ? 'View session' : 'Resume session'}
        </button>
      </section>
    </>
  )
}

/** A session made on the spot. The program's own sessions stay as they are. */
function Quick({ block, week, at, inputs, onOpen }: { block: string; week: number; at: number; inputs?: Inputs; onOpen: (id: string) => void }) {
  const app = useApp()
  const { equipment } = app.settings
  const [minutes, setMinutes] = useState(30)
  const [type, setType] = useState<QuickType | ''>('')
  const plan = type && quickPlan(type, minutes, inputs, at, equipment, app.sets)
  const swaps = plan ? fitToGym(plan.items, {}, equipment) : {}
  const exerciseFor = (i: Item) => swaps[i.id]?.ex ?? i.ex
  const begin = () => {
    const id = newId()
    saveWorkout({
      id, block, week, day: QUICK, date: localDate(), startedAt: Date.now(), finishedAt: null, effort: null, notes: '',
      swaps, plan: plan as Plan, deleted: false, updatedAt: 0,
    })
    onOpen(id)
  }
  return (
    <section class="card quick">
      <h2>Quick session</h2>
      <div class="times" role="group" aria-label="Minutes for a quick session">
        {QUICK_TIMES.map((m) => <button key={m} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m} min</button>)}
      </div>
      <label>
        Type of workout
        <select value={type} onChange={(e) => setType(e.currentTarget.value as QuickType | '')}>
          <option value="">Choose one</option>
          {quickTypes(equipment).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </label>
      {plan && (
        <div class="plan">
          <p>About {itemMinutes(plan.items, exerciseFor)} minutes. This is extra, so your planned session stays where it is.</p>
          <ol>
            {plan.items.map((item) => {
              const ex = getExercise(exerciseFor(item))
              return (
                <li key={item.id}>
                  <b>{ex.name}</b>
                  <small>{target(item, ex, item.sets)}</small>
                  <WarmUp item={item} items={plan.items} exerciseFor={exerciseFor} />
                </li>
              )
            })}
          </ol>
          <button class="primary" onClick={begin}>Start quick session</button>
        </div>
      )}
    </section>
  )
}

/** Cardio done outside the planned sessions. It counts toward the week's goal. */
function ExtraCardio({ block, week, usual, onClose }: { block: string; week: number; usual?: string; onClose: () => void }) {
  const choices = steadyChoices(useApp().settings.equipment)
  const [ex, setEx] = useState(choices.find((c) => c.id === usual)?.id ?? choices[0]!.id)
  const [minutes, setMinutes] = useState<number | null>(30)
  const [date, setDate] = useState(localDate())
  const save = () => {
    const id = newId()
    const seconds = minutes! * 60
    // Keep today's real time, so the order of the day's sessions stays right.
    const at = date === localDate() ? Date.now() : new Date(`${date}T12:00`).getTime()
    saveWorkout({
      id, block, week, day: EXTRA, date, startedAt: at, finishedAt: at, effort: null, notes: '', swaps: {}, deleted: false, updatedAt: 0,
      plan: { name: 'Cardio', type: 'Condition', items: [{ id: EXTRA, ex, sets: 1, lo: seconds, hi: seconds, rest: 0, fixed: true }] },
    })
    saveSet({ id: newId(), workout: id, item: EXTRA, ex, n: 1, weight: null, reps: null, seconds, rir: null, deleted: false, updatedAt: 0 })
    onClose()
  }
  return (
    <Sheet title="Log cardio" onClose={onClose}>
      <div class="goals">
        {choices.map((c) => <button key={c.id} aria-pressed={ex === c.id} onClick={() => setEx(c.id)}>{c.name}</button>)}
      </div>
      <Stepper label="Minutes" value={minutes} onChange={setMinutes} onStep={(d) => setMinutes(Math.max(5, (minutes ?? 0) + d * 5))} />
      <label>Date<input type="date" value={date} max={localDate()} onInput={(e) => setDate(e.currentTarget.value)} /></label>
      <button class="primary" disabled={!minutes || minutes > 600 || !date || date > localDate()} onClick={save}>Save</button>
    </Sheet>
  )
}
