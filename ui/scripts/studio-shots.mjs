// Screenshots of every Studio page, the first-run Welcome and Terms dialogs and each Wallpaper Engine connect
// stage, at 1280×800, with layout checks.
// node ui/scripts/studio-shots.mjs [outDir]   (build ui first: npm --prefix ui run build)
// Uses the real Wallpaper Engine library when one is found and a few stand-in apps.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
import { chromium } from '../../node_modules/playwright-core/index.mjs'
import { LiveryEngine } from '../../engine/core.mjs'; import { LiveryServer } from '../../engine/server/http-server.mjs'

const out = process.argv[2] || 'D:\\Livery\\verify\\studio-3'
const [W, H] = [1280, 800]
fs.mkdirSync(out, { recursive: true })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-shots-'))
// Reuse the installed Livery's Wallpaper Engine thumbnail index (read only) so tiles have pictures at once.
const meta = path.join(process.env.APPDATA || '', 'Livery', 'cache', 'we', 'meta.json')
if (fs.existsSync(meta)) { fs.mkdirSync(path.join(tmp, 'cache', 'we'), { recursive: true }); fs.copyFileSync(meta, path.join(tmp, 'cache', 'we', 'meta.json')) }
const engine = new LiveryEngine({ dataDir: tmp })
engine.applyPatch({ settings: { firstRunDone: false, weAutoDiscover: true } })
engine.platforms = async () => []
const APPS = [
  { id: 'antigravity', name: 'Antigravity', status: 'styled', theme: 'global' },
  { id: 'claude', name: 'Claude', status: 'native-only', theme: 'global' },
  { id: 'chatgpt', name: 'ChatGPT', status: 'styled', theme: 'global' },
  { id: 'codex', name: 'Codex', status: 'installed', theme: 'global' },
  { id: 'opencode', name: 'OpenCode', status: 'styled', theme: 'neon' },
  { id: 'deepseek', name: 'DeepSeek', status: 'not-installed', theme: 'global' },
  { id: 'cursor', name: 'Cursor', status: 'needs-relaunch', theme: 'global' },
  { id: 'grok', name: 'Grok', status: 'scanning', theme: 'global' },
]
engine.appsView = async () => APPS
console.log('scanning Wallpaper Engine…')
await engine.we.scan({ force: true }).catch((e) => console.log('scan failed', e.message))
const ready = engine.we.publicView().items.filter((i) => i.ok).length
console.log('items', engine.we.publicView().items.length, 'ok', ready)
const server = new LiveryServer({ engine, token: 'shots', mediaKey: 'shots-media' }); await server.listen(0)
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const report = []
const day = new Date(); day.setHours(0, 0, 0, 0)
const D = 86400000, t0 = day.getTime()
const activity = [
  { id: 6, app: 'chatgpt', text: 'Smoke applied', at: Date.now() - 2 * 60000 },
  { id: 5, app: 'cursor', text: 'Cursor needs a restart to be themed. Restart it from Apps.', at: Date.now() - 40 * 60000, warn: true },
  { id: 4, app: 'we', text: 'Wallpaper set to Aurora', at: t0 - D / 3 },
  { id: 3, app: 'livery', text: 'Neon Arcade picked for every app', at: t0 - D / 2 },
  { id: 2, app: 'opencode', text: 'Neon Arcade applied', at: t0 - 3 * D },
  { id: 1, app: 'livery', text: 'Livery started for the first time', at: t0 - 12 * D },
]
const checks = (page) => page.evaluate(() => {
  const bad = []
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el)
    const scrolls = /(auto|scroll)/.test(cs.overflowY + cs.overflowX)
    if (scrolls && cs.scrollbarWidth !== 'none') bad.push(`scrollbar on ${el.tagName}.${el.className}`.slice(0, 120))
    if (cs.overflowX === 'visible' || el.closest('svg')) continue
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== 'hidden' && !scrolls) bad.push(`h-overflow ${el.tagName}.${String(el.className).slice(0, 60)}`)
  }
  const root = document.documentElement
  return { bad: bad.slice(0, 8), pageScroll: root.scrollHeight > innerHeight + 1 || root.scrollWidth > innerWidth + 1, tiles: document.querySelectorAll('.lv-tile').length }
})
const shot = async (page, name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); report.push({ name, ...(await checks(page)) }) }
try {
  const ctx = await browser.newContext({ viewport: { width: W, height: H } })
  await ctx.addInitScript((a) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('livery:activity', JSON.stringify(a)) } }, activity)
  const page = await ctx.newPage()
  const nav = (name) => page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name, exact: true })
  await page.goto(`http://127.0.0.1:${server.port}/#token=shots`)

  // First run: Welcome, then Terms of use.
  await page.getByRole('dialog', { name: 'Welcome to Livery' }).waitFor(); await page.waitForTimeout(900)
  await shot(page, '01-welcome')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('dialog', { name: 'Terms of use' }).waitFor(); await page.waitForTimeout(700)
  await shot(page, '02-terms')
  await page.getByRole('button', { name: 'Accept' }).click()
  await page.getByRole('dialog').waitFor({ state: 'detached' }); await page.waitForTimeout(600)

  // Pages before Wallpaper Engine is connected.
  for (const [i, name] of ['Home', 'Themes', 'Wallpapers', 'Apps', 'Settings'].entries()) {
    await nav(name).click(); await page.waitForTimeout(900)
    await shot(page, `${10 + i}-${name.toLowerCase()}`)
    if (name === 'Settings' || name === 'Themes') {
      await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 100000 }); await page.waitForTimeout(600)
      await shot(page, `${10 + i}-${name.toLowerCase()}-scrolled`)
    }
  }

  // Wallpaper Engine connect, stage by stage. The engine answer is held back so each stage can be captured.
  await nav('Wallpapers').click(); await page.getByRole('heading', { name: 'Current wallpaper' }).waitFor()
  let release; const gate = new Promise((r) => { release = r })
  await page.route('**/api/we/connect', async (r) => { await gate; await r.continue() })
  await page.getByRole('button', { name: 'Connect Wallpaper Engine' }).first().click()
  const stage = page.getByTestId('we-stage')
  await stage.filter({ hasText: 'Searching for Wallpaper Engine…' }).waitFor(); await page.waitForTimeout(500)
  await shot(page, '20-we-searching')
  release()
  await stage.filter({ hasText: 'Fetching your wallpapers…' }).waitFor(); await page.waitForTimeout(350)
  await shot(page, '21-we-fetching')
  await stage.filter({ hasText: /^Found \d+ wallpapers?$|wasn't found/ }).waitFor({ timeout: 20000 }); await page.waitForTimeout(400)
  await shot(page, '22-we-found')
  if (await stage.filter({ hasText: /^Found/ }).count()) {
    await stage.filter({ hasText: /^Connected$/ }).waitFor(); await page.waitForTimeout(500)
    await shot(page, '23-we-connected')
    await page.getByRole('button', { name: 'Done' }).click()
  } else await page.getByRole('button', { name: 'Not now' }).click()
  await page.waitForTimeout(1200)
  await shot(page, '24-wallpapers-connected')
  await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = 700 }); await page.waitForTimeout(900)
  await shot(page, '25-wallpapers-connected-scrolled')
  await nav('Home').click(); await page.waitForTimeout(900)
  await shot(page, '26-home-connected')
  await ctx.close()
} finally { await browser.close(); await server.close(); await engine.stop(); fs.rmSync(tmp, { recursive: true, force: true }) }
for (const r of report) console.log(r.name, r.pageScroll ? 'PAGE-SCROLL' : '', r.tiles ? `tiles=${r.tiles}` : '', r.bad.join(' | '))
