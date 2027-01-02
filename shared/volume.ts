import { getExercise } from './exercises.ts'
import { isPlanned, itemMinutes, planOf } from './program.ts'
import type { Block, Cycle, Day, Item, SetLog, Workout } from './types.ts'

/*
 * Adjusts volume from how hard each session felt (RPE, 1 to 10). A session well above its planned
 * range offers less work on that day, one well below offers more. Nothing changes until the person agrees.
 */

const isMain = (i: Item) => !!i.rir && i.rest >= 90

/** Session RPE the plan aims for, from the reps left in reserve on its main lift. */
export function plannedEffort(items: Item[]): [number, number] | null {
  const rir = (items.find(isMain) ?? items.find((i) => i.rir))?.rir
  return rir ? [10 - rir[1], Math.min(8, 10 - rir[0])] : null
}

interface Step { items: Item[]; text: string }

const names = (items: Item[]) => items.map((i) => getExercise(i.ex).name).join(' and ')
/** An item with its partner, so a pair always keeps the same number of sets. */
const group = (items: Item[], i: Item) => items.filter((x) => x === i || (i.pair && x.pair === i.pair))
const addSets = (items: Item[], chosen: Item[], n: number) => items.map((i) => (chosen.includes(i) ? { ...i, sets: i.sets + n } : i))

/** Least important work goes first. Main lifts give up a set only when nothing else is left. */
function less(items: Item[]): Step | null {
  const small = items.filter((i) => i.rir && !isMain(i)).reverse()
  const long = small.find((i) => i.sets > 2)
  if (long) {
    const chosen = group(items, long)
    return { items: addSets(items, chosen, -1), text: `One set fewer on ${names(chosen)}.` }
  }
  const spare = small.find((i) => i.optional)
  if (spare) {
    const chosen = group(items, spare)
    return { items: items.filter((i) => !chosen.includes(i)), text: `Leave out ${names(chosen)}.` }
  }
  const main = items.filter(isMain).reverse().find((i) => i.sets > 2)
  return main ? { items: addSets(items, [main], -1), text: `One set fewer on ${names([main])}.` } : null
}

/** The first lift or pair that can take another set inside the session length. */
function more(items: Item[], minutes: number): Step | null {
  const small = items.filter((i) => i.rir && !isMain(i) && i.sets < 4).sort((a, b) => a.sets - b.sets)
  for (const i of [...small, ...items.filter((x) => isMain(x) && x.sets < 5)]) {
    const chosen = group(items, i)
    const next = addSets(items, chosen, 1)
    if (itemMinutes(next) <= minutes) return { items: next, text: `One more set on ${names(chosen)}.` }
  }
  return null
}

export interface VolumeChange { workout: Workout; day: string; why: string; change: string; cycle: Cycle }

/** Where the next full week of this day is: later in this block, or in the next one. */
function nextFull(cycle: Cycle, block: Block, day: Day, week: number): { block: Block; day: Day } | null {
  if (block.weeks.slice(week).some((w) => w.setChange >= 0)) return { block, day }
  const next = cycle.blocks[cycle.blocks.indexOf(block) + 1]
  const same = next?.days.find((d) => d.name === day.name)
  return next && same ? { block: next, day: same } : null
}

/** Changes offered for the latest session of each day, newest first. `cycle` in each is the result of accepting it. */
export function volumeChanges(cycle: Cycle, workouts: Workout[], sets: SetLog[]): VolumeChange[] {
  const answered = new Set(cycle.answered)
  const seen = new Set<string>()
  const out: VolumeChange[] = []
  for (const w of workouts.filter((x) => !x.deleted && x.finishedAt && isPlanned(x)).sort((a, b) => b.startedAt - a.startedAt)) {
    const block = cycle.blocks.find((b) => b.id === w.block)
    const day = block?.days.find((d) => d.id === w.day)
    if (!block || !day || seen.has(day.name)) continue
    seen.add(day.name)
    const plan = planOf(w, [cycle])
    const aim = plan && plannedEffort(plan.items)
    const to = nextFull(cycle, block, day, w.week)
    if (w.effort === null || !aim || !to || answered.has(w.id)) continue

    const done = sets.filter((s) => s.workout === w.id && !s.deleted).length
    const whole = !plan.minutes && done >= 0.9 * plan.items.reduce((n, i) => n + i.sets, 0)
    const reduced = (block.weeks[w.week - 1]?.setChange ?? 0) < 0
    const range = aim[0] === aim[1] ? `${aim[0]}` : `${aim[0]} to ${aim[1]}`
    let step: Step | null = null
    if (w.effort > aim[1]) {
      step = less(to.day.items)
      // An all-out session calls for a bigger cut.
      const second = w.effort === 10 && step ? less(step.items) : null
      if (second) step = { items: second.items, text: `${step!.text} ${second.text}` }
    } else if (w.effort < aim[0] && whole && !reduced) {
      // Easy weeks and cut sessions are meant to feel easy, so they never add work.
      step = more(to.day.items, cycle.inputs.minutes)
    }
    if (!step) continue
    const why = `${day.name} was ${w.effort} out of 10. The plan aimed for ${range}.`
    const { items, text } = step
    out.push({
      workout: w, day: day.name, why, change: to.block === block ? text : `In ${to.block.name}: ${text}`,
      cycle: {
        ...answerVolume(cycle, w.id),
        blocks: cycle.blocks.map((b) => (b !== to.block ? b : { ...b, days: b.days.map((d) => (d !== to.day ? d : { ...d, items })) })),
        changes: [...cycle.changes, { at: Date.now(), block: to.block.id, reason: `${why} ${text}` }],
      },
    })
  }
  return out
}

/** Marks a session's suggestion as answered without changing the plan. */
export const answerVolume = (cycle: Cycle, workout: string): Cycle => ({ ...cycle, answered: [...(cycle.answered ?? []), workout] })
