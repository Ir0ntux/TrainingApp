import { useState } from 'preact/hooks'
import { getExercise } from '../../shared/exercises.ts'
import { liftsToEnter, oneRep } from '../../shared/maxes.ts'
import type { Block, Max } from '../../shared/types.ts'
import { Sheet } from './app.tsx'
import { useApp } from './store.ts'

type Maxes = Record<string, Max>

/** The maxes behind a program's first weights, on the program screen. */
export function MaxesCard({ blocks, maxes = {}, onSave }: { blocks: Block[]; maxes?: Maxes; onSave: (m: Maxes) => void }) {
  const { settings } = useApp()
  const [editing, setEditing] = useState(false)
  const entered = Object.entries(maxes)
  const needed = liftsToEnter(blocks)
  if (!needed.length) return null
  return (
    <section class="card maxes">
      <h2>Your lifting maxes</h2>
      {entered.length ? (
        <table>
          <tbody>
            {entered.map(([ex, m]) => (
              <tr key={ex}><th scope="row">{getExercise(ex).name}</th><td>{Math.round(oneRep(m))} {settings.unit}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p>Enter what you can lift and the app fills in a weight for your sets.</p>}
      <button class={entered.length ? '' : 'primary'} onClick={() => setEditing(true)}>{entered.length ? 'Change maxes' : 'Enter maxes'}</button>
      {editing && (
        <MaxesSheet lifts={[...new Set([...needed, ...entered.map(([ex]) => ex)])]} maxes={maxes} onClose={() => setEditing(false)}
          onSave={(m) => { setEditing(false); onSave(m) }} />
      )}
    </section>
  )
}

function MaxesSheet({ lifts, maxes, onSave, onClose }: { lifts: string[]; maxes: Maxes; onSave: (m: Maxes) => void; onClose: () => void }) {
  const { settings } = useApp()
  const [text, setText] = useState(() => Object.fromEntries(lifts.map((ex) => {
    const m = maxes[ex]
    return [ex, { weight: m ? String(m.weight) : '', reps: m ? String(m.reps) : '1' }]
  })))
  const [old, setOld] = useState(Object.values(maxes).some((m) => m.old))
  const [error, setError] = useState('')
  const set = (ex: string, change: { weight?: string; reps?: string }) => {
    setError('')
    setText({ ...text, [ex]: { ...text[ex]!, ...change } })
  }
  const save = () => {
    const next: Maxes = {}
    for (const ex of lifts) {
      const { weight: w, reps: r } = text[ex]!
      if (!w.trim()) continue
      const weight = Number(w.replace(',', '.'))
      const reps = Number(r)
      const name = getExercise(ex).name.toLowerCase()
      if (!(weight >= 1 && weight <= 2000)) return setError(`Check the weight for ${name}.`)
      if (!Number.isInteger(reps) || reps < 1 || reps > 12) return setError(`Use 1 to 12 reps for ${name}.`)
      const before = maxes[ex]
      const same = before && before.weight === weight && before.reps === reps && !!before.old === old
      next[ex] = same ? before : { weight, reps, at: Date.now(), ...(old && { old }) }
    }
    onSave(next)
  }
  return (
    <Sheet title="Your lifting maxes" onClose={onClose}>
      <p>Use a one-rep max, or a recent hard set such as 185 for 5 reps. Leave out any you don't know, and they are estimated from the others where possible.</p>
      <form onSubmit={(e) => { e.preventDefault(); save() }}>
        <table class="sheetlike">
          <thead><tr><th scope="col">Lift</th><th scope="col">Weight ({settings.unit})</th><th scope="col">Reps</th></tr></thead>
          <tbody>
            {lifts.map((ex) => {
              const { name } = getExercise(ex)
              return (
                <tr key={ex}>
                  <th scope="row">{name}</th>
                  <td><input aria-label={`${name}, weight`} inputMode="decimal" value={text[ex]!.weight} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set(ex, { weight: e.currentTarget.value })} /></td>
                  <td><input aria-label={`${name}, reps`} inputMode="numeric" value={text[ex]!.reps} onFocus={(e) => e.currentTarget.select()} onInput={(e) => set(ex, { reps: e.currentTarget.value })} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <label class="check"><input type="checkbox" checked={old} onChange={(e) => setOld(e.currentTarget.checked)} />These are from before time off. Start 15% lighter.</label>
        {error && <p class="note bad" role="alert">{error}</p>}
        <button class="primary">Save maxes</button>
      </form>
    </Sheet>
  )
}
