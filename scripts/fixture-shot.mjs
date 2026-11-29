/**
 * Renders the takeover on a local fixture page in headless Edge and saves screenshots.
 * Usage: node scripts/fixture-shot.mjs --out <dir> [--themes smoke,comic] [--wall builtin:b-night] [--fixture chatlike]
 * Never touches real apps: the engine is not started, only one fixture page is attached.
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
const out = path.resolve(arg('out', path.join(os.tmpdir(), 'livery-shots')));
const themes = arg('themes', 'smoke,chrome,terminal,blueprint,anime,neon,comic').split(',');
const wall = arg('wall', 'builtin:b-night');
const fixture = arg('fixture', 'chatlike');
fs.mkdirSync(out, { recursive: true });

async function freePort() { const s = net.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise((r) => s.close(r)); return p; }

const html = fs.readFileSync(path.join(root, 'runtime', 'test', 'fixtures', `${fixture}.html`));
const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html); });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const debugPort = Number(arg('port', 0)) || await freePort();
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: [`--remote-debugging-port=${debugPort}`] });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-fx-'));
const engine = new LiveryEngine({ dataDir: tmp, log: { info() {}, warn: console.warn, error: console.error } });
if (wall.startsWith('we:')) await engine.scanWe(true);
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.goto(url);
  const target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((t) => t.url.startsWith(url));
  target.platformId = 'chatgpt';
  await page.screenshot({ path: path.join(out, `${fixture}-before.png`) });
  engine.applyPatch({ wallpaper: wall, backdrop: true });
  await engine.hosts.attach({ port: debugPort }, target);
  for (const id of themes) {
    engine.applyPatch({ themeId: id });
    await engine.hosts.pushAll();
    await page.waitForFunction(() => window.__LIVERY__?.status().takeover?.sweepMs !== undefined || true);
    await page.waitForTimeout(2200);
    const st = await page.evaluate(() => window.__LIVERY__.status());
    await page.screenshot({ path: path.join(out, `${fixture}-${id}.png`) });
    console.log(id, JSON.stringify(st.takeover), st.error || '');
  }
  if (errors.length) console.log('page errors', errors);
  if (process.argv.includes('--hold')) { console.log(`holding on CDP port ${debugPort}`); await new Promise((r) => setTimeout(r, Number(arg('hold-ms', 120000)))); }
} finally {
  await engine.stop({ removeInjected: true });
  await browser.close();
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
}
