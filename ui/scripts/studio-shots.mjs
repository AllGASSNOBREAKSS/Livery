// Screenshots of every Studio page in every App look, with layout checks.
// node ui/scripts/studio-shots.mjs [outDir]   (build ui first: npm --prefix ui run build)
// Uses the real Wallpaper Engine library when one is found (weAutoDiscover) and a few stand-in apps.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'
import { chromium } from '../../node_modules/playwright-core/index.mjs'
import { LiveryEngine } from '../../engine/core.mjs'; import { LiveryServer } from '../../engine/server/http-server.mjs'

const out = process.argv[2] || 'D:\\Livery\\verify\\studio-2'
fs.mkdirSync(out, { recursive: true })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-shots-'))
// Reuse the installed Livery's Wallpaper Engine thumbnail index (read only) so tiles have pictures at once.
const meta = path.join(process.env.APPDATA || '', 'Livery', 'cache', 'we', 'meta.json')
if (fs.existsSync(meta)) { fs.mkdirSync(path.join(tmp, 'cache', 'we'), { recursive: true }); fs.copyFileSync(meta, path.join(tmp, 'cache', 'we', 'meta.json')) }
const engine = new LiveryEngine({ dataDir: tmp })
engine.applyPatch({ settings: { firstRunDone: true, weAutoDiscover: true } })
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
console.log('items', engine.we.publicView().items.length, 'ok', engine.we.publicView().items.filter((i) => i.ok).length)
const server = new LiveryServer({ engine, token: 'shots', mediaKey: 'shots-media' }); await server.listen(0)
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const report = []
try {
  for (const [w, h] of [[1100, 700], [1920, 1080]]) {
    for (const look of ['paddock', 'cockpit', 'swatch']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } })
      await ctx.addInitScript((l) => localStorage.setItem('livery:look', l), look)
      const page = await ctx.newPage()
      await page.goto(`http://127.0.0.1:${server.port}/#token=shots`)
      await page.getByRole('navigation', { name: 'Pages' }).waitFor()
      if (look === 'paddock') engine.applyPatch({ backdrop: true, wallpaper: engine.backgroundList().find((b) => b.group === 'we')?.id || 'builtin:b-gold' })
      for (const name of ['Home', 'Themes', 'Wallpapers', 'Apps', 'Settings']) {
        await page.getByRole('navigation', { name: 'Pages' }).getByRole('button', { name, exact: true }).click()
        await page.waitForTimeout(900)
        const checks = await page.evaluate(() => {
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
        const file = path.join(out, `${look}-${name.toLowerCase()}-${w}x${h}.png`)
        await page.screenshot({ path: file })
        report.push({ look, page: name, size: `${w}x${h}`, ...checks })
        if (name === 'Wallpapers' || name === 'Settings') {
          await page.evaluate((top) => { const m = document.querySelector('main'); if (m) m.scrollTop = top }, name === 'Wallpapers' ? 640 : 100000)
          await page.waitForTimeout(700)
          await page.screenshot({ path: path.join(out, `${look}-${name.toLowerCase()}-scrolled-${w}x${h}.png`) })
        }
      }
      await ctx.close()
    }
  }
} finally { await browser.close(); await server.close(); await engine.stop(); fs.rmSync(tmp, { recursive: true, force: true }) }
for (const r of report) console.log(r.size, r.look, r.page, r.pageScroll ? 'PAGE-SCROLL' : '', r.tiles ? `tiles=${r.tiles}` : '', r.bad.join(' | '))
