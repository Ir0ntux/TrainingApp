import { getExercise } from './exercises.ts'
import type { Block, Item, Max } from './types.ts'

/*
 * Turns the maxes a person enters into a max for every lift that has a sensible link to one of them.
 * The shares are typical values for trained adults. They only set a first weight: once a lift has
 * been logged, its own results decide.
 */

/** Lift to the one it is judged from, and its usual share of that lift's max. Dumbbells are per hand. */
const SHARES: Record<string, [root: string, share: number]> = {
  'front-squat': ['back-squat', 0.8], 'box-squat': ['back-squat', 0.9], 'goblet-squat': ['back-squat', 0.35],
  'step-up': ['back-squat', 0.17], 'split-squat': ['back-squat', 0.2], 'rfe-split-squat': ['back-squat', 0.18], 'reverse-lunge': ['back-squat', 0.18],
  'trap-deadlift': ['deadlift', 1], 'trap-squat': ['deadlift', 0.9], rdl: ['deadlift', 0.75], 'hip-thrust': ['deadlift', 0.9],
  'db-rdl': ['deadlift', 0.25], 'sl-rdl': ['deadlift', 0.14], 'trap-shrug': ['deadlift', 0.6], 'bb-shrug': ['deadlift', 0.6], 'db-shrug': ['deadlift', 0.22],
  'swiss-bench': ['bench', 0.95], 'close-bench': ['bench', 0.9], 'db-bench': ['bench', 0.38],
  'bb-row': ['bench', 0.8], 'db-row': ['bench', 0.36], 'chest-row': ['bench', 0.28],
  'ez-curl': ['bench', 0.35], 'reverse-curl': ['bench', 0.22], 'db-curl': ['bench', 0.15], 'hammer-curl': ['bench', 0.17],
  'kb-goblet': ['back-squat', 0.3], 'kb-front-squat': ['back-squat', 0.25], 'kb-lunge': ['back-squat', 0.17],
  'kb-deadlift': ['deadlift', 0.35], 'kb-rdl': ['deadlift', 0.14], 'kb-swing': ['deadlift', 0.2], 'kb-swing-1': ['deadlift', 0.16], 'kb-clean': ['deadlift', 0.14], 'kb-snatch': ['deadlift', 0.14],
  'kb-row': ['bench', 0.36], 'kb-floor-press': ['bench', 0.36],
  'kb-press': ['ohp', 0.36], 'kb-clean-press': ['ohp', 0.34], 'kb-clean-press-2': ['ohp', 0.32], 'kb-get-up': ['ohp', 0.3], 'kb-halo': ['ohp', 0.2], 'kb-windmill': ['ohp', 0.22],
  'log-press': ['ohp', 0.85], 'swiss-ohp': ['ohp', 0.95], 'hk-db-press': ['ohp', 0.33],
}
const rootOf = (ex: string) => SHARES[ex]?.[0] ?? ex
const shareOf = (ex: string) => SHARES[ex]?.[1] ?? 1

/** Kept back from a max set before time off. */
const OLD_SHARE = 0.85

/** One-rep max for an entry. A set of several reps is converted (Epley). */
export const oneRep = (m: Pick<Max, 'weight' | 'reps'>) => (m.reps === 1 ? m.weight : m.weight * (1 + m.reps / 30))

/** The entry a lift's weight comes from: its own, or the closest related one. */
export function maxFor(ex: string, maxes: Record<string, Max> = {}): { value: number; from: string; entry: Max } | null {
  const from = maxes[ex] ? ex : Object.keys(maxes)
    .filter((id) => rootOf(id) === rootOf(ex))
    .sort((a, b) => Math.abs(1 - shareOf(a)) - Math.abs(1 - shareOf(b)))[0]
  if (!from) return null
  const entry = maxes[from]!
  return { value: oneRep(entry) * (entry.old ? OLD_SHARE : 1) * (shareOf(ex) / shareOf(from)), from, entry }
}

/** Why a weight was chosen, in plain words. */
export function explainMax(ex: string, { from, entry }: NonNullable<ReturnType<typeof maxFor>>, unit: string): string {
  const max = `${Math.round(oneRep(entry))} ${unit}`
  const source = from === ex ? `Worked out from your max of ${max}.` : `Estimated from your ${getExercise(from).name.toLowerCase()} max of ${max}.`
  return entry.old ? `${source} Started 15% lighter, because that max is from before your time off.` : source
}

/** Share of a one-rep max that leaves `reserve` reps after `reps`. */
export const shareAt = (reps: number, reserve: number) => 1 / (1 + (reps + reserve) / 30)

const isMain = (i: Item) => !!i.rir && i.rest >= 90 && getExercise(i.ex).loadOn === 'bar'

/** Lifts worth entering a max for: the program's main lifts, then the lifts its other weights come from. */
export function liftsToEnter(blocks: Block[]): string[] {
  const items = blocks.flatMap((b) => b.days.flatMap((d) => d.items))
  return [...new Set([...items.filter(isMain).map((i) => i.ex), ...items.filter((i) => SHARES[i.ex]).map((i) => rootOf(i.ex))])]
}
