import { useState } from 'preact/hooks'
import { fitToGym, getExercise } from '../../shared/exercises.ts'
import { CURRENT_BLOCK as block, carriedSwaps, estimateMinutes, nextSession, setsFor } from '../../shared/program.ts'
import { localDate, newId, showDate, target } from './format.ts'
import { saveWorkout, useApp } from './store.ts'

export function Today({ onOpen }: { onOpen: (id: string) => void }) {
  const app = useApp()
  const next = nextSession(block, app.workouts)
  const [pick, setPick] = useState(next ?? { week: block.weeks.length, day: block.days[0]!.id })
  const live = app.workouts.filter((w) => !w.deleted && w.block === block.id)
  const day = block.days.find((d) => d.id === pick.day)!
  const logged = live.find((w) => w.week === pick.week && w.day === pick.day)
  const unfinished = live.find((w) => !w.finishedAt && w.id !== logged?.id)
  const swaps = fitToGym(day.items, carriedSwaps(app.workouts, block.id, day.id), app.settings.equipment)
  const full = estimateMinutes(block, day, pick.week)
  const short = estimateMinutes(block, day, pick.week, false)

  const begin = () => {
    const id = newId()
    saveWorkout({
      id, block: block.id, week: pick.week, day: day.id, date: localDate(), startedAt: Date.now(),
      finishedAt: null, effort: null, notes: '', swaps, deleted: false, updatedAt: 0,
    })
    onOpen(id)
  }

  return (
    <>
      <header class="top">
        <h1>{block.name} block</h1>
        <div class="weeks" role="group" aria-label="Week">
          {block.weeks.map((_, i) => (
            <button key={i} aria-pressed={pick.week === i + 1} onClick={() => setPick({ ...pick, week: i + 1 })}>Week {i + 1}</button>
          ))}
        </div>
        <p>{block.weeks[pick.week - 1]!.note}</p>
      </header>

      {!next && <p class="note">Every session in this block is logged. Your results are under History.</p>}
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
        <p>{day.aim}. About {full} minutes{short < full ? `, or ${short} without the optional work` : ''}.</p>
        <ol>
          {day.items.map((item) => {
            const ex = getExercise(swaps[item.id]?.ex ?? item.ex)
            return (
              <li key={item.id}>
                <b>{ex.name}</b>{item.optional && <em>Optional</em>}
                <small>{target(item, ex, setsFor(block, item, pick.week))}</small>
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
