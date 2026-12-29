// Opens the example page in a headless browser. Shared by the film, still, measure and smoke commands.
import { ROOT, openBrowser } from './env.mjs'
import { startServer } from './server.mjs'

export async function withPage({ path = '/examples/lantern-deep/', query = {}, width = 1280, height = 720, scale = 1, phone = false, root = ROOT, software = true, before, timeout = 240_000 }, use) {
  const server = await startServer(root)
  let browser
  try {
    browser = await openBrowser({ software })
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone, reducedMotion: query.calm ? 'reduce' : 'no-preference' })
    const page = await context.newPage(), errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    if (before) await page.addInitScript(before)
    await page.goto(`${server.url}${path}?${new URLSearchParams(query)}`, { timeout: 60_000 })
    await page.waitForFunction(() => window.demo || (document.getElementById('problem') && !document.getElementById('problem').hidden), null, { timeout })
    if (!(await page.evaluate(() => window.demo?.ready))) throw new Error(`The page did not start.\n${await page.evaluate(() => document.getElementById('problem')?.textContent)}\n${errors.join('\n')}`)
    return await use(page, errors)
  } finally { await browser?.close(); await server.close() }
}
