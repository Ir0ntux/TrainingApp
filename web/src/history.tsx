import { BLOCKS, findDay } from '../../shared/program.ts'
import { Plates } from './app.tsx'
import { showDate } from './format.ts'
import { useApp } from './store.ts'

export function History({ onOpen }: { onOpen: (id: string) => void }) {
  const app = useApp()
  const list = app.workouts.filter((w) => !w.deleted).sort((a, b) => b.startedAt - a.startedAt)
  const counts = new Map<string, number>()
  for (const s of app.sets) if (!s.deleted) counts.set(s.workout, (counts.get(s.workout) ?? 0) + 1)
  return (
    <>
      <header class="top"><h1>History</h1></header>
      {!list.length && <p>Sessions appear here once you start them from Today.</p>}
      <ul class="history">
        {list.map((w) => {
          const day = findDay(w.block, w.day)
          const n = counts.get(w.id) ?? 0
          const minutes = w.finishedAt ? Math.round((w.finishedAt - w.startedAt) / 60000) : 0
          return (
            <li key={w.id}>
              <button class="card" onClick={() => onOpen(w.id)}>
                <span>
                  <b>{day?.name ?? 'Session'}</b>
                  <small>
                    {[showDate(w.date), `${BLOCKS.find((b) => b.id === w.block)?.name ?? w.block} week ${w.week}`,
                      !w.finishedAt ? 'still open' : minutes < 240 ? `${minutes} min` : '', w.effort && `effort ${w.effort}/10`].filter(Boolean).join(', ')}
                  </small>
                  {w.notes && <small>{w.notes}</small>}
                </span>
                <span class="count">{n} {n === 1 ? 'set' : 'sets'}<Plates done={Math.min(n, 12)} total={0} tone={day?.type ?? 'Lift'} /></span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}
