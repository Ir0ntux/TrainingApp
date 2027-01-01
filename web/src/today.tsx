import { useState } from 'preact/hooks'
import { fitToGym, getExercise } from '../../shared/exercises.ts'
import { carriedSwaps, currentBlocks, currentCycle, itemMinutes, nextSession, planFor } from '../../shared/program.ts'
import { describeCuts, returning, shorten, withReturning } from '../../shared/shorten.ts'
import type { Item, Plan } from '../../shared/types.ts'
import { localDate, newId, showDate, target } from './format.ts'
import { saveWorkout, useApp } from './store.ts'

/** Minutes offered when there is less time than planned. */
const TIMES = [20, 30, 45]

export function Today({ onOpen, onPlan }: { onOpen: (id: string) => void; onPlan: () => void }) {
  const app = useApp()
  const cycle = currentCycle(app.cycles)
  const blocks = currentBlocks(app.cycles)
  const next = nextSession(blocks, app.workouts)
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
      <header class="top">
        <h1>{block.name} block</h1>
        {cycle && <p>Block {blocks.indexOf(block) + 1} of {blocks.length}{block.aim && `. ${block.aim}`}</p>}
        <div class="weeks" role="group" aria-label="Week">
          {block.weeks.map((_, i) => (
            <button key={i} aria-pressed={pick.week === i + 1} onClick={() => setPick({ ...pick, week: i + 1 })}>Week {i + 1}</button>
          ))}
        </div>
        <p>{block.weeks[pick.week - 1]!.note}</p>
      </header>

      {!cycle && (
        <button class="resume" onClick={onPlan}>
          <span>Write a 12-week program from your goals. This starter block stays until you do.</span><b>Set goals</b>
        </button>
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
        {block.days.map((d) => {
          const w = live.find((x) => x.week === pick.week && x.day === d.id)
          return (
            <button key={d.id} class={d.type} aria-pressed={d.id === day.id} onClick={() => setPick({ ...pick, day: d.id })}>
              <span>{d.name}</span>
              <small>{w ? (w.finishedAt ? 'Done' : 'Open') : d.type === 'Lift' ? 'Lift' : 'Cardio'}</small>
            </button>
          )
        })}
      </div>

      <section class={`card plan ${day.type}`}>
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
