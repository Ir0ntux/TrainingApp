import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const NAME = /^training-\d{4}-\d\d-\d\d\.db$/
export const KEEP = 30

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function assertHealthy(file: string) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const row = db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }
    if (row.integrity_check !== 'ok') throw new Error(`Backup failed its integrity check: ${row.integrity_check}`)
    db.prepare('SELECT count(*) FROM workouts').get()
  } finally {
    db.close()
  }
}

/** Write a checked copy of the live database, then drop all but the newest 30. */
export function backup(dbFile: string, dir: string, now = new Date()): string {
  mkdirSync(dir, { recursive: true })
  const target = join(dir, `training-${localDate(now)}.db`)
  const temp = `${target}.tmp`
  rmSync(temp, { force: true })
  const db = new DatabaseSync(dbFile)
  try {
    db.prepare('VACUUM INTO ?').run(temp)
  } finally {
    db.close()
  }
  assertHealthy(temp)
  renameSync(temp, target)
  const old = readdirSync(dir).filter((f) => NAME.test(f)).sort().slice(0, -KEEP)
  for (const f of old) rmSync(join(dir, f))
  return target
}

/** Replace the database with a backup. The app must be stopped. The current file is kept beside it. */
export function restore(backupFile: string, dbFile: string): string | null {
  assertHealthy(backupFile)
  let saved: string | null = null
  if (existsSync(dbFile)) {
    // Fold any pending writes into the main file before setting it aside.
    const db = new DatabaseSync(dbFile)
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
    db.close()
    saved = `${dbFile}.before-restore-${Date.now()}`
    renameSync(dbFile, saved)
  }
  for (const suffix of ['-wal', '-shm']) rmSync(dbFile + suffix, { force: true })
  copyFileSync(backupFile, dbFile)
  return saved
}

/** Back up once a day: at startup if today's is missing, then checked hourly. */
export function scheduleBackups(dbFile: string, dir: string) {
  const run = () => {
    if (existsSync(join(dir, `training-${localDate(new Date())}.db`)) && new Date().getHours() !== 23) return
    try {
      console.log(`Backup written: ${backup(dbFile, dir)}`)
    } catch (e) {
      console.error('BACKUP FAILED:', e)
    }
  }
  run()
  return setInterval(run, 3600 * 1000)
}
