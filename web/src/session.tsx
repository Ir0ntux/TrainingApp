import { useEffect, useRef, useState } from 'preact/hooks'
import { getExercise, swapOptions } from '../../shared/exercises.ts'
import { BLOCKS, findDay, lastSets, setsFor } from '../../shared/program.ts'
import type { Exercise, Item, SetLog, Workout } from '../../shared/types.ts'
import { Plates, Sheet, SyncNote } from './app.tsx'
import { clock, newId, showDate, showSet, stepWeight, target } from './format.ts'
import { saveSet, saveWorkout, useApp } from './store.ts'
import { startTimer, stopTimer, useTimer, useWakeLock } from './timer.ts'

export function Session({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const app = useApp()
  const block = BLOCKS.find((b) => b.id === workout.block)
  const day = findDay(workout.block, workout.day)
  const mine = app.sets.filter((s) => s.workout === workout.id && !s.deleted)
  const logs = (item: string) => mine.filter((s) => s.item === item).sort((a, b) => a.n - b.n)
  const planned = (item: Item) => (block ? setsFor(block, item, workout.week) : item.sets)
  const left = (item: Item) => planned(item) - logs(item.id).length
  const [active, setActive] = useState<string | null>(
    () => (workout.finishedAt ? null : day?.items.find((i) => left(i) > 0)?.id ?? null),
  )
  const [swapping, setSwapping] = useState<Item | null>(null)
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [finishing, setFinishing] = useState(false)
  useWakeLock()
  // Keep the exercise in progress clear of the top bar and the rest timer.
  const activeCard = useRef<HTMLElement>(null)
  useEffect(() => { activeCard.current?.scrollIntoView({ block: 'center' }) }, [active, mine.length])

  if (!block || !day) {
    return <main><button class="quiet" onClick={onClose}>Back</button><p class="note bad">This session's plan is not in this version of the app.</p></main>
  }

  const exerciseFor = (item: Item) => getExercise(workout.swaps[item.id]?.ex ?? item.ex)
  const total = day.items.reduce((n, i) => n + planned(i), 0)
  const done = day.items.reduce((n, i) => n + Math.min(planned(i), logs(i.id).length), 0)

  const log = (item: Item, values: Pick<SetLog, 'weight' | 'reps' | 'seconds' | 'rir'>) => {
    const sets = logs(item.id)
    const n = (sets.at(-1)?.n ?? 0) + 1
    saveSet({ id: newId(), workout: workout.id, item: item.id, ex: exerciseFor(item).id, n, ...values, deleted: false, updatedAt: 0 })
    if (workout.finishedAt) return
    const remaining = (i: Item) => left(i) - (i.id === item.id ? 1 : 0)
    // Within a pair, go to the partner that is behind. Otherwise finish this, then move on.
    const partner = day.items.find((i) => i.pair && i.pair === item.pair && i.id !== item.id)
    const at = day.items.indexOf(item)
    const next = partner && remaining(partner) > 0 && logs(partner.id).length <= sets.length ? partner
      : remaining(item) > 0 ? item
      : partner && remaining(partner) > 0 ? partner
      : [...day.items.slice(at + 1), ...day.items.slice(0, at)].find((i) => remaining(i) > 0)
    setActive(next?.id ?? null)
    if (next) startTimer('Rest', item.rest)
    else { stopTimer(); setFinishing(true) }
  }

  return (
    <>
      <header class={`bar ${day.type}`}>
        <div>
          <button class="quiet" onClick={onClose}>Back</button>
          <strong>{day.name}</strong>
          <button class="quiet" onClick={() => setFinishing(true)}>{workout.finishedAt ? 'Edit notes' : 'Finish'}</button>
        </div>
        <progress max={total} value={done} aria-label={`${done} of ${total} sets logged`} />
        <SyncNote />
      </header>
      <main class="session">
        <p class="when">Week {workout.week}, {showDate(workout.date)}</p>
        {day.items.map((item) => {
          const ex = exerciseFor(item)
          const sets = logs(item.id)
          const previous = lastSets(ex.id, workout, app.workouts, app.sets)
          const isActive = active === item.id
          return (
            <section key={item.id} ref={isActive ? activeCard : undefined} class={`card item ${isActive ? 'active' : ''}`}>
              <button class="head" aria-expanded={isActive} onClick={() => setActive(isActive ? null : item.id)}>
                <span>
                  {(item.pair || item.optional) && <em>{[item.pair && `Pair ${item.pair}`, item.optional && 'Optional'].filter(Boolean).join(', ')}</em>}
                  <b>{ex.name}</b>
                  <small>{target(item, ex, planned(item))}</small>
                </span>
                <Plates done={sets.length} total={planned(item)} tone={day.type} />
              </button>
              {sets.length > 0 && (
                <ul class="logged">
                  {sets.map((s, i) => (
                    <li key={s.id}>
                      <button onClick={() => setEditing(s)}>
                        <span>Set {i + 1}</span><b>{showSet(s, app.settings.unit)}</b><span>Edit</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {isActive && (
                <div class="entry">
                  {(ex.cue || item.note) && <p>{[item.note, ex.cue].filter(Boolean).join(' ')}</p>}
                  {previous.length > 0 && <p class="last">Last time: {previous.map((s) => showSet(s, app.settings.unit)).join(' / ')}</p>}
                  <Entry key={`${ex.id}-${sets.length}`} item={item} ex={ex} start={sets.at(-1) ?? previous[0]}
                    label={sets.length < planned(item) ? `Log set ${sets.length + 1}` : 'Log extra set'} onSave={(v) => log(item, v)} />
                  {swapOptions(ex.id, app.settings.equipment).length > 0 && sets.length === 0 && (
                    <button class="quiet" onClick={() => setSwapping(item)}>Swap exercise</button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </main>
      <TimerBar />

      {swapping && (
        <SwapSheet item={swapping} ex={exerciseFor(swapping)} onClose={() => setSwapping(null)}
          onPick={(ex, keep) => {
            const swaps = { ...workout.swaps, [swapping.id]: { ex, keep } }
            saveWorkout({ ...workout, swaps })
            setSwapping(null)
          }} />
      )}
      {editing && (
        <Sheet title={getExercise(editing.ex).name} onClose={() => setEditing(null)}>
          <Entry item={day.items.find((i) => i.id === editing.item)!} ex={getExercise(editing.ex)} start={editing} label="Save changes" editing
            onSave={(v) => { saveSet({ ...editing, ...v }); setEditing(null) }} />
          <button class="quiet bad" onClick={() => { saveSet({ ...editing, deleted: true }); setEditing(null) }}>Delete this set</button>
        </Sheet>
      )}
      {finishing && <FinishSheet workout={workout} done={done} total={total} onClose={() => setFinishing(false)} onDone={onClose} />}
    </>
  )
}

type Values = Pick<SetLog, 'weight' | 'reps' | 'seconds' | 'rir'>

function Entry({ item, ex, start, label, editing = false, onSave }: {
  item: Item; ex: Exercise; start?: Values; label: string; editing?: boolean; onSave: (v: Values) => void
}) {
  const { settings } = useApp()
  const loaded = ex.kind === 'load' || ex.kind === 'carry'
  const timed = ex.kind === 'time' || ex.kind === 'carry'
  const [weight, setWeight] = useState(start?.weight ?? null)
  const [reps, setReps] = useState<number | null>(start?.reps ?? item.hi)
  const [seconds, setSeconds] = useState<number | null>(editing ? start?.seconds ?? item.hi : item.hi)
  const [rir, setRir] = useState(editing ? start?.rir ?? null : null)
  const [error, setError] = useState('')

  const save = (effort: number | null) => {
    if (loaded && weight === null) return setError('Enter the weight first.')
    if (timed ? !seconds : reps === null) return setError(timed ? 'Enter the time first.' : 'Enter the reps first.')
    onSave({ weight: loaded ? weight : null, reps: timed ? null : reps, seconds: timed ? seconds : null, rir: effort })
  }
  const secondsStep = (seconds ?? 0) >= 120 ? 60 : 5

  return (
    <form onSubmit={(e) => { e.preventDefault(); save(rir) }}>
      <div class="fields">
        {loaded && (
          <Stepper label={`Weight, ${settings.unit}${ex.loadOn === 'dumbbell' ? ' per hand' : ''}`} value={weight} decimal
            onChange={(v) => { setWeight(v); setError('') }}
            onStep={(dir) => { setWeight(stepWeight(weight, dir, ex, settings)); setError('') }} />
        )}
        {timed ? (
          <Stepper label="Seconds" value={seconds} hint={(seconds ?? 0) >= 60 ? clock(seconds!) : ''} onChange={setSeconds}
            onStep={(dir) => setSeconds(Math.max(5, (seconds ?? 0) + dir * secondsStep))} />
        ) : (
          <Stepper label={ex.perSide ? 'Reps each side' : 'Reps'} value={reps} onChange={setReps}
            onStep={(dir) => setReps(Math.max(0, (reps ?? 0) + dir))} />
        )}
      </div>
      {error && <p class="note bad" role="alert">{error}</p>}
      {item.rir && !timed ? (
        <fieldset>
          <legend>{editing ? 'Reps left in reserve' : `${label}: how many reps were left?`}</legend>
          <div class="rir">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-pressed={editing ? rir === n : undefined}
                class={n >= item.rir![0] && n <= item.rir![1] ? 'aim' : ''} onClick={() => (editing ? setRir(n) : save(n))}>
                {n === 5 ? '5+' : n}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {(editing || !item.rir || timed) && (
        <div class="row">
          {timed && !editing && <button type="button" onClick={() => startTimer(ex.name, seconds ?? 0)}>Start timer</button>}
          <button class="primary">{label}</button>
        </div>
      )}
    </form>
  )
}

function Stepper({ label, value, hint, decimal, onChange, onStep }: {
  label: string; value: number | null; hint?: string; decimal?: boolean
  onChange: (v: number | null) => void; onStep: (dir: 1 | -1) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <div class="stepper">
      <span>{label}{hint && ` (${hint})`}</span>
      <div>
        <button type="button" aria-label={`Lower ${label}`} onClick={() => { setText(null); onStep(-1) }}>−</button>
        <input aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'} value={text ?? value ?? ''} placeholder="–"
          onFocus={(e) => e.currentTarget.select()} onBlur={() => setText(null)}
          onInput={(e) => {
            const raw = e.currentTarget.value.replace(',', '.')
            setText(raw)
            const n = Number(raw)
            const ok = raw.trim() !== '' && n >= 0 && n <= (decimal ? 2000 : 36000) && (decimal || Number.isInteger(n))
            onChange(ok ? n : null)
          }} />
        <button type="button" aria-label={`Raise ${label}`} onClick={() => { setText(null); onStep(1) }}>+</button>
      </div>
    </div>
  )
}

function SwapSheet({ item, ex, onPick, onClose }: {
  item: Item; ex: Exercise; onPick: (ex: string, keep: boolean) => void; onClose: () => void
}) {
  const { settings } = useApp()
  const [keep, setKeep] = useState(false)
  const options = swapOptions(ex.id, settings.equipment)
  return (
    <Sheet title={`Swap ${ex.name}`} onClose={onClose}>
      <label class="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.currentTarget.checked)} />Keep this swap for the rest of the block</label>
      <ul class="options">
        {options.map((o) => (
          <li key={o.id}><button onClick={() => onPick(o.id, keep)}>{o.name}{o.id === item.ex && <em>Planned</em>}</button></li>
        ))}
      </ul>
    </Sheet>
  )
}

function FinishSheet({ workout, done, total, onClose, onDone }: {
  workout: Workout; done: number; total: number; onClose: () => void; onDone: () => void
}) {
  const [effort, setEffort] = useState(workout.effort)
  const [notes, setNotes] = useState(workout.notes)
  const [deleting, setDeleting] = useState(false)
  const finish = () => {
    stopTimer()
    saveWorkout({ ...workout, effort, notes, finishedAt: workout.finishedAt ?? Date.now() })
    onDone()
  }
  return (
    <Sheet title={workout.finishedAt ? 'Session notes' : 'Finish session'} onClose={onClose}>
      <p>{done} of {total} planned sets logged.</p>
      <fieldset>
        <legend>How hard was the whole session? 10 is all-out.</legend>
        <div class="rir ten">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" aria-pressed={effort === n} onClick={() => setEffort(effort === n ? null : n)}>{n}</button>
          ))}
        </div>
      </fieldset>
      <label>Notes<textarea rows={3} maxLength={5000} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} /></label>
      <button class="primary" onClick={finish}>{workout.finishedAt ? 'Save notes' : 'Finish session'}</button>
      {deleting ? (
        <div class="row">
          <button onClick={() => setDeleting(false)}>Keep session</button>
          <button class="danger" onClick={() => { stopTimer(); saveWorkout({ ...workout, deleted: true }); onDone() }}>Delete session and its sets</button>
        </div>
      ) : <button class="quiet bad" onClick={() => setDeleting(true)}>Delete session</button>}
    </Sheet>
  )
}

function TimerBar() {
  const t = useTimer()
  if (!t) return null
  return (
    <div class="timer" role="timer">
      <i style={{ transform: `scaleX(${t.left / t.total})` }} />
      <span>{t.label}</span><b>{clock(t.left)}</b>
      <button onClick={stopTimer}>Skip</button>
    </div>
  )
}
