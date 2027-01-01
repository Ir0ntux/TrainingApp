import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import type { Store } from './db.ts'
import { SESSION_SECONDS, checkPassword, createSession, endSession, hasPassword, setPassword, validSession } from './auth.ts'
import { BadInput, parsePassword, parseSettings, parseSync } from './validate.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
}
const MAX_BODY = 8 * 1024 * 1024
const MIN_PASSWORD = 8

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
  let failures = 0
  let lockedUntil = 0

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
    const signedIn = validSession(store, token)

    if (route === 'GET /api/session') return json(res, 200, { signedIn, needsSetup: !hasPassword(store) })
    if (route === 'GET /api/health') return json(res, 200, { ok: true })

    if (route === 'POST /api/setup') {
      const password = parsePassword(await readJson(req))
      if (hasPassword(store)) return json(res, 409, { error: 'A password is already set.' })
      if (password.length < MIN_PASSWORD) return json(res, 400, { error: `Use at least ${MIN_PASSWORD} characters.` })
      setPassword(store, password)
      sendSession(req, res, createSession(store), SESSION_SECONDS)
      return json(res, 200, { ok: true })
    }
    if (route === 'POST /api/login') {
      const password = parsePassword(await readJson(req))
      if (Date.now() < lockedUntil) return json(res, 429, { error: 'Too many tries. Wait a minute and try again.' })
      if (!checkPassword(store, password)) {
        if (++failures >= 5) { lockedUntil = Date.now() + 60_000; failures = 0 }
        return json(res, 401, { error: 'That password is not right.' })
      }
      failures = 0
      sendSession(req, res, createSession(store), SESSION_SECONDS)
      return json(res, 200, { ok: true })
    }

    if (!signedIn) return json(res, 401, { error: 'Sign in first.' })

    if (route === 'POST /api/logout') {
      await readJson(req)
      endSession(store, token)
      sendSession(req, res, '', 0)
      return json(res, 200, { ok: true })
    }
    if (route === 'GET /api/state') return json(res, 200, store.getState())
    if (route === 'POST /api/sync') {
      const { workouts, sets, cycles, checkins } = parseSync(await readJson(req))
      store.sync(workouts, sets, cycles, checkins)
      return json(res, 200, { ok: true })
    }
    if (route === 'PUT /api/settings') {
      const settings = parseSettings(await readJson(req))
      store.saveSettings(settings)
      return json(res, 200, settings)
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
