import type { Item, SetLog } from './types.ts'

/** One line of the workout sheet. */
export interface Row { n: number; weight: number | null; log?: SetLog }

/**
 * The set rows of an exercise. A row takes the weight of the row above it, so a change on one set,
 * before or after logging it, carries down to every set that is still to come.
 */
export function setRows(item: Item, prescribed: number | null, logs: SetLog[]): Row[] {
  const first = new Map<number, SetLog>()
  // Two phones can both log set 1. Keep both in view.
  const again = logs.filter((s) => first.has(s.n) || !first.set(s.n, s))
  const count = Math.max(item.sets, ...first.keys())
  let weight = prescribed
  const rows = Array.from({ length: count }, (_, i): Row => {
    const n = i + 1
    const log = first.get(n)
    weight = (log ? log.weight : item.weights?.[i]) ?? weight
    return { n, weight: log ? log.weight : weight, ...(log && { log }) }
  })
  return [...rows, ...again.map((log) => ({ n: log.n, weight: log.weight, log }))]
}

/** Change the weight from set `n` on. Null goes back to what the sets above say. */
export function changeWeight(item: Item, n: number, weight: number | null): Item {
  const { weights = [], ...rest } = item
  const before = Array.from({ length: n - 1 }, (_, i) => weights[i] ?? null)
  const next = weight === null ? before : [...before, weight]
  return next.some((w) => w !== null) ? { ...rest, weights: next } : rest
}
