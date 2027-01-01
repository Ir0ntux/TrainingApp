/** How a set of an exercise is recorded. */
export type Kind = 'load' | 'reps' | 'time' | 'carry'

export interface Exercise {
  id: string
  name: string
  pattern: string
  kind: Kind
  /** Every listed piece of equipment must be available. */
  needs: string[]
  /** What the weight is loaded on, which decides the weight steps. */
  loadOn?: 'bar' | 'dumbbell' | 'stack' | 'other'
  perSide?: boolean
  cue?: string
}

/** One line of a planned session. */
export interface Item {
  id: string
  ex: string
  sets: number
  /** Rep range, or seconds for timed work and carries. */
  lo: number
  hi: number
  /** Reps in reserve. */
  rir?: [number, number]
  rest: number
  /** Items that share a letter are done as a pair. */
  pair?: string
  /** First thing to skip when the session has to be nearer 45 minutes. */
  optional?: boolean
  /** Sets stay the same in every week of the block. */
  fixed?: boolean
  note?: string
}

export interface Day {
  id: string
  name: string
  type: 'Lift' | 'Condition'
  aim: string
  items: Item[]
}

export interface Block {
  id: string
  name: string
  weeks: { note: string; setChange: number }[]
  days: Day[]
}

/** Synced records carry the time of their last edit. The newest edit wins. */
export interface Workout {
  id: string
  block: string
  week: number
  day: string
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  startedAt: number
  finishedAt: number | null
  /** Whole-session effort, 1 to 10. */
  effort: number | null
  notes: string
  /** Item id to replacement exercise. `keep` carries it to later weeks. */
  swaps: Record<string, { ex: string; keep: boolean }>
  deleted: boolean
  updatedAt: number
}

export interface SetLog {
  id: string
  workout: string
  item: string
  ex: string
  n: number
  weight: number | null
  reps: number | null
  seconds: number | null
  rir: number | null
  deleted: boolean
  updatedAt: number
}

/** Weights are stored in the chosen unit. */
export interface Settings {
  /** False until the first-run equipment step is saved. */
  ready: boolean
  unit: 'lb' | 'kg'
  /** Lightest plate owned. Bar weights move by two of these. */
  smallestPlate: number
  /** Every dumbbell weight owned. */
  dumbbells: number[]
  /** Smallest step on the cable and pulldown stacks. */
  stackStep: number
  /** Equipment ids currently in the gym. */
  equipment: string[]
}

export interface State {
  settings: Settings
  workouts: Workout[]
  sets: SetLog[]
}
