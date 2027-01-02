import { useState } from 'preact/hooks'
import type { Profile } from '../../shared/types.ts'
import { Brand } from './brand.tsx'
import { addPerson, removePerson, rename, signIn, signOut, useApp } from './store.ts'

const shown = (p: Profile) => p.name || 'First profile'

/** Choose a profile, then type its password. A profile without one sets it here. */
export function SignIn({ first }: { first: boolean }) {
  const app = useApp()
  const [picked, pick] = useState<string | null>(null)
  const several = app.profiles.length > 1
  const profile = several ? app.profiles.find((p) => p.id === picked) : app.profiles[0]
  return (
    <main class="center">
      <Brand large />
      {first || profile ? <Password key={profile?.id} profile={first ? undefined : profile} /> : (
        <>
          <h1>Who is training?</h1>
          <div class="options">
            {app.profiles.map((p) => <button key={p.id} onClick={() => pick(p.id)}>{shown(p)}{!p.claimed && <small>New</small>}</button>)}
          </div>
        </>
      )}
      {several && profile && <button class="quiet" onClick={() => pick(null)}>Choose someone else</button>}
      {!first && !(several && profile) && <p class="hint">Not listed? Ask someone who is signed in to add you under My gym.</p>}
    </main>
  )
}

function Password({ profile }: { profile?: Profile }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const setting = !profile?.claimed
  const submit = async (e: Event) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await signIn(setting ? 'setup' : 'login', profile ? { profile: profile.id } : { name }, password)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit}>
      <h1>{!profile ? 'Create your profile' : setting ? `Welcome, ${shown(profile)}` : profile.name ? `Sign in as ${profile.name}` : 'Sign in'}</h1>
      {setting && <p>Your password keeps your training log yours. Use at least 8 characters.</p>}
      {profile
        ? <input type="text" name="username" autocomplete="username" value={shown(profile)} hidden readOnly />
        : <label>Your name<input name="username" autocomplete="username" required maxLength={30} value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>}
      <label>
        Password
        <input type="password" name="password" required minLength={setting ? 8 : 1} value={password}
          autocomplete={setting ? 'new-password' : 'current-password'}
          onInput={(e) => setPassword(e.currentTarget.value)} />
      </label>
      {error && <p class="note bad" role="alert">{error}</p>}
      <button class="primary" disabled={busy}>{setting ? 'Set password' : 'Sign in'}</button>
    </form>
  )
}

function NameForm({ label, action, start = '', onSave }: { label: string; action: string; start?: string; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(start)
  const [error, setError] = useState('')
  const submit = async (e: Event) => {
    e.preventDefault()
    setError('')
    try {
      await onSave(name)
      if (!start) setName('')
    } catch (err) {
      setError((err as Error).message)
    }
  }
  return (
    <form class="name" onSubmit={submit}>
      <label>{label}<input required maxLength={30} autocomplete="off" value={name} onInput={(e) => setName(e.currentTarget.value)} /></label>
      <button disabled={!name.trim() || name.trim() === start}>{action}</button>
      {error && <p class="note bad" role="alert">{error}</p>}
    </form>
  )
}

/** Shown once to whoever used the app before it had profiles. */
export function NameMe() {
  return (
    <div class="card volume">
      <h2>This app now has profiles</h2>
      <p>Everything logged so far is in yours. Add your name so others can tell it apart, then add them under My gym.</p>
      <NameForm label="Your name" action="Save" onSave={rename} />
    </div>
  )
}

export function People() {
  const app = useApp()
  const [error, setError] = useState('')
  const attempt = (run: Promise<void>) => { setError(''); run.catch((e) => setError(e.message)) }
  const me = app.profile
  const others = app.profiles.filter((p) => p.id !== me?.id)
  return (
    <section class="people">
      <h2>People</h2>
      <p>Each person has their own password, program, history and check-ins. Gym weights are shared.</p>
      {me && <NameForm key={me.name} label="Your name" action="Save" start={me.name} onSave={rename} />}
      {others.length > 0 && (
        <ul>
          {others.map((p) => (
            <li key={p.id}>
              <span>{shown(p)}{!p.claimed && <small>Has not signed in yet</small>}</span>
              {!p.claimed && <button class="quiet" aria-label={`Remove ${shown(p)}`} onClick={() => attempt(removePerson(p.id))}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
      <NameForm label="Add a person" action="Add" onSave={addPerson} />
      <p>They open this app on their own phone, choose their name and set a password.</p>
      {error && <p class="note bad" role="alert">{error}</p>}
      {app.pending
        ? <p>You can sign out once your {app.pending} waiting {app.pending === 1 ? 'entry has' : 'entries have'} reached the server.</p>
        : <button onClick={() => attempt(signOut())}>Sign out or switch profile</button>}
    </section>
  )
}
