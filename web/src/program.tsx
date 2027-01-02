import { useState } from 'preact/hooks'
import { EQUIPMENT, EXERCISES, getExercise } from '../../shared/exercises.ts'
import { AVOIDABLE, CARDIO_TARGET, DAY_TYPES, GOALS, PROGRAMS, STARTER_WEEK, cardioMinutes, generateBlocks, steadyChoices, trainingDays, weekFrom } from '../../shared/generate.ts'
import { calendar, currentCycle, estimateMinutes, inOrder, isScheduled } from '../../shared/program.ts'
import type { Block, Cycle, DayType, Goal, Inputs, Item, ProgramType } from '../../shared/types.ts'
import { Sheet } from './app.tsx'
import { WEEKDAYS, localDate, newId, shortDate, target } from './format.ts'
import { MaxesCard } from './maxes.tsx'
import { StartDate, canMove } from './start.tsx'
import { Stepper } from './stepper.tsx'
import { saveCycle, useApp } from './store.ts'

const goalList = (goals: Goal[]) => goals.map((g) => GOALS.find((x) => x.id === g)!.short).join(', then ')

export function Program({ onStarted }: { onStarted: () => void }) {
  const app = useApp()
  const cycle = currentCycle(app.cycles)
  const [draft, setDraft] = useState<Cycle | null>(null)
  const [asking, setAsking] = useState(false)

  if (draft) return <Review key={draft.id} cycle={draft} isNew onBack={() => setDraft(null)} onSaved={onStarted} />
  if (!cycle || asking) {
    return (
      <Questions start={cycle?.inputs} replacing={!!cycle} onCancel={cycle ? () => setAsking(false) : undefined}
        onDraft={(inputs) => {
          const id = newId()
          setDraft({ id, createdAt: 0, start: localDate(), inputs, blocks: generateBlocks(id, inputs, app.settings.equipment), ...(cycle?.maxes && { maxes: cycle.maxes }), changes: [], deleted: false, updatedAt: 0 })
          scrollTo(0, 0)
        }} />
    )
  }
  return <Review key={cycle.updatedAt} cycle={cycle} onNew={() => { setAsking(true); scrollTo(0, 0) }} onSaved={() => {}} />
}

function Questions({ start, replacing, onDraft, onCancel }: {
  start?: Inputs; replacing: boolean; onDraft: (i: Inputs) => void; onCancel?: () => void
}) {
  const [goals, setGoals] = useState<Goal[]>(start?.goals ?? [])
  const { equipment } = useApp().settings
  const [program, setProgram] = useState<ProgramType>(start?.program ?? 'general')
  const [week, setWeek] = useState<DayType[]>(start ? weekFrom(start) : STARTER_WEEK.general)
  // A week the person has set is theirs. Until then it follows the program type.
  const [ownWeek, setOwnWeek] = useState(!!start)
  const days = trainingDays(week)
  const bells = equipment.includes('kettlebells')
  const leftOut = EQUIPMENT.filter((e) => !['kbpair', 'throwing'].includes(e.id) && !equipment.includes(e.id)).map((e) => e.name.toLowerCase())
  const needsBells = !bells && week.includes('kettlebell')
  const choose = (p: ProgramType) => {
    setProgram(p)
    if (!ownWeek) setWeek(STARTER_WEEK[p].map((d) => (d === 'kettlebell' && !bells ? 'bodyweight' : d)))
  }
  const [minutes, setMinutes] = useState(start?.minutes ?? 60)
  const [returning, setReturning] = useState(start ? false : true)
  const machines = steadyChoices(equipment)
  const [cardio, setCardio] = useState(machines.find((m) => m.id === start?.cardio)?.id ?? machines[0]!.id)
  const [cardioGoal, setCardioGoal] = useState(start?.cardioGoal ?? CARDIO_TARGET)
  const [liftOnly, setLiftOnly] = useState(start?.liftOnly ?? false)
  const [avoid, setAvoid] = useState<string[]>(start?.avoid ?? [])
  const toggle = (g: Goal) => setGoals(goals.includes(g) ? goals.filter((x) => x !== g) : goals.length < 4 ? [...goals, g] : goals)
  return (
    <>
      <header class="top">
        <h1>Plan a 12-week cycle</h1>
        <p>You get a draft to check and edit before anything starts.</p>
      </header>
      <fieldset>
        <legend>Program type</legend>
        <div class="goals programs">
          {PROGRAMS.map((p) => (
            <button key={p.id} type="button" aria-pressed={program === p.id} onClick={() => choose(p.id)}><span><b>{p.name}</b><small>{p.about}</small></span></button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Your week</legend>
        <div class="week">
          {WEEKDAYS.map((name, d) => (
            <label key={name}>
              {name}
              <select aria-label={name} value={week[d]} class={week[d] === 'off' ? 'off' : ''} onChange={(e) => { setOwnWeek(true); setWeek(week.map((t, i) => (i === d ? e.currentTarget.value as DayType : t))) }}>
                {DAY_TYPES.filter((t) => t.id !== 'kettlebell' || bells || week[d] === 'kettlebell').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <p>{days} training {days === 1 ? 'day' : 'days'} a week. A type you use twice gets a different session each time.</p>
        {ownWeek && <button type="button" class="quiet" onClick={() => { setOwnWeek(false); setWeek(STARTER_WEEK[program].map((d) => (d === 'kettlebell' && !bells ? 'bodyweight' : d))) }}>Use the suggested week</button>}
        {needsBells && <p class="note bad">You left kettlebells out in My gym. Bring them back there to use kettlebell days.</p>}
      </fieldset>
      <fieldset>
        <legend>What matters most? Tap in order, up to four.</legend>
        <div class="goals">
          {GOALS.map((g) => (
            <button key={g.id} type="button" aria-pressed={goals.includes(g.id)} onClick={() => toggle(g.id)}>
              <i>{goals.includes(g.id) ? goals.indexOf(g.id) + 1 : ''}</i>{g.name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Longest normal session, in minutes</legend>
        <div class="rir five">
          {[30, 45, 60, 75, 90].map((n) => <button key={n} type="button" aria-pressed={minutes === n} onClick={() => setMinutes(n)}>{n}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>How has training been lately?</legend>
        <div class="rir two">
          <button type="button" aria-pressed={returning} onClick={() => setReturning(true)}>Coming back</button>
          <button type="button" aria-pressed={!returning} onClick={() => setReturning(false)}>Regular</button>
        </div>
      </fieldset>
      <fieldset>
        <legend>Cardio and stretching</legend>
        <div class="rir two">
          <button type="button" aria-pressed={!liftOnly} onClick={() => setLiftOnly(false)}>In my sessions</button>
          <button type="button" aria-pressed={liftOnly} onClick={() => setLiftOnly(true)}>Separate</button>
        </div>
        {liftOnly && <p>Sessions hold no cardio or stretching, except on days you set to cardio or golf. The app still tracks your weekly cardio.</p>}
      </fieldset>
      <fieldset>
        <legend>Main cardio</legend>
        <div class="goals">
          {machines.map((m) => <button key={m.id} type="button" aria-pressed={cardio === m.id} onClick={() => setCardio(m.id)}>{m.name}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend>Weekly cardio to build up to, in hours</legend>
        <div class="rir five">
          {[150, 210, 240, 300, 360].map((n) => <button key={n} type="button" aria-pressed={cardioGoal === n} onClick={() => setCardioGoal(n)}>{n / 60}</button>)}
        </div>
        <p>2.5 hours is the health guideline. Cardio outside your sessions is logged on the Today screen.</p>
      </fieldset>
      <fieldset>
        <legend>Anything to leave out?</legend>
        <div class="rir two">
          {AVOIDABLE.map((a) => (
            <button key={a.id} type="button" aria-pressed={avoid.includes(a.id)}
              onClick={() => setAvoid(avoid.includes(a.id) ? avoid.filter((x) => x !== a.id) : [...avoid, a.id])}>{a.name}</button>
          ))}
        </div>
      </fieldset>
      <p class="hint">{leftOut.length ? `Uses all the gym equipment except: ${leftOut.join(', ')}.` : 'Uses all the gym equipment.'} Change this in My gym.</p>
      {replacing && <p class="note">Starting a new cycle replaces the current one. Sessions you logged stay under Progress.</p>}
      <button class="primary" disabled={!goals.length || days < 2 || needsBells} onClick={() => onDraft({ program, week, goals, days, minutes, returning, cardio, cardioGoal, avoid, liftOnly })}>
        {days < 2 ? 'Pick at least two training days' : goals.length ? 'Write my program' : 'Pick at least one goal'}
      </button>
      {onCancel && <button class="quiet" onClick={onCancel}>Keep the current cycle</button>}
    </>
  )
}

/** An exercise whose partner was removed is done on its own. */
const unpairSingles = (items: Item[]) =>
  items.map((i) => {
    if (!i.pair || items.some((x) => x.pair === i.pair && x.id !== i.id)) return i
    const { pair: _, ...alone } = i
    return alone
  })

interface Spot { block: number; day: number; item: Item | null }

function Review({ cycle, isNew = false, onBack, onNew, onSaved }: {
  cycle: Cycle; isNew?: boolean; onBack?: () => void; onNew?: () => void; onSaved: () => void
}) {
  const app = useApp()
  const [blocks, setBlocks] = useState(cycle.blocks)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [reason, setReason] = useState('')
  const [maxes, setMaxes] = useState(cycle.maxes)
  const [start, setStart] = useState(cycle.start)
  const dates = start && isScheduled(cycle.blocks) ? calendar(cycle.blocks, app.workouts, localDate(), start) : null
  const begins = (b: Block) => { const d = dates?.weekStart(b.id, 1); return d ? `, from ${shortDate(d)}` : '' }
  const edited = blocks !== cycle.blocks
  const begun = (b: Block) => app.workouts.some((w) => !w.deleted && w.block === b.id)
  const touched = blocks.filter((b, i) => b !== cycle.blocks[i] && begun(b))

  const setItems = (s: Spot, change: (items: Item[]) => Item[]) =>
    setBlocks(blocks.map((b, bi) => (bi !== s.block ? b : {
      ...b, days: b.days.map((d, di) => (di !== s.day ? d : { ...d, items: unpairSingles(change(d.items)) })),
    })))
  const save = () => {
    const changes = touched.map((b) => ({ at: Date.now(), block: b.id, reason: reason.trim() }))
    saveCycle({ ...cycle, createdAt: cycle.createdAt || Date.now(), blocks, ...(start && { start }), ...(maxes && { maxes }), changes: [...cycle.changes, ...changes] })
    onSaved()
  }
  const lift = (b: Block) => b.days.filter((d) => d.type === 'Lift').length

  return (
    <>
      <header class="top">
        <h1>{isNew ? 'Your draft program' : 'Your program'}</h1>
        <p>{cycle.inputs.program && `${PROGRAMS.find((p) => p.id === cycle.inputs.program)!.name}. `}Built for {goalList(cycle.inputs.goals)}. Tap any exercise to change it.</p>
      </header>
      {canMove(cycle, app.workouts) && (
        <StartDate start={start} onChange={(date) => {
          setStart(date)
          // A draft, or a program with other edits open, is saved as a whole.
          if (!isNew && !edited) saveCycle({ ...cycle, start: date })
        }} />
      )}
      <MaxesCard blocks={blocks} maxes={maxes} onSave={(m) => {
        setMaxes(m)
        // A draft, or a program with other edits open, is saved as a whole.
        if (!isNew && !edited) saveCycle({ ...cycle, maxes: m })
      }} />
      {blocks.map((block, bi) => {
        const cardio = cardioMinutes(block)
        return (
          <details key={block.id} class="card" open={bi === 0}>
            <summary>{block.name}<small>Weeks {bi * 4 + 1}–{bi * 4 + block.weeks.length}{begins(block)}</small></summary>
            <div class="facts">
              <p>{block.aim}</p>
              <p>
                {lift(block) === block.days.length ? `${lift(block)} lifting days a week.` : `${lift(block)} lifting and ${block.days.length - lift(block)} conditioning days a week.`}
                {cardio > 0 && ` Sessions hold ${cardio} minutes of cardio.`}
              </p>
              {block.weeks.some((w) => w.cardio) && (
                <p>Total cardio goal by week: {block.weeks.map((w) => `${Math.floor((w.cardio ?? 0) / 60)}:${String((w.cardio ?? 0) % 60).padStart(2, '0')}`).join(', ')} hours. {cardio > 0 ? 'Make up the rest outside sessions.' : 'This is done outside sessions.'}</p>
              )}
              {cycle.changes.filter((c) => c.block === block.id).map((c) => (
                <p key={c.at}><em>Changed {new Date(c.at).toLocaleDateString()}: {c.reason}</em></p>
              ))}
            </div>
            {inOrder(block.days, start).map((day) => {
              const di = block.days.indexOf(day)
              const full = estimateMinutes(block, day, 2)
              const short = estimateMinutes(block, day, 2, false)
              return (
                <details key={day.id} class={day.type}>
                  <summary><span>{day.weekday !== undefined && <em>{WEEKDAYS[day.weekday]}</em>}{day.name}</span><small>{short < full ? `${short}–${full}` : full} min</small></summary>
                  <div class="lines">
                    {day.items.map((item) => {
                      const ex = getExercise(item.ex)
                      return (
                        <button key={item.id} onClick={() => setSpot({ block: bi, day: di, item })}>
                          <b>{ex.name}</b><em>{[item.pair && `Pair ${item.pair}`, item.optional && 'Optional'].filter(Boolean).join(', ')}</em>
                          <small>{target(item, ex, item.sets)}</small>
                          {item.why && <small>{item.why}</small>}
                        </button>
                      )
                    })}
                  </div>
                  <button class="quiet" onClick={() => setSpot({ block: bi, day: di, item: null })}>Add an exercise</button>
                </details>
              )
            })}
          </details>
        )
      })}

      {touched.length > 0 && (
        <label>
          You have started {touched.map((b) => b.name).join(' and ')}. Why change it now?
          <input value={reason} maxLength={500} placeholder="Such as travel, soreness or missed weeks" onInput={(e) => setReason(e.currentTarget.value)} />
        </label>
      )}
      {isNew ? (
        <>
          <button class="primary" onClick={save}>Start this program</button>
          <button class="quiet" onClick={onBack}>Change my answers</button>
        </>
      ) : edited ? (
        <>
          <button class="primary" disabled={touched.length > 0 && !reason.trim()} onClick={save}>Save changes</button>
          <button class="quiet" onClick={() => { setBlocks(cycle.blocks); setReason('') }}>Discard changes</button>
        </>
      ) : <button onClick={onNew}>Plan a new cycle</button>}

      {spot && (
        <ItemSheet item={spot.item} onClose={() => setSpot(null)}
          onRemove={() => { setItems(spot, (items) => items.filter((i) => i.id !== spot.item!.id)); setSpot(null) }}
          onSave={(next) => {
            setItems(spot, (items) => (spot.item ? items.map((i) => (i.id === next.id ? next : i)) : [...items, next]))
            setSpot(null)
          }} />
      )}
    </>
  )
}

const PATTERNS = [...new Set(EXERCISES.map((e) => e.pattern))]

function ItemSheet({ item, onSave, onRemove, onClose }: {
  item: Item | null; onSave: (i: Item) => void; onRemove: () => void; onClose: () => void
}) {
  const { settings } = useApp()
  const [ex, setEx] = useState(item?.ex ?? '')
  const [sets, setSets] = useState<number | null>(item?.sets ?? 3)
  const [lo, setLo] = useState<number | null>(item?.lo ?? 8)
  const [hi, setHi] = useState<number | null>(item?.hi ?? 10)
  const usable = (id: string) => id === item?.ex || getExercise(id).needs.every((n) => settings.equipment.includes(n))
  const timed = (id: string) => ['time', 'carry'].includes(getExercise(id).kind)
  const pick = (id: string) => {
    // Reps and seconds are not interchangeable, so the target resets when the kind changes.
    if (!ex || timed(id) !== timed(ex)) { setLo(timed(id) ? 30 : 8); setHi(timed(id) ? 30 : 10) }
    setEx(id)
  }
  const unit = ex && timed(ex) ? 'seconds' : 'reps'
  const step = (v: number | null, dir: number) => Math.max(1, (v ?? 0) + dir * (unit === 'seconds' ? ((v ?? 0) >= 120 ? 60 : 5) : 1))
  const ready = ex && sets && sets <= 20 && lo && hi && lo <= hi && hi <= 86400
  const save = () => {
    const base: Item = item ?? { id: newId(), ex, sets: 3, lo: 8, hi: 10, rest: 60 }
    const next = { ...base, ex, sets: sets!, lo: lo!, hi: hi! }
    if (ex !== item?.ex) {
      delete next.why
      delete next.note
      if (getExercise(ex).kind === 'load') next.rir ??= [2, 3]
      else if (timed(ex)) delete next.rir
    }
    onSave(next)
  }
  return (
    <Sheet title={item ? 'Change exercise' : 'Add an exercise'} onClose={onClose}>
      <label>
        Exercise
        <select value={ex} onChange={(e) => pick(e.currentTarget.value)}>
          {!item && <option value="" disabled>Choose one</option>}
          {PATTERNS.map((p) => (
            <optgroup key={p} label={p}>
              {EXERCISES.filter((e) => e.pattern === p && usable(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <Stepper label="Sets" value={sets} onChange={setSets} onStep={(d) => setSets(Math.max(1, (sets ?? 0) + d))} />
      <div class="fields">
        <Stepper label={`Lowest ${unit}`} value={lo} onChange={setLo} onStep={(d) => { const v = step(lo, d); setLo(v); if (hi !== null && v > hi) setHi(v) }} />
        <Stepper label={`Highest ${unit}`} value={hi} onChange={setHi} onStep={(d) => { const v = step(hi, d); setHi(v); if (lo !== null && v < lo) setLo(v) }} />
      </div>
      <button class="primary" disabled={!ready} onClick={save}>{item ? 'Use this' : 'Add to the day'}</button>
      {item && <button class="quiet bad" onClick={onRemove}>Remove from the day</button>}
    </Sheet>
  )
}
