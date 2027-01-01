import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
export const DB_FILE = resolve(process.env.DB_FILE ?? join(root, 'data', 'training.db'))
export const BACKUP_DIR = resolve(process.env.BACKUP_DIR ?? join(root, 'backups'))
export const PORT = Number(process.env.PORT ?? 8080)
export const DIST = join(root, 'dist')
