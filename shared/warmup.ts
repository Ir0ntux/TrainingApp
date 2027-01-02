import { getExercise } from './exercises.ts'
import type { Item } from './types.ts'

/*
 * What a warm-up is made of. It is worked out from the session it opens, so programs written
 * before this list existed get it too.
 */

export interface Drill { name: string; dose: string }
type Area = 'upper' | 'lower' | 'turn'
interface Choice extends Drill { seconds: number; needs?: string; /** Most useful first. */ for: Area[] }

const DRILLS: Choice[] = [
  { name: 'Shoulder circles', dose: '10 forward, 10 back', seconds: 25, for: ['upper'] },
  { name: 'Cat-cow', dose: '8 reps', seconds: 30, for: ['lower', 'turn'] },
  { name: 'Band pull-aparts', dose: '15 reps', seconds: 30, needs: 'bands', for: ['upper', 'turn'] },
  { name: 'Face-down Y, T, W and A raises', dose: '6 of each letter', seconds: 70, for: ['upper'] },
  { name: 'Glute bridges', dose: '12 reps', seconds: 40, for: ['lower'] },
  { name: 'Hip switches, seated 90/90', dose: '6 each side', seconds: 45, for: ['lower', 'turn'] },
  { name: 'Lunge with a reach to the ceiling', dose: '4 each side', seconds: 50, for: ['lower', 'turn'] },
  { name: 'Push-ups with a shoulder blade reach', dose: '10 reps', seconds: 35, for: ['upper'] },
  { name: 'Open book rotations', dose: '6 each side', seconds: 50, for: ['turn', 'upper'] },
  { name: 'Standing trunk turns', dose: '10 each side', seconds: 30, for: ['turn'] },
  { name: 'Leg swings, front to back', dose: '10 each side', seconds: 35, for: ['lower'] },
  { name: 'Slow bodyweight squats', dose: '8 reps', seconds: 35, for: ['lower'] },
  { name: 'Band pass-overs', dose: '10 reps', seconds: 35, needs: 'bands', for: ['upper'] },
  { name: 'Wall slides', dose: '10 reps', seconds: 35, for: ['upper'] },
  { name: 'Side-to-side squats', dose: '6 each side', seconds: 40, for: ['lower', 'turn'] },
  { name: 'Hip circles', dose: '8 each way, each side', seconds: 45, for: ['turn', 'lower'] },
]

const LOWER = ['Hinge', 'Squat', 'Single leg', 'Hamstrings', 'Power']
const UPPER = ['Push', 'Overhead press', 'Vertical pull', 'Row', 'Biceps', 'Triceps', 'Shoulders']

/** Body areas the session needs ready. */
function areas(items: Item[], exerciseFor: (i: Item) => string): Area[] {
  const patterns = items.map((i) => ({ pattern: getExercise(exerciseFor(i)).pattern, main: !!i.rir && i.rest >= 90 }))
  const mains = patterns.filter((p) => p.main)
  const has = (list: string[]) => (mains.length ? mains : patterns).some((p) => list.includes(p.pattern))
  // Kettlebell lifts use the whole body.
  const bells = patterns.some((p) => p.pattern === 'Kettlebell' && p.main)
  const turning = !mains.length && patterns.some((p) => p.pattern === 'Throw')
  const found: Area[] = []
  if (turning) found.push('turn')
  if (bells || has(LOWER)) found.push('lower')
  if (bells || has(UPPER)) found.push('upper')
  return found.length ? found : ['lower', 'upper']
}

/** The drills for a warm-up item, in order, filling the time it is given. */
export function warmUp(item: Item, items: Item[], equipment: string[], exerciseFor = (i: Item) => i.ex): Drill[] {
  const machine = getExercise(exerciseFor(item)).needs.includes('bike')
  const easy = !machine ? 0 : item.hi >= 300 ? 120 : 60
  const list: Drill[] = machine ? [{ name: 'Easy bike', dose: `${easy / 60} min` }] : []
  const wanted = areas(items, exerciseFor)
  const queues = wanted.map((a) => DRILLS.filter((d) => d.for.includes(a) && (!d.needs || equipment.includes(d.needs))).sort((x, y) => x.for.indexOf(a) - y.for.indexOf(a)))
  // Take turns between the areas, so a short warm-up still covers each of them.
  const used = new Set<string>()
  let left = item.hi - easy
  while (queues.some((q) => q.length)) {
    for (const q of queues) {
      const d = q.shift()
      if (!d || used.has(d.name) || d.seconds > left) continue
      used.add(d.name)
      left -= d.seconds
      list.push({ name: d.name, dose: d.dose })
    }
  }
  return list
}
