import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { getExercise } from '../../shared/exercises.ts'
import { summarize, type LiftSummary, type Period } from '../../shared/summary.ts'
import { hours, localDate } from './format.ts'
import { useApp } from './store.ts'

const PERIODS: [Period, string][] = [['recent', 'Last 4 weeks'], ['program', 'This program'], ['all', 'All time']]
/** Lifts listed before the rest are folded away. */
const SHOWN = 8

const whole = (n: number) => String(Math.round(n))
const tenth = (n: number) => String(Math.round(n * 10) / 10)
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function Summary() {
  const app = useApp()
  const { unit } = app.settings
  const [period, setPeriod] = useState<Period>('program')
  const s = summarize(period, app.workouts, app.sets, app.cycles, localDate())
  const { done, due } = s.planned
  return (
    <>
      <div class="rir three" role="group" aria-label="Period">
        {PERIODS.map(([id, name]) => <button key={id} aria-pressed={period === id} onClick={() => setPeriod(id)}>{name}</button>)}
      </div>
      <section class="card stat-main">
        <h2>Workouts completed</h2>
        <b>{s.workouts}</b>
        {due > 0 && (
          <>
            <progress max={due} value={done} aria-label="Planned workouts completed" />
            <p>{done} of {due} planned so far ({whole((done / due) * 100)}%)</p>
          </>
        )}
        {s.quick > 0 && <p>{count(s.quick, 'quick session')}, on top of the plan</p>}
        {s.open > 0 && <p>{s.open === 1 ? '1 session is still open. It counts' : `${s.open} sessions are still open. They count`} once you finish {s.open === 1 ? 'it' : 'them'}.</p>}
      </section>
      {s.workouts === 0 ? <p>Averages appear here after your first finished workout.</p> : (
        <>
          <h2>Averages</h2>
          <dl class="stats">
            <Stat name="Session time" value={s.minutes === null ? null : hours(Math.round(s.minutes))}>Start to finish</Stat>
            <Stat name="Reps per set" value={s.repsPerSet && tenth(s.repsPerSet)}>{s.repsPerWorkout && `${whole(s.repsPerWorkout)} per workout`}</Stat>
            <Stat name="Weight per set" value={s.weight && `${whole(s.weight)} ${unit}`}>All lifts together</Stat>
            <Stat name="Percent of max" value={s.percent && `${whole(s.percent)}%`}>Your max for each lift</Stat>
            <Stat name="Session RPE" value={s.effort && `${tenth(s.effort)} / 10`}>{s.effort ? `${s.rated} of ${s.workouts} rated` : 'Rate a session when you finish it'}</Stat>
          </dl>
          {s.untimed > 0 && <p class="hint">{count(s.untimed, 'session')} left open for over 4 hours {s.untimed === 1 ? 'is' : 'are'} not in the average time.</p>}
          {s.lifts.length > 0 && (
            <section class="card chart">
              <h2>Averages by lift</h2>
              <Lifts list={s.lifts.slice(0, SHOWN)} unit={unit} />
              {s.lifts.length > SHOWN && (
                <details><summary>{count(s.lifts.length - SHOWN, 'more lift')}</summary><Lifts list={s.lifts.slice(SHOWN)} unit={unit} /></details>
              )}
            </section>
          )}
          <details class="card">
            <summary>How these are worked out</summary>
            <div class="facts">
              <p>Averages come from finished workouts. Walks and rides logged on their own are not counted.</p>
              <p>Reps and weight are averaged over every set. Jumps, throws, warm-ups and stretches are left out. Dumbbell weights are per hand.</p>
              <p>Percent of max compares each set's weight with your max for that lift. That is the max you entered or the best one estimated from your sets up to then, whichever is higher. A max from before time off is not used.</p>
              <p>Session RPE is the 1 to 10 rating you give when you finish.</p>
            </div>
          </details>
        </>
      )}
    </>
  )
}

function Stat({ name, value, children }: { name: string; value: string | 0 | null; children?: ComponentChildren }) {
  return <div class="card"><dt>{name}</dt><dd><b>{value || '–'}</b><small>{children}</small></dd></div>
}

function Lifts({ list, unit }: { list: LiftSummary[]; unit: string }) {
  return (
    <table class="lifts">
      <thead><tr><th scope="col">Lift</th><th scope="col">Weight ({unit})</th><th scope="col">Reps</th><th scope="col">% of max</th></tr></thead>
      <tbody>
        {list.map((l) => {
          const ex = getExercise(l.ex)
          return (
            <tr key={l.ex}>
              <th scope="row">{ex.name}<small>{count(l.sets, 'set')}{(ex.loadOn === 'dumbbell' || ex.double) && ', per hand'}</small></th>
              <td>{whole(l.weight)}</td><td>{tenth(l.reps)}</td><td>{l.percent === null ? '–' : `${whole(l.percent)}%`}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
