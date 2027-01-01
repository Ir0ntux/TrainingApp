import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { currentBlocks, nextSession } from '../../shared/program.ts'
import { Brand } from './brand.tsx'
import { Gym } from './gym.tsx'
import { Progress } from './progress.tsx'
import { Program } from './program.tsx'
import { Session } from './session.tsx'
import { retry, signIn, useApp } from './store.ts'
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
        <button class="primary" onClick={() => void retry()}>Try again</button>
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
        {tab === 'today' && <Today key={JSON.stringify(nextSession(currentBlocks(app.cycles), app.workouts))} onOpen={show} onPlan={() => go('program')} onReview={() => go('progress')} />}
        {tab === 'program' && <Program onStarted={() => go('today')} />}
        {tab === 'progress' && <Progress onOpen={show} />}
        {tab === 'gym' && <Gym />}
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

function SignIn({ first }: { first: boolean }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: Event) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(first ? 'setup' : 'login', password)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <main class="center">
      <Brand large />
      <form onSubmit={submit}>
        <h1>{first ? 'Set a password' : 'Sign in'}</h1>
        {first && <p>This protects your training log on your home network. Use at least 8 characters.</p>}
        <input type="text" name="username" autocomplete="username" value="training" hidden readOnly />
        <label>
          Password
          <input type="password" name="password" required minLength={first ? 8 : 1} value={password}
            autocomplete={first ? 'new-password' : 'current-password'}
            onInput={(e) => setPassword(e.currentTarget.value)} />
        </label>
        {error && <p class="note bad" role="alert">{error}</p>}
        <button class="primary" disabled={busy}>{first ? 'Set password' : 'Sign in'}</button>
      </form>
    </main>
  )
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
