// Drives the real screens in headless Chromium against a stand-in for the main process.
// Needs Playwright: npm i -D playwright && npx playwright install chromium
import { createServer } from 'node:http'
import { mkdirSync, readFileSync, existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = join(here, '../../out/renderer')
const shots = join(here, 'output')
mkdirSync(shots, { recursive: true })
if (!existsSync(join(root, 'index.html'))) throw new Error('Run "npm run build" first.')

let chromium
try {
  ;({ chromium } = await import('playwright'))
} catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium')
  process.exit(2)
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = createServer((req, res) => {
  const file = join(root, normalize((req.url ?? '/').split('?')[0]).replace(/^(\.\.[/\\])+/, ''))
  if (!file.startsWith(root) || !existsSync(file) || file === root) {
    res.writeHead(404).end()
    return
  }
  res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
})
await new Promise((resolve) => server.listen(4173, '127.0.0.1', resolve))

const mock = readFileSync(join(here, 'mock.js'), 'utf8')
const base = 'http://127.0.0.1:4173/index.html'
const problems = []
const check = (cond, label) => { console.log(cond ? 'PASS' : 'FAIL', label); if (!cond) problems.push(label) }

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1240, height: 780 }, userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome' })
const page = await ctx.newPage()
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message))
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()) })
await page.addInitScript(mock)
await page.goto(base)

// Setup
await page.waitForSelector('text=Welcome to Cliply')
await page.screenshot({ path: shots + '/a-setup.png' })
await page.fill('input[type=password] >> nth=0', 'short')
await page.fill('input[type=password] >> nth=1', 'short')
await page.click('text=Create password')
check(await page.isVisible('text=at least 8'), 'short password rejected')
await page.fill('input[type=password] >> nth=0', 'right password')
await page.fill('input[type=password] >> nth=1', 'different one')
await page.click('text=Create password')
check(await page.isVisible('text=do not match'), 'mismatched passwords rejected')
await page.fill('input[type=password] >> nth=1', 'right password')
await page.click('text=Create password')
await page.waitForSelector('text=Save your recovery key')
check(await page.isVisible('text=ABCD-EFGH-JKLM'), 'recovery key shown after setup (not skipped by unlock event)')
check(await page.isDisabled('text=Continue'), 'continue disabled until saved')
await page.screenshot({ path: shots + '/b-recovery.png' })
await page.check('input[type=checkbox]')
await page.click('text=Continue')

// Library
await page.waitForSelector('h1:has-text("All items")')
await page.waitForSelector('.item')
check((await page.locator('.item').count()) === 5, 'five items listed')
check((await page.locator('.item').first().innerText()).includes('docs.docker.com'), 'pinned item first')
await page.click('.item >> nth=1 >> button')
await page.waitForSelector('.preview-image')
check(true, 'screenshot preview renders image')
await page.screenshot({ path: shots + '/c-library.png' })
await page.fill('input[aria-label="Search copied text"]', 'priya')
await page.waitForTimeout(500)
check((await page.locator('.item').count()) === 1, 'search narrows the list')
await page.fill('input[aria-label="Search copied text"]', 'zzzz')
await page.waitForTimeout(500)
check(await page.isVisible('text=Nothing matches'), 'empty search message')
await page.fill('input[aria-label="Search copied text"]', '')
await page.waitForTimeout(500)

// Preview actions
await page.click('.item >> nth=2 >> button')
await page.fill('input[aria-label="Add a tag"]', 'work')
await page.press('input[aria-label="Add a tag"]', 'Enter')
await page.waitForSelector('.chip.tag:has-text("work")')
check(true, 'tag added and shown')
await page.click('button:has-text("Copy to clipboard")')
check(await page.isVisible('button:has-text("Copied")'), 'copy gives feedback')
await page.check('label:has-text("Thesis") input')
await page.click('nav >> text=Thesis')
await page.waitForSelector('h1:has-text("Thesis")')
check((await page.locator('.item').count()) === 1, 'collection shows its item')
check(await page.isVisible('button:has-text("Rename")'), 'collection actions visible')
await page.click('button:has-text("Rename")')
await page.fill('input[aria-label="Collection name"] >> nth=-1', 'Dissertation')
await page.press('input[aria-label="Collection name"] >> nth=-1', 'Enter')
await page.waitForSelector('h1:has-text("Dissertation")')
check(true, 'collection renamed inline')
// New collection with duplicate name
await page.click('button[aria-label="New collection"]')
await page.fill('input[aria-label="Collection name"]', 'interview prep')
await page.press('input[aria-label="Collection name"]', 'Enter')
check(await page.isVisible('text=already exists'), 'duplicate collection name explained')
await page.press('input[aria-label="Collection name"]', 'Escape').catch(() => {})
await page.click('nav >> text=Home')
// Bulk
await page.check('.item >> nth=3 >> input[type=checkbox]')
check(await page.isVisible('text=1 selected'), 'bulk bar shows')
// Pause
await page.click('button:has-text("Pause capture")')
check(await page.isVisible('button:has-text("Resume capture")'), 'pause toggles')
await page.click('button:has-text("Resume capture")')
// Tag nav
await page.click('nav >> text=docker')
check((await page.locator('.item').count()) === 2, 'tag filter works')
await page.click('nav >> text=Home')

// Passwords
await page.click('nav >> text=Passwords')
await page.waitForSelector('text=No entries yet')
await page.click('button[aria-label="New entry"]')
await page.fill('input[aria-label="Entry name"]', 'HDFC Bank')
await page.press('input[aria-label="Entry name"]', 'Enter')
await page.waitForSelector('button:has-text("Add section")')
await page.click('button:has-text("Add section")')
await page.fill('input[aria-label="Section name"]', 'Net banking')
await page.press('input[aria-label="Section name"]', 'Enter')
await page.waitForSelector('.nav-item.nested:has-text("Net banking")')
await page.fill('#field-username', 'user12345')
await page.fill('#field-password', 'hunter2')
await page.click('#field-notes')
await page.waitForTimeout(200)
const saved = await page.evaluate(() => window.__S.entries.find((e) => e.name === 'Net banking'))
check(saved.username === 'user12345' && saved.password === 'hunter2', 'entry fields saved on blur')
check((await page.getAttribute('#field-password', 'type')) === 'password', 'password hidden by default')
await page.click('button:has-text("Show")')
check((await page.getAttribute('#field-password', 'type')) === 'text', 'show reveals password')
await page.click('.field:has(#field-password) button:has-text("Copy")')
const calls = await page.evaluate(() => window.__S.calls.filter((c) => c[0] === 'copyField'))
check(calls.some((c) => c[2] === 'password'), 'copy goes through main process for passwords')
check(!(await page.isVisible('button:has-text("Add section")')), 'sections cannot have sections')
await page.screenshot({ path: shots + '/d-passwords.png' })

// Settings
await page.click('nav >> text=Settings')
await page.waitForSelector('h1:has-text("Settings")')
await page.fill('input[aria-label="Current password"]', 'nope')
await page.fill('input[aria-label="New password"]', 'brand new pw')
await page.fill('input[aria-label="Confirm new password"]', 'brand new pw')
await page.click('button:has-text("Change password")')
check(await page.isVisible('text=current password is not right'), 'wrong current password explained')
await page.screenshot({ path: shots + '/e-settings.png', fullPage: true })

// Lock and unlock
await page.click('nav >> text=Lock')
await page.waitForSelector('text=Welcome back')
await page.fill('input[type=password]', 'wrong')
await page.click('button:has-text("Unlock")')
check(await page.isVisible('role=alert'), 'wrong unlock password shows error')
await page.screenshot({ path: shots + '/f-unlock.png' })
await page.fill('input[type=password]', 'right password')
await page.click('button:has-text("Unlock")')
await page.waitForSelector('h1:has-text("All items")')
check(true, 'unlock returns to library')

// Quick paste
const quick = await ctx.newPage()
quick.on('pageerror', (e) => problems.push('quick pageerror: ' + e.message))
await quick.addInitScript(mock)
await quick.setViewportSize({ width: 560, height: 460 })
await quick.goto(base + '#quick')
await quick.evaluate(() => { window.__S.status = 'unlocked' })
await quick.waitForSelector('.quick-row')
check((await quick.locator('.quick-row').count()) === 5, 'quick paste lists items')
await quick.keyboard.press('ArrowDown')
await quick.keyboard.press('Enter')
await quick.waitForTimeout(100)
check((await quick.evaluate(() => window.__S.calls.some((c) => c[0] === 'paste' && c[1] === 2))), 'arrow + enter pastes the second item')
await quick.screenshot({ path: shots + '/g-quick.png' })

// Start over from the unlock screen
page.once('dialog', (d) => d.accept())
await page.click('nav >> text=Lock')
await page.waitForSelector('text=Welcome back')
check(!(await page.isVisible('text=Start over')), 'start over hidden on the plain unlock screen')
await page.click('text=Forgot your password?')
await page.click('text=Start over')
await page.waitForSelector('text=Welcome to Cliply')
check(true, 'start over returns to first-time setup')

await browser.close()
server.close()
console.log(problems.length ? '\nPROBLEMS:\n' + problems.join('\n') : '\nALL CHECKS PASSED')
process.exit(problems.length ? 1 : 0)
