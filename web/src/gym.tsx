import { useState } from 'preact/hooks'
import { EQUIPMENT, USUAL, equipmentFor } from '../../shared/exercises.ts'
import type { Settings } from '../../shared/types.ts'
import { saveSettings, useApp } from './store.ts'

const SHOWN = EQUIPMENT.filter((e) => e.id !== 'kbpair')

const numbers = (text: string) => text.split(/[\s,;]+/).filter(Boolean).map(Number)
/** Kettlebells are often marked in kilograms, so a weight can carry its own unit and is changed to the gym's. */
const bells = (text: string, unit: Settings['unit']) =>
  numbers(text.toLowerCase().replace(/([\d.]+)\s*(kgs?|lbs?)(?![a-z])/g, (_, n, u) =>
    `${u[0] === unit[0] ? n : Math.round(unit === 'lb' ? n * 2.20462 : n / 2.20462)}`))

export function Gym() {
  const app = useApp()
  const s = app.settings
  const [unit, setUnit] = useState(s.unit)
  const [out, setOut] = useState(SHOWN.map((e) => e.id).filter((e) => !s.equipment.includes(e)))
  const [plate, setPlate] = useState(String(s.smallestPlate))
  const [stack, setStack] = useState(String(s.stackStep))
  const [dumbbells, setDumbbells] = useState(s.dumbbells.join(', '))
  const [kettlebells, setKettlebells] = useState(s.kettlebells.join(', '))
  const [pairs, setPairs] = useState(s.kettlebellPairs.join(', '))
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const has = (id: string) => !out.includes(id)
  const anyLogged = app.unitLocked || app.sets.some((x) => !x.deleted && x.weight !== null)

  const pickUnit = (u: Settings['unit']) => {
    setUnit(u)
    const d = USUAL[u]
    setPlate(String(d.smallestPlate)); setStack(String(d.stackStep)); setDumbbells(d.dumbbells.join(', ')); setKettlebells(d.kettlebells.join(', ')); setPairs('')
  }
  const save = async (e: Event) => {
    e.preventDefault()
    // Weights are shared, so leaving kettlebells out must not clear them for someone else.
    const two = bells(pairs, unit)
    const one = [...bells(kettlebells, unit), ...two]
    const next: Settings = { ready: true, unit, equipment: equipmentFor(out, two), smallestPlate: Number(plate), stackStep: Number(stack), dumbbells: numbers(dumbbells), kettlebells: one, kettlebellPairs: two }
    if (!(next.smallestPlate > 0) || !(next.stackStep > 0)) return setMessage({ bad: true, text: 'Enter plate and cable steps as numbers above zero.' })
    if (next.dumbbells.some((d) => !(d > 0))) return setMessage({ bad: true, text: 'List dumbbell weights as numbers separated by commas.' })
    if (next.kettlebells.some((d) => !(d > 0))) return setMessage({ bad: true, text: 'List kettlebell weights as numbers separated by commas, such as 35, 20kg.' })
    if (has('kettlebells') && !one.length) return setMessage({ bad: true, text: 'Add the kettlebells you own, or leave kettlebells out.' })
    setBusy(true)
    setMessage(null)
    try {
      await saveSettings(next)
      setKettlebells([...new Set(one)].sort((a, b) => a - b).join(', '))
      setPairs(two.join(', '))
      setMessage({ bad: false, text: 'Gym saved. New sessions will use it.' })
    } catch (err) {
      setMessage({ bad: true, text: (err as Error).message })
    }
    setBusy(false)
  }

  return (
    <form onSubmit={save}>
      <header class="top">
        <h1>My gym</h1>
        <p>Your sessions can use all the equipment below. Tick anything you want left out, and it is replaced with a match you can do.</p>
      </header>
      <fieldset>
        <legend>Equipment to leave out</legend>
        {app.profiles.length > 1 && <p>This changes your sessions only.</p>}
        <div class="checks">
          {SHOWN.map((e) => (
            <label key={e.id} class="check">
              <input type="checkbox" checked={out.includes(e.id)}
                onChange={() => setOut(has(e.id) ? [...out, e.id] : out.filter((x) => x !== e.id))} />
              {e.name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Weights</legend>
        {app.profiles.length > 1 && <p>Shared by everyone here.</p>}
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
        {has('kettlebells') && (
          <label>Kettlebells you own, {unit}<input value={kettlebells} onInput={(e) => setKettlebells(e.currentTarget.value)} />
            <small>Add new ones here any time. Write 24kg or 53lb and it is converted.</small></label>
        )}
        {has('kettlebells') && (
          <label>Kettlebells you own two of, {unit}<input value={pairs} placeholder="Leave empty if none match" onInput={(e) => setPairs(e.currentTarget.value)} /></label>
        )}
      </fieldset>
      {message && <p class={`note ${message.bad ? 'bad' : ''}`} role="status">{message.text}</p>}
      <button class="primary" disabled={busy}>Save gym</button>
    </form>
  )
}
