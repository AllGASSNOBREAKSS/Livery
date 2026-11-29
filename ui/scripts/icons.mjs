// Builds Livery's icon files from the real marks (src/components/marks.tsx), so the EXE, installer,
// Start menu and tray icons always match what Studio draws.
//
//   node ui/scripts/icons.mjs            (from the repo root; needs Edge, like the Studio tests)
//
// Writes app/src-tauri/icons/* and copies the set to D:/Livery/logo (or LIVERY_LOGO_DIR) when that folder exists.
// Disc is the brand mark (EXE, installer, Start menu, tray). Bezel and Stripe tray icons are made too,
// for the Cockpit and Swatchbook looks. Frames under 24 px use each mark's simplified tray drawing.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repo = path.resolve(ui, '..')
const req = createRequire(path.join(repo, 'package.json'))
const esbuild = req('esbuild')
const { chromium } = await import(pathToFileURL(path.join(repo, 'node_modules/playwright-core/index.mjs')).href)

const ICONS = path.join(repo, 'app/src-tauri/icons')
const LOGO = process.env.LIVERY_LOGO_DIR || 'D:/Livery/logo'
const PADDOCK = { canvas: '#16171B', ink: '#EFEFEC', hot: '#F5C400' }

// 1. Bundle a renderer for the marks. The bundle sits in ui/node_modules/.cache so React and Motion
//    resolve from ui's own node_modules.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-icons-'))
const cache = path.join(ui, 'node_modules/.cache/livery-icons')
fs.mkdirSync(cache, { recursive: true })
await esbuild.build({
  stdin: {
    contents: [
      'import { renderToStaticMarkup } from "react-dom/server"',
      'import { Mark } from "@/components/marks"',
      'export const svg = (p) => renderToStaticMarkup(<Mark {...p} />)',
    ].join(String.fromCharCode(10)),
    loader: 'tsx', resolveDir: path.join(ui, 'scripts'),
  },
  bundle: true, format: 'esm', platform: 'node', outfile: path.join(cache, 'marks.mjs'), external: ['react', 'react-dom', 'motion'],
  jsx: 'automatic', alias: { '@': path.join(ui, 'src') }, logLevel: 'error',
})
const { svg } = await import(pathToFileURL(path.join(cache, 'marks.mjs')).href)

/** The mark alone on a transparent square. */
const bare = (id, size, ink, opts = {}) => svg({ id, size, ink, hot: PADDOCK.hot, ...opts })

/** The app icon: the mark on a dark rounded plate, so it reads on light and dark backgrounds. */
function plate(id, size) {
  const inner = bare(id, size, PADDOCK.ink).replace(/^<svg([^>]*?) width="[^"]*" height="[^"]*"/, '<svg$1 x="5" y="5" width="54" height="54"')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64"><rect x="0" y="0" width="64" height="64" rx="14" fill="${PADDOCK.canvas}"/>${inner.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')}</svg>`
}

// 2. Rasterise with Edge at the exact pixel size.
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ deviceScaleFactor: 1 })
async function png(markup, size) {
  const doc = markup.includes('xmlns=') ? markup : markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<html><body style="margin:0;background:transparent"><img width="${size}" height="${size}" style="display:block" src="data:image/svg+xml;base64,${Buffer.from(doc).toString('base64')}"></body></html>`)
  await page.locator('img').evaluate((img) => img.decode())
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } })
}

/** ICO container of PNG frames. */
function ico(frames) {
  const head = Buffer.alloc(6 + 16 * frames.length)
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(frames.length, 4)
  let offset = head.length
  frames.forEach(({ size, data }, i) => {
    const o = 6 + 16 * i
    head.writeUInt8(size >= 256 ? 0 : size, o); head.writeUInt8(size >= 256 ? 0 : size, o + 1)
    head.writeUInt8(0, o + 2); head.writeUInt8(0, o + 3); head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6)
    head.writeUInt32LE(data.length, o + 8); head.writeUInt32LE(offset, o + 12)
    offset += data.length
  })
  return Buffer.concat([head, ...frames.map((f) => f.data)])
}

const out = {}
const put = (name, data) => { out[name] = data; fs.writeFileSync(path.join(ICONS, name), data) }
try {
  // App icon (Disc on its plate): ICO frames and the PNGs Tauri bundles.
  const frames = []
  for (const size of [16, 20, 24, 32, 48, 256]) frames.push({ size, data: await png(plate('disc', size), size) })
  put('icon.ico', ico(frames))
  put('32x32.png', await png(plate('disc', 32), 32))
  put('128x128.png', await png(plate('disc', 128), 128))
  put('128x128@2x.png', await png(plate('disc', 256), 256))
  put('icon.png', await png(plate('disc', 512), 512))

  // Tray icons: the bare mark, tray drawing, white ink for dark taskbars and dark ink for light ones.
  // 32 px PNGs (Windows scales them to 16/20/24) keep the names lib.rs already loads for Disc.
  const INK = { white: '#F2F2EF', black: '#121316' }
  for (const id of ['disc', 'bezel', 'stripe']) {
    const prefix = id === 'disc' ? 'tray' : `tray-${id}`
    for (const [tone, ink] of Object.entries(INK)) put(`${prefix}-${tone}.png`, await png(bare(id, 32, ink, { tray: true }), 32))
    if (id !== 'disc') put(`${prefix}.png`, out[`${prefix}-white.png`])
    const trayFrames = []
    for (const size of [16, 20, 24, 32]) trayFrames.push({ size, data: await png(bare(id, size, INK.white, { tray: size <= 32 }), size) })
    put(`${prefix}.ico`, ico(trayFrames))
  }

  // Source SVGs for the logo folder.
  const svgs = {
    'livery-disc-app-icon.svg': plate('disc', 256),
    'livery-disc.svg': bare('disc', 256, PADDOCK.ink), 'livery-disc-tray.svg': bare('disc', 32, '#F2F2EF', { tray: true }),
    'livery-bezel.svg': bare('bezel', 256, '#E6E9E0'), 'livery-bezel-tray.svg': bare('bezel', 32, '#F2F2EF', { tray: true }),
    'livery-stripe.svg': bare('stripe', 256, '#121316'), 'livery-stripe-tray.svg': bare('stripe', 32, '#121316', { tray: true }),
  }
  if (fs.existsSync(LOGO)) {
    for (const [name, data] of Object.entries(out)) fs.writeFileSync(path.join(LOGO, name), data)
    for (const [name, data] of Object.entries(svgs)) fs.writeFileSync(path.join(LOGO, name), data.includes('xmlns=') ? data : data.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'))
    fs.copyFileSync(path.join(ICONS, 'icon.ico'), path.join(LOGO, 'livery.ico'))
    fs.copyFileSync(path.join(ICONS, 'tray.ico'), path.join(LOGO, 'livery-tray.ico'))
    console.log(`copied the set to ${LOGO}`)
  }
  console.log(`wrote ${Object.keys(out).length} icon files`)
} finally {
  await browser.close()
  fs.rmSync(tmp, { recursive: true, force: true })
}
