import { useEffect, useRef, useState } from 'preact/hooks'
import { getExercise, swapOptions } from '../../shared/exercises.ts'
import { currentCycle, findBlock, pastSessions, planOf } from '../../shared/program.ts'
import { changeWeight, setRows, type Row } from '../../shared/rows.ts'
import { shortenRest } from '../../shared/shorten.ts'
import { advise, stepWeight } from '../../shared/progress.ts'
import type { Exercise, Item, SetLog, Workout } from '../../shared/types.ts'
import { Sheet, SyncNote } from './app.tsx'
import { clock, elapsed, newId, showDate, showSet, target } from './format.ts'
import { Stepper } from './stepper.tsx'
import { saveSet, saveWorkout, useApp } from './store.ts'
import { plannedEffort } from '../../shared/volume.ts'
import { allowSound, startTimer, stopTimer, useNow, useTimer, useWakeLock } from './timer.ts'
import { WarmUp } from './warmup.tsx'

export function Session({ workout, onClose }: { workout: Workout; onClose: () => void }) {
  const app = useApp()
  const { unit } = app.settings
  const day = planOf(workout, app.cycles)
  const weeks = findBlock(app.cycles, workout.block)?.weeks ?? []
  const lighter = workout.week === weeks.length && (weeks.at(-1)?.setChange ?? 0) < 0
  const mine = app.sets.filter((s) => s.workout === workout.id && !s.deleted)
  const logs = (item: string) => mine.filter((s) => s.item === item).sort((a, b) => a.n - b.n)
  const left = (item: Item) => item.sets - logs(item.id).length
  const [active, setActive] = useState<string | null>(
    () => (workout.finishedAt ? null : day?.items.find((i) => left(i) > 0)?.id ?? null),
  )
  const [about, setAbout] = useState<string | null>(null)
  const [swapping, setSwapping] = useState<Item | null>(null)
  const [editing, setEditing] = useState<SetLog | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [cutting, setCutting] = useState(false)
  useWakeLock()
  // Keep the next set clear of the top bar and the rest timer.
  const nextRow = useRef<HTMLTableRowElement>(null)
  useEffect(() => { nextRow.current?.scrollIntoView({ block: 'nearest' }) }, [active, mine.length])
  /** Set rows as last drawn, for taps that arrive while a typed entry is still being saved. */
  const latest = useRef({ log: (_id: string, _row: Row, _amount: number) => {} })
  const drawn = useRef(new Map<string, Row>())

  if (!day) {
    return <main><button class="quiet" onClick={onClose}>Back</button><p class="note bad">The plan for this session is missing. Its sets are still stored.</p></main>
  }

  const exerciseFor = (item: Item) => getExercise(workout.swaps[item.id]?.ex ?? item.ex)
  const total = day.items.reduce((n, i) => n + i.sets, 0)
  const done = day.items.reduce((n, i) => n + Math.min(i.sets, logs(i.id).length), 0)
  // A finished session keeps the weights it was given, whatever maxes are entered later.
  const maxes = Object.fromEntries(Object.entries(currentCycle(app.cycles)?.maxes ?? {}).filter(([, m]) => !workout.finishedAt || m.at < workout.finishedAt))

  const lines = day.items.map((item) => {
    const ex = exerciseFor(item)
    const past = pastSessions(ex.id, workout, app.workouts, app.sets)
    const advice = advise(item, ex, past, app.settings, { at: workout.startedAt, lighter, maxes })
    return { item, ex, past, advice, reps: advice.reps ?? item.hi, rows: setRows(item, advice.weight, logs(item.id)) }
  })
  const keyOf = (rows: Row[], i: number) => (rows.findIndex((r) => r.n === rows[i]!.n) === i ? rows[i]!.n : rows[i]!.log!.id)
  drawn.current = new Map(lines.flatMap(({ item, rows }) => rows.map((r, i): [string, Row] => [`${item.id}:${keyOf(rows, i)}`, r])))

  const saveItem = (next: Item, swaps = workout.swaps) =>
    saveWorkout({ ...workout, swaps, plan: { ...day, items: day.items.map((i) => (i.id === next.id ? next : i)) } })

  const log = (item: Item, row: Row, amount: number) => {
    const ex = exerciseFor(item)
    saveSet({
      id: newId(), workout: workout.id, item: item.id, ex: ex.id, n: row.n, weight: isLoaded(ex) ? row.weight : null,
      reps: isTimed(ex) ? null : amount, seconds: isTimed(ex) ? amount : null, rir: null, deleted: false, updatedAt: 0,
    })
    if (workout.finishedAt) return
    const count = logs(item.id).length
    const remaining = (i: Item) => left(i) - (i.id === item.id ? 1 : 0)
    // Within a pair, go to the partner that is behind. Otherwise finish this, then move on.
    const partner = day.items.find((i) => i.pair && i.pair === item.pair && i.id !== item.id)
    const at = day.items.indexOf(item)
    const next = partner && remaining(partner) > 0 && logs(partner.id).length <= count ? partner
      : remaining(item) > 0 ? item
      : partner && remaining(partner) > 0 ? partner
      : [...day.items.slice(at + 1), ...day.items.slice(0, at)].find((i) => remaining(i) > 0)
    setActive(next?.id ?? null)
    if (next) startTimer('Rest', item.rest)
    else { stopTimer(); setFinishing(true) }
  }
  const typeActual = (item: Item, row: Row, amount: number | null) => {
    if (amount === null) { if (row.log) saveSet({ ...row.log, deleted: true }); return }
    if (!row.log) return log(item, row, amount)
    saveSet({ ...row.log, ...(isTimed(getExercise(row.log.ex)) ? { seconds: amount } : { reps: amount }) })
  }
  const typeWeight = (item: Item, row: Row, weight: number | null) => {
    if (row.log) {
      if (weight === null) return
      saveSet({ ...row.log, weight })
      // Sets below follow this one again.
      if (item.weights && item.weights.length > row.n) saveItem(changeWeight(item, row.n, weight))
    } else saveItem(changeWeight(item, row.n, weight))
  }

  // A tick waits for a typed weight to be saved, so it must use the newest version of this function.
  latest.current.log = (id, row, amount) => log(day.items.find((i) => i.id === id)!, row, amount)

  const shown = lines.find((l) => l.item.id === about)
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
      <main class="session" onClick={allowSound}>
        <div class="when">
          <p>Week {workout.week}, {showDate(workout.date)}{day.minutes && `, cut to ${day.minutes} min`}</p>
          {!workout.finishedAt && done < total && <button class="quiet" onClick={() => setCutting(true)}>Short on time</button>}
        </div>
        <SessionClock workout={workout} />
        {!workout.finishedAt && <p class="hint">Type what you got under Actual, or tap ✓ if you hit the target.</p>}
        {lines.map(({ item, ex, past, advice, reps, rows }) => {
          const isActive = active === item.id
          const next = isActive ? rows.find((r) => !r.log) : undefined
          const loaded = isLoaded(ex)
          const timed = isTimed(ex)
          const unweighed = loaded && rows.find((r) => r.log && r.weight === null)
          return (
            <section key={item.id} class={`card item ${isActive ? 'active' : ''}`}>
              <button class="head" aria-label={`${ex.name}, details`} onClick={() => setAbout(item.id)}>
                <span>
                  {(item.pair || item.optional) && <em>{[item.pair && `Pair ${item.pair}`, item.optional && 'Optional'].filter(Boolean).join(', ')}</em>}
                  <b>{ex.name}</b>
                  <small>{target(item, ex, item.sets)}{(ex.loadOn === 'dumbbell' || ex.double) && ', weight per hand'}</small>
                  {past[0] && <small>Last time: {past[0].sets.map((s) => showSet(s, unit)).join(' / ')}</small>}
                  {isActive && advice.why && !rows.some((r) => r.log) && <small class="why">{advice.why}</small>}
                </span>
                <i>Details</i>
              </button>
              <WarmUp item={item} items={day.items} exerciseFor={(i) => exerciseFor(i).id} />
              <table class="sheetlike">
                <thead>
                  <tr>
                    <th scope="col">Set</th>
                    <th scope="col">{loaded ? `Weight (${unit})` : 'Weight'}</th>
                    <th scope="col">{timed ? 'Time' : 'Reps'}</th>
                    <th scope="col">Actual</th>
                    <th scope="col"><span class="unseen">Done</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const key = keyOf(rows, i)
                    const name = `${ex.name}, set ${i + 1}`
                    const actual = row.log ? (timed ? row.log.seconds : row.log.reps) : null
                    return (
                      <tr key={key} ref={row === next ? nextRow : undefined} class={row.log ? 'done' : row === next ? 'next' : ''}>
                        <th scope="row">{i + 1}</th>
                        <td>
                          {loaded
                            ? <Cell label={`${name}, weight`} value={row.weight === null ? '' : String(row.weight)} decimal read={readWeight} onSave={(v) => typeWeight(item, row, v)} />
                            : <span aria-label="No weight">–</span>}
                        </td>
                        <td>{timed ? clock(reps) : reps}</td>
                        <td>
                          <Cell label={`${name}, actual`} value={actual === null ? '' : timed ? clock(actual) : String(actual)}
                            decimal={timed} read={timed ? (t) => readTime(t, item.hi >= 120) : readReps} onSave={(v) => typeActual(item, row, v)} />
                        </td>
                        <td>
                          <Tick name={name} done={!!row.log} row={() => drawn.current.get(`${item.id}:${key}`)!}
                            onLog={(r) => latest.current.log(item.id, r, reps)} onEdit={setEditing} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {unweighed && <p class="note bad">Add the weight you used for set {unweighed.n}.</p>}
              {next && timed && <button class="countdown" onClick={() => startTimer(ex.name, item.hi)}>Start {clock(item.hi)} timer</button>}
            </section>
          )
        })}
        {!workout.finishedAt && <button class="primary" onClick={() => setFinishing(true)}>Finish session</button>}
      </main>
      <TimerBar />

      {shown && (
        <Sheet title={shown.ex.name} onClose={() => setAbout(null)}>
          {(shown.ex.cue || shown.item.note) && <p>{[shown.item.note, shown.ex.cue].filter(Boolean).join(' ')}</p>}
          {shown.advice.why && <p>{shown.advice.why}</p>}
          {shown.item.why && <p>{shown.item.why}</p>}
          <div class="row">
            <button disabled={shown.item.sets <= 1 || shown.rows.length > shown.item.sets || !!shown.rows.at(-1)?.log}
              onClick={() => saveItem({ ...shown.item, sets: shown.item.sets - 1 })}>Remove last set</button>
            <button disabled={shown.rows.length >= 20} onClick={() => { saveItem({ ...shown.item, sets: shown.rows.length + 1 }); if (!workout.finishedAt) setActive(shown.item.id) }}>Add a set</button>
          </div>
          {logs(shown.item.id).length === 0 && swapOptions(shown.ex.id, app.settings.equipment).length > 0 && (
            <button onClick={() => { setSwapping(shown.item); setAbout(null) }}>Swap exercise</button>
          )}
        </Sheet>
      )}
      {swapping && (
        <SwapSheet item={swapping} ex={exerciseFor(swapping)} onClose={() => setSwapping(null)}
          onPick={(ex, keep) => {
            // Weights typed for the old exercise mean nothing for the new one.
            saveItem(changeWeight(swapping, 1, null), { ...workout.swaps, [swapping.id]: { ex, keep } })
            setSwapping(null)
          }} />
      )}
      {editing && (
        <Sheet title={getExercise(editing.ex).name} onClose={() => setEditing(null)}>
          <Entry item={day.items.find((i) => i.id === editing.item)!} ex={getExercise(editing.ex)} start={editing}
            onSave={(v) => { saveSet({ ...editing, ...v }); setEditing(null) }} />
          <button class="quiet bad" onClick={() => { saveSet({ ...editing, deleted: true }); setEditing(null) }}>Delete this set</button>
        </Sheet>
      )}
      {cutting && (
        <Sheet title="How many minutes are left?" onClose={() => setCutting(false)}>
          <p>What you have logged stays. The rest is cut to fit, with the main lift kept longest.</p>
          <div class="times">
            {[10, 15, 20, 30].map((m) => (
              <button key={m} onClick={() => {
                const plan = shortenRest(day, (id) => logs(id).length, m, (i) => exerciseFor(i).id)
                saveWorkout({ ...workout, plan })
                setActive(plan.items.find((i) => i.sets > logs(i.id).length)?.id ?? null)
                setCutting(false)
              }}>{m} min</button>
            ))}
          </div>
        </Sheet>
      )}
      {finishing && <FinishSheet workout={workout} sets={mine} done={done} total={total} onClose={() => setFinishing(false)} onDone={onClose} />}
    </>
  )
}

const isLoaded = (ex: Exercise) => ex.kind === 'load' || ex.kind === 'carry'
const isTimed = (ex: Exercise) => ex.kind === 'time' || ex.kind === 'carry'

/** Each reader gives a number, or undefined for text that makes no sense. */
type Read = (text: string) => number | undefined
const readWeight: Read = (t) => { const n = Number(t.replace(',', '.')); return n >= 0 && n <= 2000 ? n : undefined }
const readReps: Read = (t) => { const n = Number(t); return Number.isInteger(n) && n >= 0 && n <= 1000 ? n : undefined }
/** Time as 1:30, or a plain number in the unit the target is in. */
const readTime = (t: string, minutes: boolean): number | undefined => {
  const parts = /^(\d+):([0-5]?\d)$/.exec(t)
  const n = parts ? Number(parts[1]) * 60 + Number(parts[2]) : Math.round(Number(t.replace(',', '.')) * (minutes ? 60 : 1))
  return n > 0 && n <= 36000 ? n : undefined
}

/** A box in the sheet. What is typed is saved on leaving it. Null means it was cleared. */
function Cell({ label, value, decimal, read, onSave }: { label: string; value: string; decimal?: boolean; read: Read; onSave: (v: number | null) => void }) {
  const [text, setText] = useState<string | null>(null)
  const typed = text?.trim()
  const bad = !!typed && read(typed) === undefined
  return (
    <input aria-label={label} aria-invalid={bad} inputMode={decimal ? 'decimal' : 'numeric'} autoComplete="off" enterKeyHint="done" value={text ?? value}
      onFocus={(e) => e.currentTarget.select()}
      onInput={(e) => setText(e.currentTarget.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
      onBlur={() => {
        setText(null)
        if (typed === undefined || typed === value || bad) return
        onSave(typed ? read(typed)! : null)
      }} />
  )
}

/** Logs the set as prescribed. Once it is logged, opens it for editing. */
function Tick({ name, done, row, onLog, onEdit }: { name: string; done: boolean; row: () => Row; onLog: (r: Row) => void; onEdit: (s: SetLog) => void }) {
  const before = useRef<boolean | null>(null)
  return (
    <button class="tick" aria-label={done ? `Edit ${name}` : `Log ${name}`}
      onPointerDown={() => { before.current = done }}
      onClick={() => {
        const wasDone = before.current ?? done
        before.current = null
        // Leaving a box saves what was typed in it, and that may already have logged this set.
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
        setTimeout(() => {
          const now = row()
          if (!now.log) onLog(now)
          else if (wasDone) onEdit(now.log)
        })
      }}>✓</button>
  )
}

/** When the session started and how long it has run. */
function SessionClock({ workout }: { workout: Workout }) {
  const now = useNow(!workout.finishedAt)
  const ran = (workout.finishedAt ?? now) - workout.startedAt
  const started = new Date(workout.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  // Left open for hours, the count says nothing about the training.
  if (ran > 4 * 3600_000) return <p class="clock"><span>Started at {started}</span></p>
  return <p class="clock"><span>Started at {started}</span><b role="timer" aria-label="Session time">{elapsed(ran)}</b></p>
}

type Values = Pick<SetLog, 'weight' | 'reps' | 'seconds' | 'rir'>

/** Every detail of a logged set, including how many reps were left. */
function Entry({ item, ex, start, onSave }: { item: Item; ex: Exercise; start: Values; onSave: (v: Values) => void }) {
  const { settings } = useApp()
  const loaded = isLoaded(ex)
  const timed = isTimed(ex)
  const [weight, setWeight] = useState(start.weight)
  const [reps, setReps] = useState(start.reps)
  const [seconds, setSeconds] = useState(start.seconds)
  const [rir, setRir] = useState(start.rir)
  const [error, setError] = useState('')
  const save = () => {
    if (loaded && weight === null) return setError('Enter the weight first.')
    if (timed ? !seconds : reps === null) return setError(timed ? 'Enter the time first.' : 'Enter the reps first.')
    onSave({ weight: loaded ? weight : null, reps: timed ? null : reps, seconds: timed ? seconds : null, rir })
  }
  return (
    <form onSubmit={(e) => { e.preventDefault(); save() }}>
      <div class="fields">
        {loaded && (
          <Stepper label={`Weight, ${settings.unit}${ex.loadOn === 'dumbbell' || ex.double ? ' per hand' : ''}`} value={weight} decimal
            onChange={(v) => { setWeight(v); setError('') }}
            onStep={(dir) => { setWeight(stepWeight(weight, dir, ex, settings)); setError('') }} />
        )}
        {timed ? (
          <Stepper label="Seconds" value={seconds} hint={(seconds ?? 0) >= 60 ? clock(seconds!) : ''} onChange={setSeconds}
            onStep={(dir) => setSeconds(Math.max(5, (seconds ?? 0) + dir * ((seconds ?? 0) >= 120 ? 60 : 5)))} />
        ) : (
          <Stepper label={ex.perSide ? 'Reps each side' : 'Reps'} value={reps} onChange={setReps}
            onStep={(dir) => setReps(Math.max(0, (reps ?? 0) + dir))} />
        )}
      </div>
      {item.rir && !timed && (
        <fieldset>
          <legend>Reps left in reserve (optional)</legend>
          <div class="rir">
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-pressed={rir === n} class={n >= item.rir![0] && n <= item.rir![1] ? 'aim' : ''}
                onClick={() => setRir(rir === n ? null : n)}>{n === 5 ? '5+' : n}</button>
            ))}
          </div>
        </fieldset>
      )}
      {error && <p class="note bad" role="alert">{error}</p>}
      <button class="primary">Save changes</button>
    </form>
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

function FinishSheet({ workout, sets, done, total, onClose, onDone }: {
  workout: Workout; sets: SetLog[]; done: number; total: number; onClose: () => void; onDone: () => void
}) {
  const [effort, setEffort] = useState(workout.effort)
  const plan = planOf(workout, useApp().cycles)
  const aim = plan && plannedEffort(plan.items)
  const [notes, setNotes] = useState(workout.notes)
  const [deleting, setDeleting] = useState(false)
  const finish = () => {
    stopTimer()
    // Finished long after the last set, the session ended with that set.
    const last = Math.max(workout.startedAt, ...sets.map((s) => s.updatedAt))
    const end = Date.now() - last > 3600_000 && sets.length ? last : Date.now()
    saveWorkout({ ...workout, effort, notes, finishedAt: workout.finishedAt ?? end })
    onDone()
  }
  return (
    <Sheet title={workout.finishedAt ? 'Session notes' : 'Finish session'} onClose={onClose}>
      <p>{done} of {total} planned sets logged.</p>
      <fieldset>
        <legend>How hard was the whole session (RPE)? 10 is all-out.</legend>
        <div class="rir ten">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" aria-pressed={effort === n} onClick={() => setEffort(effort === n ? null : n)}>{n}</button>
          ))}
        </div>
        {aim && <p>The plan aims for {aim[0]} to {aim[1]}. If you land outside that, the app offers a change in sets.</p>}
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
