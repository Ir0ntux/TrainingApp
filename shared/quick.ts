import { getExercise } from './exercises.ts'
import { DAY_TYPES, sessionsOf } from './generate.ts'
import { QUICK } from './program.ts'
import { shorten } from './shorten.ts'
import type { DayType, Inputs, Plan, SetLog } from './types.ts'

/* A session made on the spot from a type of workout and the minutes available. */

export const QUICK_TIMES = [15, 20, 30, 45]
export type QuickType = Exclude<DayType, 'off'>
export const quickTypes = (equipment: string[]) =>
  DAY_TYPES.filter((t): t is { id: QuickType; name: string } => t.id !== 'off' && (t.id !== 'kettlebell' || equipment.includes('kettlebells')))

const STARTER: Inputs = { goals: ['health'], days: 3, minutes: 45, returning: true }

/**
 * Most types have more than one session. The one whose first lift was done longest ago is used, so
 * two quick sessions in a row differ.
 */
export function quickPlan(type: QuickType, minutes: number, inputs: Inputs | undefined, block: number, equipment: string[], sets: SetLog[]): Plan {
  const answers: Inputs = { ...STARTER, ...inputs, program: inputs?.program ?? 'general', minutes: Math.max(45, minutes), liftOnly: type !== 'cardio' }
  const options = sessionsOf(type, `${QUICK}-${block + 1}`, block, answers, equipment)
  const last = (ex: string) => Math.max(0, ...sets.filter((s) => s.ex === ex && !s.deleted).map((s) => s.updatedAt))
  const main = (d: (typeof options)[number]) => (d.items.find((i) => i.rir) ?? d.items.find((i) => getExercise(i.ex).pattern !== 'Warm-up') ?? d.items[0]!).ex
  const day = options.sort((a, b) => last(main(a)) - last(main(b)))[0]!
  const { items } = shorten(day.type, day.items, minutes)
  return { name: `Quick ${day.name[0]!.toLowerCase()}${day.name.slice(1)}`, type: day.type, items }
}
