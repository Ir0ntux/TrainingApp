import { useState } from 'preact/hooks'
import { getExercise } from '../../shared/exercises.ts'
import { CARDIO_TARGET } from '../../shared/generate.ts'
import { currentCycle } from '../../shared/program.ts'
import { answerReview, blockToReview, reviewBlock } from '../../shared/review.ts'
import { liftTrend, measured, sevenDay, trackedLifts, weekly, type Measure } from '../../shared/stats.ts'
import type { CheckIn, Settings } from '../../shared/types.ts'
import { Sheet } from './app.tsx'
import { Chart } from './chart.tsx'
import { localDate, newId, showDate } from './format.ts'
import { History } from './history.tsx'
import { saveCheckIn, saveCycle, useApp } from './store.ts'
import { Summary } from './summary.tsx'

const MEASURES: { key: Measure; name: string; unit: (u: Settings['unit']) => string; how: string }[] = [
  { key: 'weight', name: 'Body weight', unit: (u) => u, how: 'Same time of day. Daily is fine, since the chart averages 7 days.' },
  { key: 'waist', name: 'Waist', unit: (u) => (u === 'kg' ? 'cm' : 'in'), how: 'At the navel, relaxed. Every 4 weeks.' },
  { key: 'toes', name: 'Toe reach', unit: (u) => (u === 'kg' ? 'cm' : 'in'), how: 'Seated, knees straight. Distance past the toes, or below zero if short. Every 4 weeks.' },
  { key: 'turn', name: 'Trunk turn', unit: () => 'degrees', how: 'Seated, bar across the chest. Average of both sides. Every 4 weeks.' },
  { key: 'speed', name: 'Clubhead speed', unit: (u) => (u === 'kg' ? 'km/h' : 'mph'), how: 'Best of 5 swings on a radar. Every 4 weeks.' },
]

export function Progress({ onOpen }: { onOpen: (id: string) => void }) {
  const app = useApp()
  const [view, setView] = useState<'summary' | 'trends' | 'sessions'>('summary')
  const [editing, setEditing] = useState<CheckIn | 'new' | null>(null)
  return (
    <>
      <header class="top">
        <h1>Progress</h1>
        <div class="rir three">
          <button aria-pressed={view === 'summary'} onClick={() => setView('summary')}>Summary</button>
          <button aria-pressed={view === 'trends'} onClick={() => setView('trends')}>Trends</button>
          <button aria-pressed={view === 'sessions'} onClick={() => setView('sessions')}>Sessions</button>
        </div>
      </header>
      {view !== 'sessions' && <BlockReview />}
      {view === 'summary' && <Summary />}
      {view === 'sessions' && <History onOpen={onOpen} />}
      {view === 'trends' && (
        <>
          <button onClick={() => setEditing('new')}>Add a check-in</button>
          <Trends onEdit={setEditing} />
        </>
      )}
      {editing && <CheckInSheet start={editing === 'new' ? app.checkins.find((c) => !c.deleted && c.date === localDate()) ?? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function Trends({ onEdit }: { onEdit: (c: CheckIn) => void }) {
  const app = useApp()
  const { unit } = app.settings
  const cycle = currentCycle(app.cycles)
  const lifts = trackedLifts(app.workouts, app.sets)
  const [lift, setLift] = useState('')
  const shown = lifts.includes(lift) ? lift : lifts[0]
  const weeks = weekly(app.workouts, app.sets, app.cycles, localDate())
  const weekName = (d: string) => `week of ${showDate(d)}`
  const checkins = app.checkins.filter((c) => !c.deleted).sort((a, b) => b.date.localeCompare(a.date))
  if (!weeks.length && !checkins.length) return <p>Charts appear here after your first logged session or check-in.</p>
  return (
    <>
      {shown && (
        <>
          <label>
            Lift
            <select value={shown} onChange={(e) => setLift(e.currentTarget.value)}>
              {lifts.map((l) => <option key={l} value={l}>{getExercise(l).name}</option>)}
            </select>
          </label>
          <Chart key={shown} title="Estimated one-rep max" unit={unit} points={liftTrend(shown, app.workouts, app.sets)} />
        </>
      )}
      {weeks.some((w) => w.cardio) && (
        <Chart title="Cardio each week" unit="min" latest="this week" kind="bar" when={weekName} points={weeks.map((w) => ({ date: w.date, value: w.cardio }))} goal={cycle?.inputs.cardioGoal ? { name: 'goal for this cycle', value: cycle.inputs.cardioGoal } : { name: 'health guideline', value: CARDIO_TARGET }} />
      )}
      {weeks.length > 0 && <Chart title="Sessions each week" unit="done" latest="this week" kind="bar" when={weekName} points={weeks.map((w) => ({ date: w.date, value: w.sessions }))} />}
      {MEASURES.map((m) => {
        const points = measured(m.key, app.checkins)
        if (!points.length) return null
        if (points.length === 1) {
          return (
            <section key={m.key} class="card chart">
              <header><h2>{m.name}</h2><b>{points[0]!.value} {m.unit(unit)}</b></header>
              <p>Measured {showDate(points[0]!.date)}. A chart appears after the next one.</p>
            </section>
          )
        }
        return m.key === 'weight'
          ? <Chart key={m.key} title="Body weight, 7-day average" unit={unit} points={sevenDay(points)} raw={points} />
          : <Chart key={m.key} title={m.name} unit={m.unit(unit)} points={points} />
      })}
      {checkins.length > 0 && (
        <details class="card">
          <summary>Check-ins<small>{checkins.length}</small></summary>
          <div class="lines">
            {checkins.map((c) => (
              <button key={c.id} onClick={() => onEdit(c)}>
                <b>{showDate(c.date)}</b><em>Edit</em>
                <small>{MEASURES.filter((m) => c[m.key] !== null).map((m) => `${m.name} ${c[m.key]} ${m.unit(unit)}`).join(', ')}</small>
              </button>
            ))}
          </div>
        </details>
      )}
    </>
  )
}

function CheckInSheet({ start, onClose }: { start: CheckIn | null; onClose: () => void }) {
  const { settings } = useApp()
  const [date, setDate] = useState(start?.date ?? localDate())
  const [text, setText] = useState(() => Object.fromEntries(MEASURES.map((m) => [m.key, start?.[m.key]?.toString() ?? ''])) as Record<Measure, string>)
  const [error, setError] = useState('')
  const save = () => {
    const values = Object.fromEntries(MEASURES.map((m) => [m.key, text[m.key].trim() === '' ? null : Number(text[m.key].replace(',', '.'))])) as Record<Measure, number | null>
    const bad = MEASURES.find((m) => {
      const v = values[m.key]
      return v !== null && !(m.key === 'toes' ? Math.abs(v) <= 100 : m.key === 'turn' ? v >= 0 && v <= 180 : v >= 1 && v <= 400 || (m.key === 'weight' && v >= 1 && v <= 1500))
    })
    if (bad) return setError(`Check the number for ${bad.name.toLowerCase()}.`)
    if (!date || date > localDate()) return setError('Pick today or an earlier date.')
    if (MEASURES.every((m) => values[m.key] === null)) return setError('Fill in at least one measure.')
    saveCheckIn({ id: start?.id ?? newId(), updatedAt: start?.updatedAt ?? 0, deleted: false, date, ...values })
    onClose()
  }
  return (
    <Sheet title="Check-in" onClose={onClose}>
      <p>Fill in only what you measured.</p>
      <label>Date<input type="date" value={date} max={localDate()} onInput={(e) => setDate(e.currentTarget.value)} /></label>
      {MEASURES.map((m) => (
        <label key={m.key}>
          <span>{m.name}, {m.unit(settings.unit)}</span>
          <input inputMode={m.key === 'toes' ? 'text' : 'decimal'} value={text[m.key]} onInput={(e) => { setText({ ...text, [m.key]: e.currentTarget.value }); setError('') }} />
          <small>{m.how}</small>
        </label>
      ))}
      {error && <p class="note bad" role="alert">{error}</p>}
      <button class="primary" onClick={save}>Save check-in</button>
      {start && <button class="quiet bad" onClick={() => { saveCheckIn({ ...start, deleted: true }); onClose() }}>Delete this check-in</button>}
    </Sheet>
  )
}

function BlockReview() {
  const app = useApp()
  const cycle = currentCycle(app.cycles)
  const due = cycle && blockToReview(cycle, app.workouts, localDate())
  const [off, setOff] = useState<string[]>([])
  if (!cycle || !due) return null
  const { facts, suggestions } = reviewBlock(cycle, due.block, { workouts: app.workouts, sets: app.sets, checkins: app.checkins, equipment: app.settings.equipment })
  const accepted = suggestions.filter((s) => !off.includes(s.id))
  return (
    <section class="card plan">
      <h2>{due.block.name} block review</h2>
      <ul class="facts">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
      {suggestions.length === 0 && <p>Nothing points to a change. Keep {due.next.name} as written.</p>}
      {suggestions.length > 0 && <h3>Suggested for {due.next.name}</h3>}
      {suggestions.map((s) => (
        <label key={s.id} class="check suggest">
          <input type="checkbox" checked={!off.includes(s.id)} onChange={() => setOff(off.includes(s.id) ? off.filter((x) => x !== s.id) : [...off, s.id])} />
          <span><b>{s.change}</b><small>{s.why}</small></span>
        </label>
      ))}
      <button class="primary" onClick={() => saveCycle(answerReview(cycle, due.block, due.next, accepted, Date.now()))}>
        {accepted.length ? `Update ${due.next.name}` : `Keep ${due.next.name} as written`}
      </button>
    </section>
  )
}
