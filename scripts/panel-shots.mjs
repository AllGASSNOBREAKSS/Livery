/**
 * Captures the corner panel on the fixture page: genie poses, both tabs, every App look, and the
 * frame times of 20 rapid open/close cycles (including reversals mid-flight).
 * Usage: node scripts/panel-shots.mjs --out <dir>
 */
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { LiveryEngine } from '../engine/core.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const out = path.resolve(arg('out', path.join(os.tmpdir(), 'livery-panel')));
fs.mkdirSync(out, { recursive: true });
async function freePort() { const s = net.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise((r) => s.close(r)); return p; }

const html = fs.readFileSync(path.join(root, 'runtime', 'test', 'fixtures', 'chatlike.html'));
const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const debugPort = await freePort();
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: [`--remote-debugging-port=${debugPort}`] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-ps-'));
// Reuse the installed Livery's thumbnail index (read-only copy) so Wallpaper Engine thumbnails exist.
try { const src = path.join(process.env.APPDATA || '', 'Livery', 'cache', 'we', 'meta.json'); fs.mkdirSync(path.join(tmp, 'cache', 'we'), { recursive: true }); fs.copyFileSync(src, path.join(tmp, 'cache', 'we', 'meta.json')); } catch { /* fresh thumbnails */ }
const engine = new LiveryEngine({ dataDir: tmp, log: { info() {}, warn() {}, error() {} } });
await engine.scanWe(true);
const report = {};
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.goto(url);
  const target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((t) => t.url.startsWith(url));
  target.platformId = 'chatgpt';
  engine.applyPatch({ themeId: 'anime', wallpaper: 'builtin:b-night', backdrop: true });
  await engine.hosts.attach({ port: debugPort }, target);
  await page.waitForFunction(() => window.__LIVERY__?.status().panel?.mounted, null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  for (const look of ['paddock', 'cockpit', 'swatch']) {
    engine.applyPatch({ settings: { look } });
    await page.waitForTimeout(900);
    for (const p of [0.25, 0.6, 1]) {
      await page.evaluate((v) => window.__LIVERY__.pose(v), p);
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(out, `${look}-pose-${p}.png`), clip: { x: 1000, y: 260, width: 400, height: 600 } });
    }
    await page.evaluate(() => window.__LIVERY__.pose(0));
  }
  // Genie frames for the README animation (open, hold, close).
  if (process.argv.includes('--gif')) {
    const dir = path.join(out, 'gif'); fs.mkdirSync(dir, { recursive: true });
    const steps = [...Array(25).keys()].map((i) => i / 24);
    const seq = [...steps, ...Array(10).fill(1), ...steps.slice().reverse(), ...Array(6).fill(0)];
    for (const [i, p] of seq.entries()) { await page.evaluate((v) => window.__LIVERY__.pose(v), p); await page.waitForTimeout(p === 1 ? 220 : 60); await page.screenshot({ path: path.join(dir, String(i).padStart(3, '0') + '.png'), clip: { x: 900, y: 160, width: 500, height: 700 } }) }
  }
  // Wallpaper tab with the real Wallpaper Engine library.
  await page.evaluate(() => { window.__LIVERY__.pose(0); window.__LIVERY__.togglePanel(); window.__LIVERY__.panelTab('wallpaper') });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(out, 'wallpaper-tab.png'), clip: { x: 1000, y: 260, width: 400, height: 600 } });
  report.backgrounds = engine.backgroundList().length;
  const firstKeys = engine.backgroundList().slice(0, 16).map((b) => b.thumb);
  report.thumbsLoaded = await page.evaluate((keys) => keys.filter((k) => window.__LIVERY__.hasBlob(k)).length, firstKeys);
  report.firstKeys = firstKeys.slice(0, 3);
  // Scroll the wallpaper grid like a user and capture what renders further down.
  for (const [i, dy] of [[1, 600], [2, 3000], [3, 9000]]) { await page.mouse.move(1180, 560); await page.mouse.wheel(0, dy); await page.waitForTimeout(1800); await page.screenshot({ path: path.join(out, 'wallpaper-scroll-' + i + '.png'), clip: { x: 1000, y: 260, width: 400, height: 600 } }) }
  await page.evaluate(() => { window.__LIVERY__.panelTab('theme'); window.__LIVERY__.togglePanel() });
  await page.waitForTimeout(800);
  // Rapid open/close, including reversals mid-flight; collect frame intervals.
  engine.applyPatch({ settings: { look: 'paddock' } });
  await page.waitForTimeout(600);
  const frames = [];
  for (let i = 0; i < 20; i++) {
    await page.evaluate(() => window.__LIVERY__.togglePanel());
    await page.waitForTimeout(i % 3 === 2 ? 180 : 620);
    frames.push(...(await page.evaluate(() => window.__LIVERY__.status().panel.frames)));
  }
  await page.waitForTimeout(700);
  const sorted = [...frames].sort((a, b) => a - b);
  report.frames = { count: frames.length, p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted[sorted.length - 1], over16_7: frames.filter((f) => f > 16.7).length };
  report.errors = errors;
  fs.writeFileSync(path.join(out, 'panel-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
} finally {
  await engine.stop({ removeInjected: true });
  await browser.close();
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
}
