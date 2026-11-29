import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import { LiveryEngine } from '../../engine/core.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const html = fs.readFileSync(path.join(here, 'fixtures', 'chatlike.html'));

async function port() { const s = net.createServer(); await new Promise((r) => s.listen(0, '127.0.0.1', r)); const p = s.address().port; await new Promise((r) => s.close(r)); return p; }

test('real CDP: takeover, one runtime and one panel, spring panel, wallpaper-only updates, clean removal', { timeout: 90000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livery-runtime-'));
  // Strict Trusted Types, like ChatGPT and Claude.
  const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html', 'Content-Security-Policy': "require-trusted-types-for 'script'" }); res.end(html); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const debugPort = await port();
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: [`--remote-debugging-port=${debugPort}`] });
  const engine = new LiveryEngine({ dataDir: tmp, log: { info() {}, warn() {}, error() {} } });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 860 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const url = `http://127.0.0.1:${server.address().port}/`;
    await page.goto(url);
    // A leftover v1 node must be removed, and an old panel host must not survive next to ours.
    await page.evaluate(() => { const d = document.createElement('div'); d.id = ['prism', 'deck'].join('') + '-orb'; document.body.appendChild(d); });
    const target = (await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()).find((t) => t.url.startsWith(url));
    target.platformId = 'chatgpt';
    engine.applyPatch({ themeId: 'smoke', wallpaper: 'builtin:b-night', backdrop: true });
    await engine.hosts.attach({ port: debugPort }, target);
    await page.waitForFunction(() => window.__LIVERY__?.status().takeover?.marked?.clear > 0, null, { timeout: 15000 });

    const st = await page.evaluate(() => window.__LIVERY__.status());
    assert.equal(st.runtimes, 1, 'exactly one panel host');
    assert.deepEqual(Object.keys(st.takeover.regions).sort(), ['composer', 'content', 'header', 'nav', 'search']);
    assert.ok(st.takeover.tokens >= 8, 'app tokens are re-declared');
    assert.equal(await page.locator(`[id^="${['prism', 'deck'].join('')}-"]`).count(), 0, 'v1 leftovers removed');
    assert.equal(await page.locator('pre').getAttribute('data-livery-keep'), 'code', 'code keeps a readable backing');
    assert.equal(await page.locator('[role=menu]').getAttribute('data-livery-keep'), 'menu');
    assert.equal(await page.locator('.side .top').getAttribute('data-livery-clear'), '', 'opaque wrappers are cleared');
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(engine.hosts.list()[0].surfaces?.nav, 1, 'Runtime.bindingCalled reaches the engine');

    // Opaque leftovers: none over 1% of the viewport outside regions and preserved surfaces.
    const offenders = await page.evaluate(() => {
      const area = innerWidth * innerHeight, bad = []
      for (const el of document.body.querySelectorAll('*')) {
        if (el.closest('[data-livery-keep], [data-livery-region="nav"], [data-livery-region="composer"], [data-livery-region="search"], [id^=livery-], pre, code, img, svg')) continue
        const cs = getComputedStyle(el), m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor), p = m ? m[1].split(/[ ,/]+/) : []
        const a = !m ? 0 : p.length > 3 ? +p[3] : 1
        const r = el.getBoundingClientRect()
        if ((a > 0.15 || (cs.backgroundImage !== 'none' && !cs.backgroundImage.includes('url('))) && (r.width * r.height) / area > 0.01) bad.push(el.className || el.tagName)
      }
      return bad
    });
    assert.deepEqual(offenders, []);

    // Panel: spring open/close; toggles queue instead of dropping.
    const panel = () => page.evaluate(() => window.__LIVERY__.status().panel);
    await page.evaluate(() => window.__LIVERY__.togglePanel());
    await page.waitForTimeout(400);
    assert.equal((await panel()).open, true);
    for (let i = 0; i < 6; i++) { await page.evaluate(() => window.__LIVERY__.togglePanel()); await page.waitForTimeout(280); }
    assert.equal((await panel()).open, true, 'an even number of toggles returns to open');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    assert.equal((await panel()).open, false);
    await page.evaluate(() => { window.__LIVERY__.togglePanel(); setTimeout(() => window.__LIVERY__.togglePanel(), 60) });
    await page.waitForTimeout(800);
    assert.equal((await panel()).open, false, 'a close during opening is queued');

    // Wallpaper switch and sliders send only the wallpaper part (no applyUpdate, no re-injection).
    await page.evaluate(() => { const api = window.__LIVERY__; window.__calls = { update: 0, wall: 0 }; const u = api.applyUpdate, w = api.applyWall; api.applyUpdate = (...a) => { window.__calls.update++; return u(...a) }; api.applyWall = (...a) => { window.__calls.wall++; return w(...a) } });
    engine.applyPatch({ wallpaper: 'builtin:b-gold' });
    await page.waitForFunction(() => window.__calls.wall > 0, null, { timeout: 10000 });
    engine.applyPatch({ dim: 40 });
    await page.waitForTimeout(800);
    const calls = await page.evaluate(() => window.__calls);
    assert.equal(calls.update, 0, 'no full update for wallpaper or slider changes');
    assert.ok(calls.wall >= 2);
    await page.waitForFunction(() => String(window.__LIVERY__.status().wall.key).includes('b-gold'), null, { timeout: 20000 });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#livery-wallpaper .lv-media').count(), 1, 'the old layer is removed after the cross-fade');

    // Reload: the early-document bootstrap themes the page again.
    await page.reload();
    await page.waitForFunction(() => window.__LIVERY__?.status().takeover?.regions?.nav === 1, null, { timeout: 15000 });
    assert.equal((await page.evaluate(() => window.__LIVERY__.status())).error, null);

    // Pausing the app removes everything; resuming restores it.
    engine.applyPatch({ perApp: { chatgpt: { enabled: false } } });
    await page.waitForFunction(() => !document.documentElement.hasAttribute('data-livery'));
    assert.equal(await page.locator('[data-livery-clear], [data-livery-region], [data-livery-keep]').count(), 0);
    engine.applyPatch({ perApp: { chatgpt: { enabled: true } } });
    await page.waitForFunction(() => !!document.getElementById('livery-panel-host'));

    await engine.hosts.removeAll();
    assert.equal(await page.locator('[id^="livery-"]').count(), 0);
    assert.equal(await page.locator('[data-livery-clear], [data-livery-region]').count(), 0);
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)', 'the app is restored exactly, no reload');
    assert.deepEqual(errors, []);
  } finally {
    await engine.stop({ removeInjected: true });
    await browser.close();
    await new Promise((r) => server.close(r));
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
