import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { Store } from './db.ts'

const YEAR = 365 * 24 * 3600 * 1000
export const SESSION_SECONDS = YEAR / 1000
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

/** Also signs the profile out everywhere. */
export function setPassword(s: Store, profile: string, password: string) {
  const salt = randomBytes(16)
  s.db.prepare('UPDATE profiles SET password = ? WHERE id = ?')
    .run(`${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`, profile)
  s.db.prepare('DELETE FROM sessions WHERE profile = ?').run(profile)
}

/** The person picks a new password the next time they choose their profile. */
export function clearPassword(s: Store, profile: string) {
  s.db.prepare('UPDATE profiles SET password = NULL WHERE id = ?').run(profile)
  s.db.prepare('DELETE FROM sessions WHERE profile = ?').run(profile)
}

export function checkPassword(s: Store, profile: string, password: string): boolean {
  const row = s.db.prepare('SELECT password FROM profiles WHERE id = ?').get(profile) as { password: string | null } | undefined
  const [salt, hash] = (row?.password ?? '').split(':')
  if (!salt || !hash) return false
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
}

export function createSession(s: Store, profile: string): string {
  const token = randomBytes(32).toString('base64url')
  s.db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
  s.db.prepare('INSERT INTO sessions (token, expires, profile) VALUES (?, ?, ?)').run(hashToken(token), Date.now() + YEAR, profile)
  return token
}

/** The id of the profile this token is signed in to. */
export const sessionProfile = (s: Store, token: string): string | null =>
  (s.db.prepare('SELECT profile FROM sessions WHERE token = ? AND expires > ?').get(hashToken(token), Date.now()) as { profile: string } | undefined)?.profile ?? null

export const endSession = (s: Store, token: string) =>
  s.db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token))
