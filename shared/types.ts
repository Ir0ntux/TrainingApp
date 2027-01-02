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
  loadOn?: 'bar' | 'dumbbell' | 'kettlebell' | 'stack' | 'other'
  /** Needs two matching kettlebells. The weight logged is for one of them. */
  double?: boolean
  perSide?: boolean
  /** Time one rep takes, when it is far from the usual 4 seconds. */
  repSeconds?: number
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
  /** Why the program includes this, in plain words. */
  why?: string
  /** Weights the person changed during a session, by set. Null where the set follows the one above. */
  weights?: (number | null)[]
}

export interface Day {
  id: string
  name: string
  type: 'Lift' | 'Condition'
  aim: string
  items: Item[]
  /** Day of the week it is planned for, 0 for Sunday. Absent when the person trains on any day. */
  weekday?: number
}

export interface Block {
  id: string
  name: string
  /** `cardio` is the week's total goal in minutes, in sessions and outside them. */
  weeks: { note: string; setChange: number; cardio?: number }[]
  days: Day[]
  /** What this block is for, in plain words. */
  aim?: string
}

export type Goal = 'health' | 'weight' | 'rotation' | 'mobility' | 'strength' | 'muscle'

/** Which lifts the program is built around. */
export type ProgramType = 'general' | 'powerlifting' | 'golf' | 'kettlebell'

/** What a day of the week is for. */
export type DayType = 'lower' | 'upper' | 'arms' | 'full' | 'kettlebell' | 'bodyweight' | 'golf' | 'cardio' | 'off'

export interface Inputs {
  /** Absent in cycles made before program types existed, which means general. */
  program?: ProgramType
  /** Seven entries, Sunday first. When present it decides the training days. */
  week?: DayType[]
  /** Most important first. */
  goals: Goal[]
  /** Training days per week, 2 to 7. */
  days: number
  /** Longest normal session. */
  minutes: number
  /** Coming back after time off. */
  returning: boolean
  /** Steady cardio exercise to use. */
  cardio?: string
  /** Weekly cardio minutes to build up to by the end of the cycle. */
  cardioGoal?: number
  /** Every training day is a lifting day. Cardio and stretching are done outside sessions. */
  liftOnly?: boolean
  /** With `liftOnly`, how many of the days are for arms, shoulders and grip. */
  armDays?: number
  /** Movement patterns to leave out. */
  avoid?: string[]
}

/** A one-rep max, or a recent hard set to work one out from. */
export interface Max {
  weight: number
  reps: number
  /** When it was entered. */
  at: number
  /** From before time off, so the first weights start lighter. */
  old?: boolean
}

/** One macro cycle. Its blocks are stored in full, so later app versions never rewrite a plan. */
export interface Cycle {
  id: string
  createdAt: number
  /** Date week 1 begins, YYYY-MM-DD. Without one, week 1 begins with the first session. */
  start?: string
  inputs: Inputs
  blocks: Block[]
  /** Changes made to a block after training in it began. */
  changes: { at: number; block: string; reason: string }[]
  /** Blocks whose end-of-block review has been answered. */
  reviewed?: string[]
  /** Sessions whose suggested volume change has been answered. */
  answered?: string[]
  /** Lifting maxes by exercise, which set the first weights. */
  maxes?: Record<string, Max>
  deleted: boolean
  updatedAt: number
}

/** The session as planned when it was started. Later edits to the program leave it alone. */
export interface Plan extends Pick<Day, 'name' | 'type' | 'items'> {
  /** Minutes the session was cut to. Absent for a full session. */
  minutes?: number
  /** Work left out to save time. Some of it may return later in the week. */
  left?: Item[]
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
  /** Null for sessions logged before plans were stored. */
  plan: Plan | null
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

export interface CheckIn {
  id: string
  /** Local calendar date, YYYY-MM-DD. */
  date: string
  weight: number | null
  waist: number | null
  /** Clubhead, bat or racket speed. */
  speed: number | null
  /** Seated toe reach. Below zero is short of the toes. */
  toes: number | null
  /** Seated trunk turn in degrees, average of both sides. */
  turn: number | null
  deleted: boolean
  updatedAt: number
}

/** Weights are stored in the chosen unit. */
export interface Settings {
  /** Always true. Older versions of the app on a phone show a setup step without it. */
  ready: boolean
  unit: 'lb' | 'kg'
  /** Lightest plate owned. Bar weights move by two of these. */
  smallestPlate: number
  /** Every dumbbell weight owned. */
  dumbbells: number[]
  /** Every kettlebell weight owned, and the ones owned as a pair. */
  kettlebells: number[]
  kettlebellPairs: number[]
  /** Smallest step on the cable and pulldown stacks. */
  stackStep: number
  /** Equipment ids this person's sessions can use. The rest of the settings are shared by everyone. */
  equipment: string[]
}

/** One person's training on a shared server. */
export interface Profile {
  id: string
  /** Empty only for data logged before profiles existed, until its owner adds a name. */
  name: string
  /** False until the person has set a password. */
  claimed: boolean
}

export interface State {
  /** True once anyone has logged in the current unit, which fixes it for everyone. */
  unitLocked: boolean
  settings: Settings
  workouts: Workout[]
  sets: SetLog[]
  cycles: Cycle[]
  checkins: CheckIn[]
}
