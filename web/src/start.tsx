import { localDate, showDate } from './format.ts'
import type { Cycle, Workout } from '../../shared/types.ts'
import { isPlanned } from '../../shared/program.ts'

/** Whether the start can still be moved: no session of a later week has been logged. */
export const canMove = (cycle: Cycle, workouts: Workout[]) =>
  !workouts.some((w) => !w.deleted && isPlanned(w) && cycle.blocks.some((b, i) => b.id === w.block && (i > 0 || w.week > 1)))

/** When week 1 begins. */
export function StartDate({ start, onChange, children }: { start?: string; onChange: (date: string) => void; children?: string }) {
  const today = localDate()
  return (
    <section class="card start">
      <label>
        <b>{start && start < today ? `Started ${showDate(start)}` : start ? `Starts ${showDate(start)}` : 'Choose a start date'}</b>
        <input type="date" aria-label="Start date" value={start ?? ''} min={start && start < today ? start : today}
          onChange={(e) => { if (/^20\d\d-/.test(e.currentTarget.value)) onChange(e.currentTarget.value) }} />
      </label>
      <p>{children ?? 'Week 1 begins on this date.'}</p>
    </section>
  )
}
