import { clearPassword } from '../server/auth.ts'
import { DB_FILE } from '../server/config.ts'
import { openStore } from '../server/db.ts'

const shown = (p: { name: string }) => p.name || 'First profile'
const store = openStore(DB_FILE)
const profiles = store.getProfiles()
const wanted = process.argv.slice(2).join(' ').trim().toLowerCase()
const found = wanted ? profiles.find((p) => shown(p).toLowerCase() === wanted) : profiles.length === 1 ? profiles[0] : undefined
if (found) {
  clearPassword(store, found.id)
  console.log(`Password cleared for ${shown(found)}. Open the app now, choose the profile and set a new one. Training data is unchanged.`)
} else if (!profiles.length) {
  console.log('Nobody has set a password yet. Open the app to begin.')
} else {
  console.error(`${wanted ? 'No profile has that name.' : 'Say whose password to clear.'} Run: npm run reset-password -- "<name>"`)
  console.error(`Profiles: ${profiles.map(shown).join(', ')}`)
  process.exitCode = 1
}
store.close()
