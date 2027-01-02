import { explainMax, maxFor, shareAt } from './maxes.ts'
import type { Exercise, Item, Max, SetLog, Settings } from './types.ts'

/** The fixed weights this exercise can use, lightest first. Null when its weight is built from plates or a stack. */
function owned(ex: Exercise, g: Settings): number[] | null {
  const list = ex.loadOn === 'dumbbell' ? g.dumbbells : ex.loadOn === 'kettlebell' ? (ex.double ? g.kettlebellPairs : g.kettlebells) : []
  return list.length ? list : null
}

/** Next weight up or down that this gym can actually load. */
export function stepWeight(w: number | null, dir: 1 | -1, ex: Exercise, g: Settings): number {
  const round = (n: number) => Math.round(n * 100) / 100
  const all = owned(ex, g)
  if (all) {
    if (w === null) return all[0]!
    return (dir > 0 ? all.find((d) => d > w) : all.findLast((d) => d < w)) ?? w
  }
  const step = ex.loadOn === 'bar' ? g.smallestPlate * 2 : g.stackStep
  if (w === null) return ex.loadOn === 'bar' ? (g.unit === 'kg' ? 20 : 45) : step
  return Math.max(0, round(w + dir * step))
}

/** Heaviest loadable weight that is not above `w`. */
export function loadableAtMost(w: number, ex: Exercise, g: Settings): number {
  const all = owned(ex, g)
  if (all) return all.findLast((d) => d <= w) ?? all[0]!
  const step = ex.loadOn === 'bar' ? g.smallestPlate * 2 : g.stackStep
  return Math.max(step, Math.round(Math.floor(w / step + 1e-9) * step * 100) / 100)
}

export interface Advice { weight: number | null; reps: number | null; why: string }

const DAY = 24 * 3600 * 1000
const LAYOFF_DAYS = 21
/** Reps allowed above the range while the next dumbbell is too far away. */
const EXTRA_REPS = 5

/** Weight for a rep and effort target, from a set's estimated one-rep max (Epley, counting reps in reserve). */
function convert(s: SetLog, item: Item): number {
  const max = s.weight! * (1 + (s.reps! + (s.rir ?? 2)) / 30)
  return max / (1 + (item.hi + (item.rir?.[1] ?? 2)) / 30)
}

/** A step is too big when it adds over 20%, unless it is only the usual 5 lb or 2.5 kg. */
const tooBig = (from: number, to: number, g: Settings) =>
  to - from > (g.unit === 'kg' ? 2.5 : 5) && to > from * 1.2

/**
 * What to lift today and why.
 * `past` holds earlier sessions of this exercise, newest first, each with its start time and sets.
 */
export function advise(
  item: Item, ex: Exercise, past: { at: number; sets: SetLog[] }[], g: Settings,
  today: { at: number; lighter: boolean; maxes?: Record<string, Max> },
): Advice {
  const last = past[0]
  const timed = ex.kind === 'carry'
  if (ex.kind !== 'load' && !timed) return { weight: null, reps: null, why: '' }
  const sets = last?.sets.filter((s) => s.weight !== null && (timed ? s.seconds : s.reps) !== null) ?? []
  const max = timed ? null : maxFor(ex.id, today.maxes)
  // A max for this very lift, entered since it was last done, replaces what the log says.
  if (max && (!last || !sets.length || (max.from === ex.id && max.entry.at > last.at))) {
    const share = shareAt(item.hi, item.rir?.[1] ?? 2)
    const bar = ex.needs.includes('barbell') ? (g.unit === 'kg' ? 20 : 45) : 0
    return { weight: Math.max(bar, loadableAtMost(max.value * share, ex, g)), reps: item.hi, why: explainMax(ex.id, max, g.unit) }
  }
  if (!last || !sets.length) {
    const reserve = item.rir ? ` with ${item.rir[1]} left in reserve` : ''
    return { weight: null, reps: null, why: `First time. Work up to a weight you could hold for ${timed ? `${item.hi} seconds` : `${item.hi} reps`}${reserve}.` }
  }
  // Whoever changed the weight partway settled on the last one.
  const weight = sets.at(-1)!.weight!
  const top = sets.filter((s) => s.weight === weight)
  const hold = (reps: number | null, why: string): Advice => ({ weight, reps, why })
  const lower = (share: number) => loadableAtMost(weight * share, ex, g)

  const days = Math.floor((today.at - last.at) / DAY)
  if (days > LAYOFF_DAYS) return { weight: lower(0.9), reps: item.lo, why: `About 10% lighter, because it has been ${days} days since you last did this.` }

  if (timed) {
    const next = stepWeight(weight, 1, ex, g)
    if (!today.lighter && top.every((s) => s.seconds! >= item.hi) && !tooBig(weight, next, g)) {
      return { weight: next, reps: null, why: 'Up one step, because you held every set for the full time.' }
    }
    return hold(null, today.lighter ? 'Same weight, because this is a lighter week.' : 'Same weight. Aim for a little longer.')
  }

  // A different rep range, from another block or day, needs a converted weight rather than a step.
  if (last.sets[0]!.item !== item.id) {
    const estimate = Math.min(...top.map((s) => convert(s, item)))
    return { weight: loadableAtMost(estimate, ex, g), reps: item.lo, why: `Estimated from ${weight} ${g.unit} × ${Math.min(...top.map((s) => s.reps!))} last time, for today's rep range.` }
  }
  if (today.lighter) return hold(item.lo, 'Same weight and fewer sets, because this is a lighter week.')

  const [hardest, easiest] = item.rir ?? [1, 3]
  const missed = (list: SetLog[]) =>
    list.some((s) => s.reps !== null && (s.reps < item.lo || (s.rir !== null && s.rir < hardest - 1)))
  if (missed(top)) {
    const before = past[1]?.sets ?? []
    if (before[0]?.item === item.id && missed(before)) {
      return { weight: lower(0.925), reps: item.lo, why: 'About 7% lighter, because the last two sessions were harder than planned.' }
    }
    return hold(item.lo, 'Same weight again, because last time was harder than planned.')
  }

  const fewest = Math.min(...top.map((s) => s.reps!))
  const reserve = Math.min(...top.map((s) => s.rir ?? hardest))
  if (fewest >= item.hi && reserve >= hardest) {
    const one = stepWeight(weight, 1, ex, g)
    if (one === weight || tooBig(weight, one, g)) {
      if (fewest < item.hi + EXTRA_REPS) return hold(fewest + 1, `Same weight and one more rep. ${one === weight ? 'You have nothing heavier' : `The next step is ${one} ${g.unit}, which is too big a jump`}.`)
      // Kettlebells come in big steps, so the next one is taken once there are reps to spare.
      if (one > weight && ex.loadOn === 'kettlebell') return { weight: one, reps: item.lo, why: 'Up to your next kettlebell, because you have added all the reps this one is good for.' }
      return hold(fewest, 'You have outgrown this weight. Slow the lowering to 3 seconds, or swap to a bar or cable.')
    }
    const easy = reserve > easiest
    const next = easy ? Math.max(one, loadableAtMost(weight * 1.05, ex, g)) : one
    return { weight: next, reps: item.lo, why: easy ? 'Up about 5%, because last time was easier than planned.' : `Up one step, because you reached ${item.hi} reps on every set.` }
  }
  return hold(Math.min(item.hi, Math.max(item.lo, fewest + 1)), `Same weight. Add reps until every set reaches ${item.hi}.`)
}
