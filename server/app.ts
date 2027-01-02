import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { FIRST, type Store } from './db.ts'
import { SESSION_SECONDS, checkPassword, createSession, endSession, sessionProfile, setPassword } from './auth.ts'
import { BadInput, parseName, parsePassword, parseProfileId, parseSettings, parseSync } from './validate.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}
const MAX_BODY = 8 * 1024 * 1024
const MIN_PASSWORD = 8
const MAX_PROFILES = 20

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new BadInput('Expected JSON')
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > MAX_BODY) throw new BadInput('Request too large')
    chunks.push(c)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new BadInput('Invalid JSON')
  }
}

export function createApp(store: Store, dist: string) {
  const attempts = new Map<string, { failures: number; lockedUntil: number }>()

  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(body))
  }
  const cookie = (req: IncomingMessage) => /(?:^|;\s*)session=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1] ?? ''
  const sendSession = (req: IncomingMessage, res: ServerResponse, token: string, age: number) => {
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
    res.setHeader('set-cookie', `session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure}`)
  }

  async function api(req: IncomingMessage, res: ServerResponse, path: string) {
    const route = `${req.method} ${path}`
    const token = cookie(req)
    const me = sessionProfile(store, token)
    const profiles = store.getProfiles()

    if (route === 'GET /api/session') {
      return json(res, 200, { profile: profiles.find((p) => p.id === me) ?? null, profiles })
    }
    if (route === 'GET /api/health') return json(res, 200, { ok: true })

    // The first person on a new server, or anyone whose profile has no password yet.
    if (route === 'POST /api/setup') {
      const body = await readJson(req)
      const password = parsePassword(body)
      const chosen = profiles.length ? parseProfileId(body) : null
      const name = chosen === null ? parseName(body) : ''
      // Read again: another request may have got here first while this one was arriving.
      const now = store.getProfiles()
      if (chosen === null ? now.length : now.find((p) => p.id === chosen)?.claimed !== false) {
        return json(res, 409, { error: 'This profile already has a password. Go back and sign in.' })
      }
      if (password.length < MIN_PASSWORD) return json(res, 400, { error: `Use at least ${MIN_PASSWORD} characters.` })
      const id = chosen ?? randomUUID()
      if (chosen === null) store.addProfile(id, name)
      setPassword(store, id, password)
      sendSession(req, res, createSession(store, id), SESSION_SECONDS)
      return json(res, 200, { ok: true })
    }
    if (route === 'POST /api/login') {
      const body = await readJson(req)
      const password = parsePassword(body)
      const id = parseProfileId(body)
      if (!store.getProfiles().some((p) => p.id === id)) return json(res, 404, { error: 'That profile is no longer here.' })
      const tries = attempts.get(id) ?? { failures: 0, lockedUntil: 0 }
      attempts.set(id, tries)
      if (Date.now() < tries.lockedUntil) return json(res, 429, { error: 'Too many tries. Wait a minute and try again.' })
      if (!checkPassword(store, id, password)) {
        if (++tries.failures >= 5) { tries.lockedUntil = Date.now() + 60_000; tries.failures = 0 }
        return json(res, 401, { error: 'That password is not right.' })
      }
      attempts.delete(id)
      sendSession(req, res, createSession(store, id), SESSION_SECONDS)
      return json(res, 200, { ok: true })
    }

    // A page left open from before someone else signed in on this browser must not read or write
    // their data. Pages from before profiles existed send no header, and belong to the first one.
    if (me === null || (req.headers['x-profile'] ?? FIRST) !== me) return json(res, 401, { error: 'Sign in first.' })

    if (route === 'POST /api/logout') {
      await readJson(req)
      endSession(store, token)
      sendSession(req, res, '', 0)
      return json(res, 200, { ok: true })
    }
    if (route === 'GET /api/state') return json(res, 200, store.getState(me))
    if (route === 'POST /api/sync') {
      const { workouts, sets, cycles, checkins } = parseSync(await readJson(req))
      store.sync(me, workouts, sets, cycles, checkins)
      return json(res, 200, { ok: true })
    }
    if (route === 'PUT /api/settings') {
      const sent = await readJson(req)
      // A phone still running an older version of the app leaves out newer settings. Keep what is stored for those.
      const settings = parseSettings(sent && typeof sent === 'object' ? { ...store.getSettings(me), ...sent } : sent)
      if (settings.unit !== store.getSettings().unit && store.unitLocked()) {
        return json(res, 409, { error: 'Weights have already been logged in the other unit, so it cannot change.' })
      }
      store.saveSettings(me, settings)
      return json(res, 200, store.getSettings(me))
    }
    const taken = (name: string, except?: string) =>
      store.getProfiles().some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase())
    if (route === 'POST /api/profiles') {
      const name = parseName(await readJson(req))
      if (taken(name)) return json(res, 409, { error: 'That name is already used.' })
      if (profiles.length >= MAX_PROFILES) return json(res, 409, { error: `There is room for ${MAX_PROFILES} people.` })
      store.addProfile(randomUUID(), name)
      return json(res, 200, store.getProfiles())
    }
    if (route === 'PUT /api/profiles/me') {
      const name = parseName(await readJson(req))
      if (taken(name, me)) return json(res, 409, { error: 'That name is already used.' })
      store.renameProfile(me, name)
      return json(res, 200, store.getProfiles())
    }
    if (req.method === 'DELETE' && path.startsWith('/api/profiles/')) {
      if (!store.removeUnused(path.slice('/api/profiles/'.length))) {
        return json(res, 409, { error: 'Only a profile that has never been used can be removed.' })
      }
      return json(res, 200, store.getProfiles())
    }
    return json(res, 404, { error: 'Not found' })
  }

  async function file(res: ServerResponse, path: string) {
    const clean = normalize(path === '/' ? '/index.html' : path)
    const full = join(dist, clean)
    if (!full.startsWith(dist + sep)) return json(res, 404, { error: 'Not found' })
    try {
      const body = await readFile(full)
      res.writeHead(200, {
        'content-type': TYPES[extname(full)] ?? 'application/octet-stream',
        'cache-control': clean.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      })
      res.end(body)
    } catch {
      json(res, 404, { error: 'Not found' })
    }
  }

  return createServer((req, res) => {
    const handle = async () => {
      const path = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname)
      if (path.startsWith('/api/')) return api(req, res, path)
      if (req.method === 'GET' || req.method === 'HEAD') return file(res, path)
      return json(res, 405, { error: 'Not allowed' })
    }
    handle().catch((e) => {
      const bad = e instanceof BadInput || e instanceof URIError
      if (!bad) console.error(e)
      if (!res.headersSent) json(res, bad ? 400 : 500, { error: bad ? e.message : 'Something went wrong on the server.' })
      else res.end()
    })
  })
}
