import { backup } from '../server/backup.ts'
import { BACKUP_DIR, DB_FILE } from '../server/config.ts'

console.log(`Backup written: ${backup(DB_FILE, BACKUP_DIR)}`)
