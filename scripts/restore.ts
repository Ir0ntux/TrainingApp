import { resolve } from 'node:path'
import { restore } from '../server/backup.ts'
import { DB_FILE } from '../server/config.ts'

const file = process.argv[2]
if (!file) {
  console.error('Stop the app first, then run: npm run restore -- <backup file>')
  process.exit(1)
}
const saved = restore(resolve(file), DB_FILE)
console.log(`Restored ${file}.${saved ? ` The previous database was kept at ${saved}.` : ''}`)
