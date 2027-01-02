import { useState } from 'preact/hooks'
import { EQUIPMENT } from '../../shared/exercises.ts'
import type { Settings } from '../../shared/types.ts'
import { saveSettings, useApp } from './store.ts'

const KG = { smallestPlate: 1.25, stackStep: 2.5, kettlebells: [8, 12, 16, 20, 24], dumbbells: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24] }
const LB = { smallestPlate: 2.5, stackStep: 5, kettlebells: [18, 26, 35, 44, 53], dumbbells: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50] }

const SHOWN = EQUIPMENT.filter((e) => e.id !== 'kbpair')

const numbers = (text: string) => text.split(/[\s,;]+/).filter(Boolean).map(Number)
/** Kettlebells are often marked in kilograms, so a weight can carry its own unit and is changed to the gym's. */
const bells = (text: string, unit: Settings['unit']) =>
  numbers(text.toLowerCase().replace(/([\d.]+)\s*(kgs?|lbs?)(?![a-z])/g, (_, n, u) =>
    `${u[0] === unit[0] ? n : Math.round(unit === 'lb' ? n * 2.20462 : n / 2.20462)}`))

export function Gym({ first = false }: { first?: boolean }) {
  const app = useApp()
  const s = app.settings
  const [unit, setUnit] = useState(s.unit)
  const [equipment, setEquipment] = useState(s.equipment.filter((e) => e !== 'kbpair'))
  const [plate, setPlate] = useState(String(s.smallestPlate))
  const [stack, setStack] = useState(String(s.stackStep))
  const [dumbbells, setDumbbells] = useState(s.dumbbells.join(', '))
  const usual = (u: Settings['unit']) => (u === 'kg' ? KG : LB).kettlebells.join(', ')
  const [kettlebells, setKettlebells] = useState(s.kettlebells.join(', ') || usual(s.unit))
  const [pairs, setPairs] = useState(s.kettlebellPairs.join(', '))
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const has = (id: string) => equipment.includes(id)
  const anyLogged = app.unitLocked || app.sets.some((x) => !x.deleted && x.weight !== null)

  const pickUnit = (u: Settings['unit']) => {
    setUnit(u)
    const d = u === 'kg' ? KG : LB
    setPlate(String(d.smallestPlate)); setStack(String(d.stackStep)); setDumbbells(d.dumbbells.join(', ')); setKettlebells(usual(u)); setPairs('')
  }
  const save = async (e: Event) => {
    e.preventDefault()
    const two = has('kettlebells') ? bells(pairs, unit) : []
    const one = has('kettlebells') ? [...bells(kettlebells, unit), ...two] : s.kettlebells
    const next: Settings = { ready: true, unit, equipment: two.length ? [...equipment, 'kbpair'] : equipment, smallestPlate: Number(plate), stackStep: Number(stack), dumbbells: numbers(dumbbells), kettlebells: one, kettlebellPairs: has('kettlebells') ? two : s.kettlebellPairs }
    if (!(next.smallestPlate > 0) || !(next.stackStep > 0)) return setMessage({ bad: true, text: 'Enter plate and cable steps as numbers above zero.' })
    if (next.dumbbells.some((d) => !(d > 0))) return setMessage({ bad: true, text: 'List dumbbell weights as numbers separated by commas.' })
    if (next.kettlebells.some((d) => !(d > 0))) return setMessage({ bad: true, text: 'List kettlebell weights as numbers separated by commas, such as 35, 20kg.' })
    if (has('kettlebells') && !one.length) return setMessage({ bad: true, text: 'Add the kettlebells you own, or untick Kettlebells.' })
    setBusy(true)
    setMessage(null)
    try {
      await saveSettings(next)
      if (has('kettlebells')) { setKettlebells([...new Set(one)].sort((a, b) => a - b).join(', ')); setPairs(two.join(', ')) }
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
        <p>Sessions only use what you tick. Anything missing is replaced with a match you can do.{app.profiles.length > 1 && ' Everyone here shares this gym.'}</p>
      </header>
      <fieldset>
        <legend>Equipment</legend>
        <button type="button" class="quiet" onClick={() => setEquipment(equipment.length === SHOWN.length ? [] : SHOWN.map((e) => e.id))}>
          {equipment.length === SHOWN.length ? 'Clear all' : 'Select all'}
        </button>
        <div class="checks">
          {SHOWN.map((e) => (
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
        {has('kettlebells') && (
          <label>Kettlebells you own, {unit}<input value={kettlebells} onInput={(e) => setKettlebells(e.currentTarget.value)} />
            <small>Add new ones here any time. Write 24kg or 53lb and it is converted.</small></label>
        )}
        {has('kettlebells') && (
          <label>Kettlebells you own two of, {unit}<input value={pairs} placeholder="Leave empty if none match" onInput={(e) => setPairs(e.currentTarget.value)} /></label>
        )}
      </fieldset>
      {message && <p class={`note ${message.bad ? 'bad' : ''}`} role="status">{message.text}</p>}
      <button class="primary" disabled={busy}>{first ? 'Save and see the plan' : 'Save gym'}</button>
    </form>
  )
}
