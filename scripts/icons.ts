/* Draws the phone icons from the logo in shared/brand.ts. Needs: npx playwright install chromium */
import { join } from 'node:path'
import { chromium } from 'playwright'
import { MARK } from '../shared/brand.ts'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined })
for (const size of [192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  // The logo stays inside the middle circle that Android may crop the icon to.
  await page.setContent(`<body style="margin:0"><svg viewBox="0 0 100 100" style="display:block"><path fill="#ffd21f" d="M0 0h100v100H0z"/><g fill="#16150f" transform="translate(19 20.9) scale(.62)"><path d="${MARK.top}"/><path d="${MARK.steps}"/></g></svg>`)
  await page.screenshot({ path: join(import.meta.dirname, '..', 'web', 'public', `icon-${size}.png`) })
}
await browser.close()
