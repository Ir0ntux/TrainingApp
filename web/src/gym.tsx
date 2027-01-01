import { useState } from 'preact/hooks'
import { EQUIPMENT } from '../../shared/exercises.ts'
import type { Settings } from '../../shared/types.ts'
import { saveSettings, signOut, useApp } from './store.ts'

const KG = { smallestPlate: 1.25, stackStep: 2.5, dumbbells: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24] }
const LB = { smallestPlate: 2.5, stackStep: 5, dumbbells: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50] }

const numbers = (text: string) => text.split(/[\s,;]+/).filter(Boolean).map(Number)

export function Gym({ first = false }: { first?: boolean }) {
  const app = useApp()
  const s = app.settings
  const [unit, setUnit] = useState(s.unit)
  const [equipment, setEquipment] = useState(s.equipment)
  const [plate, setPlate] = useState(String(s.smallestPlate))
  const [stack, setStack] = useState(String(s.stackStep))
  const [dumbbells, setDumbbells] = useState(s.dumbbells.join(', '))
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const has = (id: string) => equipment.includes(id)
  const anyLogged = app.sets.some((x) => !x.deleted && x.weight !== null)

  const pickUnit = (u: Settings['unit']) => {
    setUnit(u)
    const d = u === 'kg' ? KG : LB
    setPlate(String(d.smallestPlate)); setStack(String(d.stackStep)); setDumbbells(d.dumbbells.join(', '))
  }
  const save = async (e: Event) => {
    e.preventDefault()
    const next: Settings = { ready: true, unit, equipment, smallestPlate: Number(plate), stackStep: Number(stack), dumbbells: numbers(dumbbells) }
    if (!(next.smallestPlate > 0) || !(next.stackStep > 0)) return setMessage({ bad: true, text: 'Enter plate and cable steps as numbers above zero.' })
    if (next.dumbbells.some((d) => !(d > 0))) return setMessage({ bad: true, text: 'List dumbbell weights as numbers separated by commas.' })
    setBusy(true)
    setMessage(null)
    try {
      await saveSettings(next)
      setMessage({ bad: false, text: 'Gym saved. New sessions will use it.' })
    } catch (err) {
      setMessage({ bad: true, text: (err as Error).message })
    }
    setBusy(false)
  }

  return (
    <form onSubmit={save}>
      <header class="top">
        <h1>{first ? 'What is in your gym?' : 'My gym'}</h1>
        <p>Sessions only use what you tick. Anything missing is replaced with a match you can do.</p>
      </header>
      <fieldset>
        <legend>Equipment</legend>
        <button type="button" class="quiet" onClick={() => setEquipment(equipment.length === EQUIPMENT.length ? [] : EQUIPMENT.map((e) => e.id))}>
          {equipment.length === EQUIPMENT.length ? 'Clear all' : 'Select all'}
        </button>
        <div class="checks">
          {EQUIPMENT.map((e) => (
            <label key={e.id} class="check">
              <input type="checkbox" checked={has(e.id)}
                onChange={() => setEquipment(has(e.id) ? equipment.filter((x) => x !== e.id) : [...equipment, e.id])} />
              {e.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Weights</legend>
        {anyLogged ? <p>Recorded in {unit === 'kg' ? 'kilograms' : 'pounds'}.</p> : (
          <div class="rir two">
            <button type="button" aria-pressed={unit === 'lb'} onClick={() => pickUnit('lb')}>Pounds</button>
            <button type="button" aria-pressed={unit === 'kg'} onClick={() => pickUnit('kg')}>Kilograms</button>
          </div>
        )}
        <label>Smallest plate you own two of, {unit}<input inputMode="decimal" value={plate} onInput={(e) => setPlate(e.currentTarget.value)} /></label>
        {(has('cable') || has('pulldown')) && (
          <label>Smallest cable or pulldown step, {unit}<input inputMode="decimal" value={stack} onInput={(e) => setStack(e.currentTarget.value)} /></label>
        )}
        {has('dumbbells') && (
          <label>Dumbbells you own, {unit}<input value={dumbbells} onInput={(e) => setDumbbells(e.currentTarget.value)} /></label>
        )}
      </fieldset>
      {message && <p class={`note ${message.bad ? 'bad' : ''}`} role="status">{message.text}</p>}
      <button class="primary" disabled={busy}>{first ? 'Save and see the plan' : 'Save gym'}</button>
      {!first && (app.pending
        ? <p>Sign out is available once your {app.pending} waiting {app.pending === 1 ? 'entry has' : 'entries have'} reached the server.</p>
        : <button type="button" class="quiet" onClick={() => signOut().catch((e) => setMessage({ bad: true, text: e.message }))}>Sign out</button>)}
    </form>
  )
}
