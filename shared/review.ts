import { getExercise, swapOptions } from './exercises.ts'
import { isPlanned, isScheduled, itemMinutes, nextSession, planOf } from './program.ts'
import { dayNumber, liftTrend, measured, sevenDay, weekOf } from './stats.ts'
import type { Block, CheckIn, Cycle, Item, SetLog, Workout } from './types.ts'

/*
 * End-of-block review. Each rule looks at what was logged and, when it applies, offers one
 * change to the next block. Nothing changes until the person accepts it.
 */

export interface Suggestion { id: string; why: string; change: string; apply: (b: Block) => Block }
export interface Review { facts: string[]; suggestions: Suggestion[] }

interface Data { workouts: Workout[]; sets: SetLog[]; checkins: CheckIn[]; equipment: string[] }

/**
 * The latest block that is over, has one after it, and has not been reviewed. A block is over when
 * all its sessions are logged, or when the calendar week of its last program week has passed.
 */
export function blockToReview(cycle: Cycle, workouts: Workout[], today: string): { block: Block; next: Block } | null {
  const ahead = nextSession(cycle.blocks, workouts, today, cycle.start)
  let at = ahead ? cycle.blocks.findIndex((b) => b.id === ahead.block) : cycle.blocks.length
  const last = workouts.filter((w) => !w.deleted && isPlanned(w) && w.block === ahead?.block).sort((a, b) => b.startedAt - a.startedAt)[0]
  // With fixed training days, the next session already takes the calendar into account.
  if (last && !isScheduled(cycle.blocks) && last.week === cycle.blocks[at]!.weeks.length && weekOf(last.date) < weekOf(today)) at++
  const block = cycle.blocks[at - 1]
  const next = cycle.blocks[at]
  if (!block || !next || cycle.reviewed?.includes(block.id)) return null
  // Once the next block is under way it is too late for a review to shape it.
  const begun = workouts.some((w) => !w.deleted && isPlanned(w) && w.block === next.id)
  return !begun && workouts.some((w) => !w.deleted && isPlanned(w) && w.block === block.id) ? { block, next } : null
}

const isMain = (i: Item) => !!i.rir && i.rest >= 90
const isMobility = (i: Item) => getExercise(i.ex).pattern === 'Mobility'

/** Change matching items, skipping any day that would run past the session length. */
const change = (limit: number, test: (i: Item) => boolean, edit: (i: Item) => Item) => (b: Block): Block => ({
  ...b,
  days: b.days.map((d) => {
    const items = d.items.map((i) => (test(i) ? edit(i) : i))
    return itemMinutes(items) > Math.max(limit, itemMinutes(d.items)) ? d : { ...d, items }
  }),
})

export function reviewBlock(cycle: Cycle, block: Block, data: Data): Review {
  const { goals, minutes } = cycle.inputs
  const workouts = data.workouts.filter((w) => !w.deleted && w.block === block.id && isPlanned(w)).sort((a, b) => a.startedAt - b.startedAt)
  const ids = new Set(workouts.map((w) => w.id))
  const sets = data.sets.filter((s) => !s.deleted && ids.has(s.workout))
  const done = new Set(sets.map((s) => s.workout)).size
  const planned = block.days.length * block.weeks.length
  const share = done / planned

  const plan = new Map(workouts.flatMap((w) => planOf(w, [cycle])?.items.map((i) => [`${w.id}:${i.id}`, i] as const) ?? []))
  let judged = 0
  let hard = 0
  for (const s of sets) {
    const item = plan.get(`${s.workout}:${s.item}`)
    if (!item?.rir || s.reps === null) continue
    judged++
    if (s.reps < item.lo || (s.rir !== null && s.rir < item.rir[0])) hard++
  }
  const hardShare = judged ? hard / judged : 0
  const efforts = workouts.flatMap((w) => w.effort ?? [])
  const effort = efforts.length ? efforts.reduce((a, b) => a + b, 0) / efforts.length : null

  const facts = [`You trained ${done} of ${planned} planned sessions.`]
  if (judged) facts.push(`${Math.round(hardShare * 100)}% of lifting sets were harder than planned.`)
  if (effort !== null) facts.push(`Sessions averaged ${effort.toFixed(1)} out of 10 for effort.`)
  const suggestions: Suggestion[] = []

  const accessory = (i: Item) => !!i.rir && !isMain(i) && i.sets > 2
  const fewer = change(minutes, accessory, (i) => ({ ...i, sets: i.sets - 1 }))
  if (share < 0.7) {
    suggestions.push({ id: 'attendance', why: `You made ${Math.round(share * 100)}% of sessions, so the plan is bigger than your weeks allow.`, change: 'One set fewer on accessory lifts, which makes sessions shorter.', apply: fewer })
  } else if (hardShare > 0.25 || (effort ?? 0) >= 8.5) {
    suggestions.push({ id: 'fatigue', why: 'Too much of this block was harder than planned.', change: 'One set fewer on accessory lifts, so you recover between sessions.', apply: fewer })
  } else if (share >= 0.85 && hardShare < 0.1 && effort !== null && effort <= 6) {
    suggestions.push({ id: 'room', why: 'You trained consistently and it stayed comfortable.', change: 'One more set on each main lift, where the session has time.', apply: change(minutes, (i) => isMain(i) && i.sets < 5, (i) => ({ ...i, sets: i.sets + 1 })) })
  }

  for (const ex of new Set(block.days.flatMap((d) => d.items.filter(isMain).map((i) => i.ex)))) {
    const trend = liftTrend(ex, workouts, sets)
    if (trend.length < 3) continue
    const [first, last] = [trend[0]!.value, trend.at(-1)!.value]
    const gain = (last - first) / first
    facts.push(`${getExercise(ex).name}: estimated max ${first === last ? `stayed at ${last}` : `went from ${first} to ${last}`}.`)
    const other = swapOptions(ex, data.equipment).find((e) => e.kind === 'load' && e.loadOn === 'bar')
    if (gain < 0.01 && share >= 0.7 && other) {
      suggestions.push({
        id: `stall-${ex}`, why: `${getExercise(ex).name} has not moved in ${trend.length} sessions.`, change: `Use ${other.name.toLowerCase()} in the next block for a fresh stimulus.`,
        apply: (b) => ({ ...b, days: b.days.map((d) => (d.items.some((i) => i.ex === other.id) ? d : { ...d, items: d.items.map((i) => (i.ex === ex ? { ...i, ex: other.id } : i)) })) }),
      })
    }
  }

  // Body measures are judged over the dates this block was trained.
  const from = workouts[0]?.date ?? ''
  const to = workouts.at(-1)?.date ?? ''
  const during = (key: 'weight' | 'toes' | 'turn') => measured(key, data.checkins).filter((p) => p.date >= from && dayNumber(p.date) <= dayNumber(to) + 7)
  const weight = sevenDay(during('weight'))
  const days = weight.length ? dayNumber(weight.at(-1)!.date) - dayNumber(weight[0]!.date) : 0
  if (weight.length >= 4 && days >= 14) {
    const [first, last] = [weight[0]!.value, weight.at(-1)!.value]
    facts.push(`Average body weight went from ${first} to ${last}.`)
    const perWeek = ((last - first) / first / days) * 7
    if (goals.includes('weight') && perWeek > -0.0025) {
      suggestions.push({ id: 'weight', why: 'Body weight has not come down in this block.', change: '20 more minutes in the weekly cardio goal. Food intake will matter more than this.', apply: (b) => ({ ...b, weeks: b.weeks.map((w) => (w.cardio === undefined ? w : { ...w, cardio: w.cardio + 20 })) }) })
    }
  }
  const reach = (['toes', 'turn'] as const).map(during).filter((p) => p.length >= 2)
  if (goals.includes('mobility') && !cycle.inputs.liftOnly && reach.length && reach.every((p) => p.at(-1)!.value <= p[0]!.value)) {
    suggestions.push({ id: 'mobility', why: 'Your flexibility checks have not improved.', change: '30 more seconds on each mobility drill where there is time.', apply: change(minutes, isMobility, (i) => ({ ...i, lo: i.lo + 30, hi: i.hi + 30 })) })
  }
  return { facts, suggestions }
}

/** Store the answer: accepted changes go into the next block with their reasons. */
export function answerReview(cycle: Cycle, block: Block, next: Block, accepted: Suggestion[], at: number): Cycle {
  const edited = accepted.reduce((b, s) => s.apply(b), next)
  return {
    ...cycle,
    blocks: cycle.blocks.map((b) => (b.id === next.id ? edited : b)),
    changes: [...cycle.changes, ...accepted.map((s, n) => ({ at: at + n, block: next.id, reason: `${s.why} ${s.change}` }))],
    reviewed: [...(cycle.reviewed ?? []), block.id],
  }
}
