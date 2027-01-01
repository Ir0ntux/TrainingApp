import { DB_FILE } from '../server/config.ts'
import { openStore } from '../server/db.ts'

const store = openStore(DB_FILE)
store.db.exec("DELETE FROM kv WHERE key = 'password'; DELETE FROM sessions;")
store.close()
console.log('Password cleared. Open the app now to set a new one. Your training data is unchanged.')
