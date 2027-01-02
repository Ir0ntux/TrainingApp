import { getExercise } from '../../shared/exercises.ts'
import { warmUp } from '../../shared/warmup.ts'
import type { Item } from '../../shared/types.ts'
import { useApp } from './store.ts'

/** The named drills of a warm-up. Shows nothing for any other item. */
export function WarmUp({ item, items, exerciseFor = (i) => i.ex }: { item: Item; items: Item[]; exerciseFor?: (i: Item) => string }) {
  const { settings } = useApp()
  if (getExercise(exerciseFor(item)).pattern !== 'Warm-up') return null
  return (
    <ul class="drills">
      {warmUp(item, items, settings.equipment, exerciseFor).map((d) => <li key={d.name}><span>{d.name}</span><small>{d.dose}</small></li>)}
    </ul>
  )
}
