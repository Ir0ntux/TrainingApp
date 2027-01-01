import { createApp } from './app.ts'
import { scheduleBackups } from './backup.ts'
import { BACKUP_DIR, DB_FILE, DIST, PORT } from './config.ts'
import { openStore } from './db.ts'

const store = openStore(DB_FILE)
const backups = scheduleBackups(DB_FILE, BACKUP_DIR)
const server = createApp(store, DIST).listen(PORT, () => console.log(`First Step Athletics on port ${PORT}`))

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(backups)
    server.close(() => { store.close(); process.exit(0) })
    server.closeIdleConnections()
    setTimeout(() => process.exit(0), 3000).unref()
  })
}
