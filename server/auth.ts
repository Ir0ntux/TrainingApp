import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { Store } from './db.ts'

const YEAR = 365 * 24 * 3600 * 1000
export const SESSION_SECONDS = YEAR / 1000
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex')

export const hasPassword = (s: Store) => s.getKv('password') !== null

export function setPassword(s: Store, password: string) {
  const salt = randomBytes(16)
  s.setKv('password', `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`)
  s.db.exec('DELETE FROM sessions')
}

export function checkPassword(s: Store, password: string): boolean {
  const [salt, hash] = (s.getKv('password') ?? '').split(':')
  if (!salt || !hash) return false
  return timingSafeEqual(scryptSync(password, Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'))
}

export function createSession(s: Store): string {
  const token = randomBytes(32).toString('base64url')
  s.db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
  s.db.prepare('INSERT INTO sessions VALUES (?, ?)').run(hashToken(token), Date.now() + YEAR)
  return token
}

export const validSession = (s: Store, token: string) =>
  !!s.db.prepare('SELECT 1 FROM sessions WHERE token = ? AND expires > ?').get(hashToken(token), Date.now())

export const endSession = (s: Store, token: string) =>
  s.db.prepare('DELETE FROM sessions WHERE token = ?').run(hashToken(token))
