import type { Exercise, Item, Settings, Workout } from './types.ts'

export const EQUIPMENT: { id: string; name: string }[] = [
  { id: 'rack', name: 'Squat rack' },
  { id: 'cable', name: 'Adjustable cable' },
  { id: 'pulldown', name: 'Lat pulldown' },
  { id: 'pullup', name: 'Pull-up bar' },
  { id: 'bench', name: 'Bench' },
  { id: 'barbell', name: 'Olympic bar' },
  { id: 'trapbar', name: 'Trap bar' },
  { id: 'swissbar', name: 'Swiss bar' },
  { id: 'thickbar', name: 'Thick bar' },
  { id: 'log', name: 'Strongman log' },
  { id: 'ezbar', name: 'EZ curl bar' },
  { id: 'dumbbells', name: 'Dumbbells' },
  { id: 'kettlebells', name: 'Kettlebells' },
  // Follows from the weights owned two of, so My gym does not ask for it separately.
  { id: 'kbpair', name: 'Two kettlebells of the same weight' },
  { id: 'nordic', name: 'Nordic hamstring trainer' },
  { id: 'bands', name: 'Bands' },
  { id: 'plyobox', name: 'Plyo boxes' },
  { id: 'medball', name: 'Medicine balls' },
  { id: 'bike', name: 'Air bike' },
  { id: 'treadmill', name: 'Treadmill' },
  { id: 'heavybag', name: 'Heavy bag' },
  { id: 'gripper', name: 'Grippers and grip tools' },
  // Space counts as equipment, so anything that needs it is replaced like a missing machine.
  { id: 'throwing', name: 'Room to throw a ball at a wall or overhead' },
]

/** Typical home gym weights, used until someone enters their own. */
export const USUAL: Record<Settings['unit'], Pick<Settings, 'smallestPlate' | 'stackStep' | 'dumbbells' | 'kettlebells' | 'kettlebellPairs'>> = {
  lb: { smallestPlate: 2.5, stackStep: 5, dumbbells: [5, 10, 15, 20, 25, 30, 35, 40, 45, 50], kettlebells: [18, 26, 35, 44, 53], kettlebellPairs: [] },
  kg: { smallestPlate: 1.25, stackStep: 2.5, dumbbells: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24], kettlebells: [8, 12, 16, 20, 24], kettlebellPairs: [] },
}

/** Left out for everyone until they say otherwise. Few homes have room to throw a ball. */
export const LEFT_OUT = ['throwing']

/** What one person's sessions can use: all the equipment, apart from what they leave out. */
export const equipmentFor = (leftOut: string[], kettlebellPairs: number[]) =>
  EQUIPMENT.map((e) => e.id).filter((e) => (e === 'kbpair' ? kettlebellPairs.length > 0 && !leftOut.includes('kettlebells') : !leftOut.includes(e)))

export const DEFAULT_SETTINGS: Settings = { ready: true, unit: 'lb', ...USUAL.lb, equipment: equipmentFor(LEFT_OUT, []) }

type Extra = Partial<Omit<Exercise, 'id' | 'name' | 'pattern' | 'kind' | 'needs'>>
const ex = (
  id: string, name: string, pattern: string, kind: Exercise['kind'], needs: string[], extra: Extra = {},
): Exercise => ({ id, name, pattern, kind, needs, ...extra })

const bar: Extra = { loadOn: 'bar' }
const db: Extra = { loadOn: 'dumbbell' }
const kb: Extra = { loadOn: 'kettlebell' }
/** Two matching bells, one in each hand. */
const kb2: Extra = { loadOn: 'kettlebell', double: true }
const stack: Extra = { loadOn: 'stack' }
const side: Extra = { perSide: true }

export const EXERCISES: Exercise[] = [
  // Hinge
  ex('trap-deadlift', 'Trap bar deadlift', 'Hinge', 'load', ['trapbar'], { ...bar, cue: 'Push the floor away and finish tall.' }),
  ex('deadlift', 'Deadlift', 'Hinge', 'load', ['barbell'], bar),
  ex('rdl', 'Romanian deadlift', 'Hinge', 'load', ['barbell'], bar),
  ex('db-rdl', 'Dumbbell Romanian deadlift', 'Hinge', 'load', ['dumbbells'], db),
  ex('hip-thrust', 'Barbell hip thrust', 'Hinge', 'load', ['barbell', 'bench'], bar),
  ex('pull-through', 'Cable pull-through', 'Hinge', 'load', ['cable'], stack),
  ex('kb-deadlift', 'Kettlebell deadlift', 'Hinge', 'load', ['kettlebells'], kb),
  ex('kb-rdl', 'Single-leg kettlebell deadlift', 'Hinge', 'load', ['kettlebells'], { ...kb, ...side }),
  ex('hip-bridge', 'Single-leg hip bridge', 'Hinge', 'reps', [], side),
  // Hamstrings
  ex('nordic-curl', 'Nordic hamstring curl', 'Hamstrings', 'reps', ['nordic'], { repSeconds: 6, cue: 'Lower for 3 to 5 seconds. Push off the floor to come back up.' }),
  ex('ham-walkout', 'Hamstring bridge walkout', 'Hamstrings', 'reps', [], { cue: 'Hips stay high while the feet walk out and back.' }),
  // Squat
  ex('back-squat', 'Back squat', 'Squat', 'load', ['barbell', 'rack'], { ...bar, cue: 'Own the bottom position before adding weight.' }),
  ex('front-squat', 'Front squat', 'Squat', 'load', ['barbell', 'rack'], bar),
  ex('box-squat', 'Box squat', 'Squat', 'load', ['barbell', 'rack', 'plyobox'], bar),
  ex('goblet-squat', 'Goblet squat', 'Squat', 'load', ['dumbbells'], db),
  ex('trap-squat', 'Trap bar squat, high handles', 'Squat', 'load', ['trapbar'], bar),
  ex('kb-front-squat', 'Double kettlebell front squat', 'Squat', 'load', ['kettlebells', 'kbpair'], { ...kb2, cue: 'Elbows down, bells resting on the forearms.' }),
  ex('kb-goblet', 'Kettlebell goblet squat', 'Squat', 'load', ['kettlebells'], { ...kb, cue: 'Elbows inside the knees at the bottom.' }),
  ex('bw-squat', 'Slow bodyweight squat', 'Squat', 'reps', []),
  // Single leg
  ex('step-up', 'Dumbbell step-up', 'Single leg', 'load', ['dumbbells', 'plyobox'], { ...db, ...side, cue: 'Drive through the top foot, no push from the floor.' }),
  ex('split-squat', 'Dumbbell split squat', 'Single leg', 'load', ['dumbbells'], { ...db, ...side }),
  ex('rfe-split-squat', 'Rear-foot-elevated split squat', 'Single leg', 'load', ['dumbbells', 'bench'], { ...db, ...side }),
  ex('reverse-lunge', 'Dumbbell reverse lunge', 'Single leg', 'load', ['dumbbells'], { ...db, ...side }),
  ex('sl-rdl', 'Single-leg dumbbell deadlift', 'Single leg', 'load', ['dumbbells'], { ...db, ...side }),
  ex('kb-lunge', 'Kettlebell reverse lunge, racked', 'Single leg', 'load', ['kettlebells'], { ...kb, ...side }),
  ex('bw-split-squat', 'Bodyweight split squat', 'Single leg', 'reps', [], side),
  // Horizontal push
  ex('swiss-bench', 'Swiss bar bench press', 'Push', 'load', ['swissbar', 'rack', 'bench'], { ...bar, cue: 'Shoulder blades pinned, neutral grip.' }),
  ex('bench', 'Bench press', 'Push', 'load', ['barbell', 'rack', 'bench'], bar),
  ex('db-bench', 'Dumbbell bench press', 'Push', 'load', ['dumbbells', 'bench'], db),
  ex('cable-press', 'One-arm cable press', 'Push', 'load', ['cable'], { ...stack, ...side }),
  ex('kb-floor-press', 'Kettlebell floor press', 'Push', 'load', ['kettlebells'], { ...kb, ...side }),
  ex('push-up', 'Push-up', 'Push', 'reps', []),
  // Overhead
  ex('log-press', 'Log press', 'Overhead press', 'load', ['log', 'rack'], { loadOn: 'bar', cue: 'Light. Press from the rack, ribs down.' }),
  ex('hk-db-press', 'Half-kneeling dumbbell press', 'Overhead press', 'load', ['dumbbells'], { ...db, ...side, cue: 'Squeeze the glute of the down knee.' }),
  ex('swiss-ohp', 'Swiss bar overhead press', 'Overhead press', 'load', ['swissbar', 'rack'], bar),
  ex('ohp', 'Overhead press', 'Overhead press', 'load', ['barbell', 'rack'], bar),
  ex('kb-press', 'Kettlebell press', 'Overhead press', 'load', ['kettlebells'], { ...kb, ...side, cue: 'Squeeze the glutes, ribs down.' }),
  ex('pike-push-up', 'Pike push-up', 'Overhead press', 'reps', []),
  // Vertical pull
  ex('pulldown', 'Lat pulldown', 'Vertical pull', 'load', ['pulldown'], stack),
  ex('pull-up', 'Pull-up', 'Vertical pull', 'reps', ['pullup']),
  ex('band-pull-up', 'Band-assisted pull-up', 'Vertical pull', 'reps', ['pullup', 'bands'], { cue: 'Pick a band that leaves 3 good reps.' }),
  ex('chin-up', 'Chin-up', 'Vertical pull', 'reps', ['pullup']),
  ex('band-pulldown', 'Band pulldown', 'Vertical pull', 'reps', ['bands']),
  ex('lat-slide', 'Floor lat slide', 'Vertical pull', 'reps', []),
  // Row
  ex('cable-row', 'One-arm cable row', 'Row', 'load', ['cable'], { ...stack, ...side, cue: 'Let the trunk turn with the reach, then pull it back.' }),
  ex('db-row', 'One-arm dumbbell row', 'Row', 'load', ['dumbbells', 'bench'], { ...db, ...side }),
  ex('bb-row', 'Barbell row', 'Row', 'load', ['barbell'], bar),
  ex('chest-row', 'Chest-supported dumbbell row', 'Row', 'load', ['dumbbells', 'bench'], db),
  ex('kb-row', 'One-arm kettlebell row', 'Row', 'load', ['kettlebells'], { ...kb, ...side }),
  ex('band-row', 'Band row', 'Row', 'reps', ['bands']),
  ex('prone-row', 'Face-down floor row', 'Row', 'reps', []),
  // Trunk
  ex('pallof', 'Half-kneeling Pallof press', 'Trunk', 'load', ['cable'], { ...stack, ...side, cue: 'Hold 2 seconds with arms long.' }),
  ex('band-pallof', 'Band Pallof press', 'Trunk', 'reps', ['bands'], side),
  ex('cable-lift', 'Half-kneeling cable lift', 'Trunk', 'load', ['cable'], { ...stack, ...side }),
  ex('cable-chop', 'Half-kneeling cable chop', 'Trunk', 'load', ['cable'], { ...stack, ...side }),
  ex('kb-windmill', 'Kettlebell windmill', 'Trunk', 'load', ['kettlebells'], { ...kb, ...side, cue: 'Light bell. Eyes on it the whole way.' }),
  ex('dead-bug', 'Dead bug', 'Trunk', 'reps', [], side),
  ex('side-plank', 'Side plank', 'Trunk', 'time', [], side),
  // Arms and grip
  ex('ez-curl', 'EZ bar curl', 'Biceps', 'load', ['ezbar'], bar),
  ex('db-curl', 'Dumbbell curl', 'Biceps', 'load', ['dumbbells'], db),
  ex('hammer-curl', 'Hammer curl', 'Biceps', 'load', ['dumbbells'], db),
  ex('cable-curl', 'Cable curl', 'Biceps', 'load', ['cable'], stack),
  ex('band-curl', 'Band curl', 'Biceps', 'reps', ['bands']),
  ex('towel-curl', 'Towel curl against your own leg', 'Biceps', 'reps', [], side),
  ex('close-bench', 'Close-grip bench press', 'Triceps', 'load', ['barbell', 'rack', 'bench'], { ...bar, cue: 'Hands at shoulder width, elbows close.' }),
  ex('triceps', 'Cable triceps pressdown', 'Triceps', 'load', ['cable'], stack),
  ex('cable-extension', 'Overhead cable triceps extension', 'Triceps', 'load', ['cable'], stack),
  ex('db-extension', 'Overhead dumbbell triceps extension', 'Triceps', 'load', ['dumbbells'], db),
  ex('band-pressdown', 'Band triceps pressdown', 'Triceps', 'reps', ['bands']),
  ex('close-push-up', 'Close-grip push-up', 'Triceps', 'reps', []),
  ex('lateral-raise', 'Dumbbell lateral raise', 'Shoulders', 'load', ['dumbbells'], { ...db, cue: 'Light and strict. Lead with the elbows.' }),
  ex('face-pull', 'Cable face pull', 'Shoulders', 'load', ['cable'], stack),
  ex('rear-raise', 'Bent-over rear raise', 'Shoulders', 'load', ['dumbbells'], db),
  ex('band-apart', 'Band pull-apart', 'Shoulders', 'reps', ['bands']),
  ex('kb-halo', 'Kettlebell halo', 'Shoulders', 'load', ['kettlebells'], { ...kb, cue: 'Slow circles around the head, switching direction each rep.' }),
  ex('floor-y', 'Face-down Y raise', 'Shoulders', 'reps', []),
  ex('trap-shrug', 'Trap bar shrug', 'Traps', 'load', ['trapbar'], { ...bar, cue: 'Pause one second at the top.' }),
  ex('bb-shrug', 'Barbell shrug', 'Traps', 'load', ['barbell'], bar),
  ex('db-shrug', 'Dumbbell shrug', 'Traps', 'load', ['dumbbells'], db),
  ex('bag-shrug', 'Loaded backpack shrug', 'Traps', 'reps', []),
  ex('reverse-curl', 'EZ bar reverse curl', 'Forearms', 'load', ['ezbar'], bar),
  ex('wrist-curl', 'Dumbbell wrist curl', 'Forearms', 'load', ['dumbbells', 'bench'], db),
  ex('bb-wrist-curl', 'Barbell wrist curl', 'Forearms', 'load', ['barbell', 'bench'], bar),
  ex('bag-wrist-curl', 'Loaded backpack wrist curl', 'Forearms', 'reps', []),
  ex('gripper', 'Gripper close', 'Grip', 'reps', ['gripper'], side),
  ex('thick-hold', 'Thick bar hold', 'Grip', 'carry', ['thickbar', 'rack'], { loadOn: 'bar' }),
  ex('dead-hang', 'Dead hang', 'Grip', 'time', ['pullup']),
  ex('towel-squeeze', 'Rolled towel squeeze', 'Grip', 'reps', [], side),
  // Carry
  ex('trap-carry', 'Trap bar carry', 'Carry', 'carry', ['trapbar'], { loadOn: 'bar', cue: 'Tall posture, quick short steps.' }),
  ex('db-carry', 'Dumbbell carry', 'Carry', 'carry', ['dumbbells'], db),
  ex('suitcase-carry', 'One-arm dumbbell carry', 'Carry', 'carry', ['dumbbells'], { ...db, ...side }),
  ex('bag-carry', 'Loaded backpack carry', 'Carry', 'carry', [], { loadOn: 'other' }),
  // Kettlebell. Anything here can stand in for anything else here.
  ex('kb-swing', 'Kettlebell swing', 'Kettlebell', 'load', ['kettlebells'], { ...kb, cue: 'Hinge, do not squat. Snap the hips and let the bell float.' }),
  ex('kb-swing-1', 'One-arm kettlebell swing', 'Kettlebell', 'load', ['kettlebells'], { ...kb, ...side, cue: 'Keep the shoulders square.' }),
  ex('kb-clean', 'Kettlebell clean', 'Kettlebell', 'load', ['kettlebells'], { ...kb, ...side, cue: 'Keep it close. It lands softly on the forearm.' }),
  ex('kb-snatch', 'Kettlebell snatch', 'Kettlebell', 'load', ['kettlebells'], { ...kb, ...side, cue: 'Punch through at the top so the bell does not slap the wrist.' }),
  ex('kb-clean-press', 'Kettlebell clean and press', 'Kettlebell', 'load', ['kettlebells'], { ...kb, ...side, cue: 'One clean for each press.' }),
  ex('kb-clean-press-2', 'Double kettlebell clean and press', 'Kettlebell', 'load', ['kettlebells', 'kbpair'], { ...kb2, cue: 'One clean for each press.' }),
  ex('kb-get-up', 'Turkish get-up', 'Kettlebell', 'load', ['kettlebells'], { ...kb, ...side, repSeconds: 25, cue: 'Slow. Pause at every position with the arm straight.' }),
  ex('burpee', 'Burpee', 'Kettlebell', 'reps', []),
  // Power
  ex('box-jump', 'Box jump, step down', 'Power', 'reps', ['plyobox'], { cue: 'Low box. Land softly and step down.' }),
  ex('squat-jump', 'Squat jump', 'Power', 'reps', []),
  ex('cable-turn', 'Fast cable rotation', 'Throw', 'reps', ['cable'], { ...side, cue: 'Light stack. Turn fast from the hips, return slowly.' }),
  ex('band-turn', 'Fast band rotation', 'Throw', 'reps', ['bands'], { ...side, cue: 'Light band. Turn fast from the hips, return slowly.' }),
  ex('chest-throw', 'Medicine ball chest throw', 'Throw', 'reps', ['medball', 'throwing']),
  ex('scoop-toss', 'Rotational scoop toss', 'Throw', 'reps', ['medball', 'throwing'], { ...side, cue: 'Lead with the hips. Every throw fast.' }),
  ex('shotput-throw', 'Rotational shot put throw', 'Throw', 'reps', ['medball', 'throwing'], side),
  ex('slam', 'Overhead medicine ball slam', 'Throw', 'reps', ['medball', 'throwing']),
  ex('plyo-push-up', 'Fast push-up, hands raised', 'Throw', 'reps', []),
  ex('fast-turn', 'Fast trunk turn, no weight', 'Throw', 'reps', [], side),
  // Conditioning
  ex('bike-steady', 'Air bike, steady', 'Steady cardio', 'time', ['bike'], { cue: 'You can speak in full sentences.' }),
  ex('treadmill-walk', 'Treadmill walk, on an incline', 'Steady cardio', 'time', ['treadmill'], { cue: 'You can speak in full sentences. Raise the incline before the speed.' }),
  ex('walk', 'Brisk walk', 'Steady cardio', 'time', []),
  ex('bike-interval', 'Air bike interval', 'Intervals', 'time', ['bike'], { cue: 'Strong, not all-out. Spin easy during rest.' }),
  ex('treadmill-interval', 'Treadmill interval', 'Intervals', 'time', ['treadmill'], { cue: 'Fast walk uphill or a run. Strong, not all-out.' }),
  ex('bag-interval', 'Heavy bag round', 'Intervals', 'time', ['heavybag']),
  ex('fast-step', 'Fast high knees', 'Intervals', 'time', []),
  // Warm-up
  ex('warm-bike', 'Easy bike, then floor warm-up', 'Warm-up', 'time', ['bike']),
  ex('warm-floor', 'Floor warm-up', 'Warm-up', 'time', []),
  // Mobility
  ex('hip-9090', '90/90 hip switches', 'Mobility', 'time', []),
  ex('couch-stretch', 'Couch stretch', 'Mobility', 'time', [], side),
  ex('open-book', 'Open book upper back rotation', 'Mobility', 'time', [], side),
  ex('adductor-rock', 'Adductor rock-back', 'Mobility', 'time', [], side),
  ex('deep-squat', 'Deep squat hold', 'Mobility', 'time', []),
  ex('lat-stretch', 'Kneeling lat stretch', 'Mobility', 'time', []),
  ex('hamstring', 'Active hamstring stretch', 'Mobility', 'time', [], side),
]

export const byId = new Map(EXERCISES.map((e) => [e.id, e]))

export function getExercise(id: string): Exercise {
  return byId.get(id) ?? { id, name: id, pattern: 'Other', kind: 'load', needs: [] }
}

const usable = (e: Exercise, equipment: string[]) => e.needs.every((n) => equipment.includes(n))

/** Same movement pattern, and every piece of equipment is in the gym. */
export function swapOptions(id: string, equipment: string[]): Exercise[] {
  const { pattern } = getExercise(id)
  return EXERCISES.filter((e) => e.pattern === pattern && e.id !== id && usable(e, equipment))
}

/** Only one person can use these at a time, so a pair cannot need the same one twice. */
const STATIONS = ['rack', 'cable', 'pulldown', 'barbell', 'bench']

/**
 * Exercise for each item of a day, given the gym. Anything the gym cannot support is
 * replaced with a match, preferring one that does not share a station with its partner
 * and that is not already in the session.
 */
export function fitToGym(items: Item[], swaps: Workout['swaps'], equipment: string[]): Workout['swaps'] {
  const result: Workout['swaps'] = {}
  const chosen = new Map(items.map((i) => [i.id, swaps[i.id]?.ex ?? i.ex]))
  for (const item of items) {
    const want = chosen.get(item.id)!
    const kept = swaps[item.id]
    if (usable(getExercise(want), equipment)) {
      if (kept) result[item.id] = kept
      continue
    }
    const partner = items.find((i) => i.pair && i.pair === item.pair && i.id !== item.id)
    const busy = partner ? getExercise(chosen.get(partner.id)!).needs : []
    const used = new Set(chosen.values())
    const penalty = (e: Exercise) =>
      (e.needs.some((n) => STATIONS.includes(n) && busy.includes(n)) ? 2 : 0) + (used.has(e.id) ? 1 : 0)
    const best = swapOptions(want, equipment).sort((a, b) => penalty(a) - penalty(b))[0]
    if (!best) continue
    chosen.set(item.id, best.id)
    result[item.id] = { ex: best.id, keep: false }
  }
  return result
}
