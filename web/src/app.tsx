import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { currentBlocks, nextSession } from '../../shared/program.ts'
import { Brand } from './brand.tsx'
import { localDate } from './format.ts'
import { Gym } from './gym.tsx'
import { NameMe, People, SignIn } from './people.tsx'
import { Progress } from './progress.tsx'
import { Program } from './program.tsx'
import { Session } from './session.tsx'
import { refresh, useApp } from './store.ts'
import { Today } from './today.tsx'

type Tab = 'today' | 'program' | 'progress' | 'gym'
const TABS: [Tab, string][] = [['today', 'Today'], ['program', 'Program'], ['progress', 'Progress'], ['gym', 'My gym']]

export function App() {
  const app = useApp()
  const [tab, setTab] = useState<Tab>('today')
  const [open, setOpen] = useState<string | null>(null)

  if (app.auth === 'loading') return <main class="center"><p>Opening…</p></main>
  if (app.auth === 'unreachable') {
    return (
      <main class="center">
        <Brand large />
        <h1>Cannot reach your server</h1>
        <p>Check that this device is on your home network and that the server is running.</p>
        <button class="primary" onClick={() => void refresh()}>Try again</button>
      </main>
    )
  }
  if (app.auth === 'setup' || app.auth === 'login') return <SignIn first={app.auth === 'setup'} />
  if (!app.settings.ready) return <><Brand /><main><Gym first /></main></>

  const workout = open && app.workouts.find((w) => w.id === open && !w.deleted)
  if (workout) return <Session key={workout.id} workout={workout} onClose={() => { setOpen(null); scrollTo(0, 0) }} />

  const go = (t: Tab) => { setTab(t); scrollTo(0, 0) }
  const show = (id: string) => { setOpen(id); scrollTo(0, 0) }
  return (
    <>
      <Brand />
      <main>
        <SyncNote />
        {app.profile?.name === '' && <NameMe />}
        {tab === 'today' && <Today key={JSON.stringify(nextSession(currentBlocks(app.cycles), app.workouts, localDate()))} onOpen={show} onPlan={() => go('program')} onReview={() => go('progress')} />}
        {tab === 'program' && <Program onStarted={() => go('today')} />}
        {tab === 'progress' && <Progress onOpen={show} />}
        {tab === 'gym' && <><Gym key={app.gymRevision} /><People /></>}
      </main>
      <nav class="tabs">
        {TABS.map(([id, label]) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)}>{label}</button>
        ))}
      </nav>
    </>
  )
}

/** Says only what the person needs to know: entries waiting, or a save that failed. */
export function SyncNote() {
  const app = useApp()
  if (app.error) return <p class="note bad" role="alert">{app.error}</p>
  if (app.offline && app.pending) {
    return <p class="note">Saved on this phone. {app.pending} {app.pending === 1 ? 'entry' : 'entries'} will go to your server when it is back in reach.</p>
  }
  if (app.offline) return <p class="note">Server out of reach. You can keep logging.</p>
  return null
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal() }} onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div class="sheet">
        <header><h2>{title}</h2><button class="quiet" onClick={onClose}>Close</button></header>
        {children}
      </div>
    </dialog>
  )
}

/** Plates on a sleeve: one per planned set, filled as sets are logged. */
export function Plates({ done, total, tone }: { done: number; total: number; tone: string }) {
  return (
    <span class={`plates ${tone}`} role="img" aria-label={`${done} of ${total} sets logged`}>
      {Array.from({ length: Math.max(total, done) }, (_, i) => <i key={i} class={i < done ? 'on' : ''} />)}
    </span>
  )
}
