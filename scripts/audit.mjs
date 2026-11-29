/**
 * Livery v2.1 audit. Connects to each themed app over CDP (the channel Livery uses) and checks:
 *   opacity   no visible element outside the preserve list has an opaque background over >1% of
 *             the viewport; the wallpaper is visible in the content region
 *   contrast  ≥40 text samples across nav, chat, composer and header, each ≥4.5:1 against the real
 *             pixels behind it (text is hidden for one capture, so the background is measured)
 *   seams     no hard horizontal/vertical line (luminance step >25% over >60% of a region)
 *   composer  no solid black/white inner box in the prompt bar or search boxes
 *
 * Usage:
 *   node scripts/audit.mjs --ports 9333,9444            audit whatever is on those CDP ports
 *   node scripts/audit.mjs --connection conn.json --matrix   every theme × light/dark wallpaper
 *       (conn.json: {"port": <engine port>, "token": "<bearer>"}; never commit it)
 *   --out docs/verify/audit.json   --platforms chatgpt,codex
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const has = (k) => argv.includes(`--${k}`);
const out = path.resolve(opt('out', path.join(root, 'docs', 'verify', 'audit.json')));
const ffmpeg = process.env.LIVERY_FFMPEG || path.join(root, 'app', 'src-tauri', 'resources', 'engine', 'bin', 'ffmpeg.exe');
const THEMES = (opt('themes') || 'smoke,chrome,terminal,blueprint,anime,neon,comic').split(',');
const WALLS = { dark: opt('dark', 'builtin:b-night'), light: opt('light', 'builtin:b-rose') };
const PROCESS = { antigravity: 'Antigravity', chatgpt: 'ChatGPT', codex: 'ChatGPT', deepseek: 'DeepSeek Harness', opencode: 'OpenCode', grok: 'Grok Bot', cursor: 'Cursor', claude: 'msedge' };

/** --activate: restores and focuses the app's window so Chromium does not treat it as hidden. */
function activate(platformId) {
  if (!has('activate') || !PROCESS[platformId]) return;
  const ps = `Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr h);}'; Get-Process -Name '${PROCESS[platformId]}' -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 -and $_.Path -notlike '*npm*' } | ForEach-Object { [W]::ShowWindow($_.MainWindowHandle, 9) | Out-Null; [W]::SetForegroundWindow($_.MainWindowHandle) | Out-Null }`;
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { stdio: 'ignore', timeout: 10000 }); } catch { /* best effort */ }
}
const SUPPORTED = ['antigravity', 'claude', 'chatgpt', 'codex', 'opencode', 'deepseek', 'cursor', 'grok'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ CDP

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP connect failed')); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } };
  const send = (method, params = {}, timeout = 20000) => new Promise((res, rej) => {
    const n = ++id;
    pending.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
    setTimeout(() => { if (pending.delete(n)) rej(new Error(`${method} timed out`)); }, timeout);
  });
  const evaluate = async (fn, arg) => {
    const r = await send('Runtime.evaluate', { expression: `(${fn})(${JSON.stringify(arg ?? null)})`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

/** Screenshot as { w, h, px: Uint8Array rgb } via ffmpeg (no image library needed). */
async function capture(c) {
  const { data } = await c.send('Page.captureScreenshot', { format: 'png', fromSurface: true }, 30000);
  const tmp = path.join(path.dirname(out), `.audit-${process.pid}.png`);
  fs.writeFileSync(tmp, Buffer.from(data, 'base64'));
  const head = Buffer.from(data.slice(0, 64), 'base64');
  const w = head.readUInt32BE(16), h = head.readUInt32BE(20);
  const px = execFileSync(ffmpeg, ['-v', 'error', '-i', tmp, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 256 * 1024 * 1024 });
  fs.rmSync(tmp, { force: true });
  return { w, h, px, png: Buffer.from(data, 'base64') };
}

// ------------------------------------------------------------------ colour

const lin = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// ------------------------------------------------------------------ in-page probes

const PAGE_OPACITY = () => {
  const W = innerWidth, H = innerHeight, area = W * H
  const PRESERVE = '[data-livery-clear=sticky], img, video, canvas, svg, picture, iframe, object, embed, pre, code, .xterm, .monaco-editor, [data-livery-keep], [data-livery-keep] *, [data-livery-region="nav"], [data-livery-region="composer"], [data-livery-region="search"], [role=menu], [role=listbox], [role=dialog], [role=tooltip], [id^=livery-], [id^=livery-] *, [class*=avatar i]'
  const out = []
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1 }
  const path = (el) => { const parts = []; for (let e = el; e && e !== document.body && parts.length < 4; e = e.parentElement) parts.unshift(e.tagName.toLowerCase() + (e.id ? `#${e.id}` : '') + ([...e.classList].slice(0, 2).map((c) => `.${c}`).join(''))); return parts.join(' > ') }
  for (const el of document.body.querySelectorAll('*')) {
    if (el.matches(PRESERVE)) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none' || cs.opacity === '0') continue
    const img = cs.backgroundImage
    const opaque = alpha(cs.backgroundColor) > 0.15 || (img !== 'none' && !img.includes('url('))
    if (!opaque) continue
    const r = el.getBoundingClientRect()
    const vis = Math.max(0, Math.min(r.right, W) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0))
    if (Math.min(r.width, r.height) <= 16 && alpha(cs.backgroundColor) < 0.35) continue
    if (vis / area > 0.01) out.push({ sel: path(el), bg: cs.backgroundColor, img: img === 'none' ? '' : img.slice(0, 60), pct: Math.round((vis / area) * 1000) / 10 })
  }
  const content = document.querySelector('[data-livery-region="content"]')
  const wall = document.getElementById('livery-wallpaper')
  return { offenders: out, wallpaper: Boolean(wall), content: Boolean(content), status: window.__LIVERY__?.status?.() || null }
}

const PAGE_SAMPLES = () => {
  const W = innerWidth, H = innerHeight
  const groups = { nav: [], content: [], composer: [], header: [], search: [], other: [] }
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = (n.nodeValue || '').trim()
    if (!t.length) continue
    const el = n.parentElement
    if (!el || el.closest('pre, code, .xterm, .monaco-editor, [id^=livery-], [data-livery-keep], [aria-hidden=true], script, style, noscript')) continue
    const cs = getComputedStyle(el)
    if (cs.visibility === 'hidden' || cs.display === 'none') continue
    // Effective opacity: text inside a faded-out parent (hover-only timestamps, closing toasts) is not visible.
    let op = 1
    for (let e = el; e && e !== document.body; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity)
    if (op < 0.5) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const r = range.getBoundingClientRect()
    const parts = []
    const v = n.nodeValue
    // Text inside a mask-image fade (truncation) is faded on purpose: sample only its start.
    let masked = false
    for (let e = el; e && e !== document.body; e = e.parentElement) if (getComputedStyle(e).maskImage !== 'none') { masked = true; break }
    if (v.trim().length > 14 && !masked) { for (const [a, b] of [[0, 6], [Math.floor(v.length / 2) - 3, Math.floor(v.length / 2) + 3], [v.length - 6, v.length]]) { const rr = document.createRange(); rr.setStart(n, Math.max(0, a)); rr.setEnd(n, Math.min(v.length, b)); const q = rr.getBoundingClientRect(); if (q.width >= 6 && q.height >= 8) parts.push(q) } }
    if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) continue
    // The element actually on top at the text's centre must be this text's element (not covered).
    const top = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2)
    if (!top || !(top === el || el.contains(top))) continue
    const region = el.closest('[data-livery-region]')?.getAttribute('data-livery-region') || 'other'
    for (const q of parts.length ? parts : [r]) if (q.bottom > 0 && q.top < H && q.right > 0 && q.left < W) groups[region].push({ text: t.slice(0, 40), color: cs.color, region, rect: { x: Math.max(0, q.left), y: Math.max(0, q.top), w: Math.min(q.width, W - q.left), h: Math.min(q.height, H - q.top) } })
  }
  const out = []
  // Spread: every region contributes; at most 40 per region.
  for (const list of Object.values(groups)) { const step = Math.max(1, Math.floor(list.length / 40)); for (let i = 0; i < list.length && out.filter((s) => s.region === list[0].region).length < 40; i += step) out.push(list[i]) }
  const regions = {}
  for (const el of document.querySelectorAll('[data-livery-region]')) { const r = el.getBoundingClientRect(); regions[el.getAttribute('data-livery-region')] ||= { x: r.left, y: r.top, w: r.width, h: r.height } }
  const boxes = []
  for (const el of document.querySelectorAll('[data-livery-region=composer], [data-livery-region=search], [data-livery-keep], button, input, [role=button], [aria-selected=true], [aria-current]:not([aria-current=false]), [data-state=active]')) { const r = el.getBoundingClientRect(); if (r.width && r.height && r.width < W * 0.9) boxes.push({ x: r.left - 28, y: r.top - 28, w: r.width + 56, h: r.height + 56 }) }
  regions.boxes = boxes
  const available = Object.values(groups).reduce((n, l) => n + l.length, 0)
  return { samples: out, available, regions, dpr: devicePixelRatio, W, H }
}

const PAGE_HIDE_TEXT = (on) => {
  let s = document.getElementById('livery-audit-hide')
  if (on && !s) { s = document.createElement('style'); s.id = 'livery-audit-hide'; s.textContent = '*, *::before, *::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; } svg { visibility: hidden !important; } [id^=livery-panel] { display: none !important; }'; (document.head || document.documentElement).appendChild(s) }
  if (!on) s?.remove()
  return true
}

const PAGE_COMPOSER = () => {
  const out = []
  const alpha = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return c === 'transparent' ? 0 : 1; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? parseFloat(p[3]) : 1 }
  for (const box of document.querySelectorAll('[data-livery-region="composer"], [data-livery-region="search"]')) {
    const br = box.getBoundingClientRect(), area = br.width * br.height
    for (const el of box.querySelectorAll('*')) {
      if (el.matches('button, [role=button], img, svg, video, canvas, [data-livery-keep], [data-livery-keep] *')) continue
      const cs = getComputedStyle(el)
      if (alpha(cs.backgroundColor) <= 0.5) continue
      const r = el.getBoundingClientRect()
      if (r.width * r.height > area * 0.2) out.push({ region: box.getAttribute('data-livery-region'), sel: el.tagName.toLowerCase() + [...el.classList].slice(0, 2).map((c) => `.${c}`).join(''), bg: cs.backgroundColor })
    }
  }
  return out
}

// ------------------------------------------------------------------ checks

function rgbAt(img, x, y) { const i = (y * img.w + x) * 3; return [img.px[i], img.px[i + 1], img.px[i + 2]]; }

function contrastCheck(img, { samples, dpr }) {
  const res = [];
  for (const s of samples) {
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(s.color);
    if (!m) continue;
    const fg = L(+m[1], +m[2], +m[3]);
    const x0 = Math.floor(s.rect.x * dpr), y0 = Math.floor(s.rect.y * dpr), x1 = Math.min(img.w - 1, Math.ceil((s.rect.x + s.rect.w) * dpr)), y1 = Math.min(img.h - 1, Math.ceil((s.rect.y + s.rect.h) * dpr));
    const rs = [];
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const [r, g, b] = rgbAt(img, x, y); rs.push(ratio(fg, L(r, g, b))); }
    if (!rs.length) continue;
    rs.sort((a, b) => a - b);
    const worst = rs[Math.floor(rs.length * 0.05)];
    res.push({ region: s.region, text: s.text, ratio: Math.round(worst * 100) / 100, pass: worst >= 4.5 });
  }
  return res;
}

function seamCheck(img, regions, dpr) {
  const seams = [];
  const scan = (name, r, horizontal) => {
    if (!r || r.w < 40 || r.h < 40) return;
    const x0 = Math.ceil(r.x * dpr) + 6, x1 = Math.floor((r.x + r.w) * dpr) - 6, y0 = Math.ceil(r.y * dpr) + 6, y1 = Math.floor((r.y + r.h) * dpr) - 6;
    const [a0, a1, b0, b1] = horizontal ? [y0, y1, x0, x1] : [x0, x1, y0, y1];
    for (let a = a0 + 1; a < a1; a++) {
      let hits = 0, n = 0;
      for (let b = b0; b < b1; b += 2) {
        const p = horizontal ? rgbAt(img, b, a) : rgbAt(img, a, b), q = horizontal ? rgbAt(img, b, a - 1) : rgbAt(img, a - 1, b);
        if (Math.abs(L(...p) - L(...q)) > 0.25) hits++;
        n++;
      }
      const lineAt = a / dpr
      if (horizontal && regions.boxes?.some((b) => lineAt >= b.y && lineAt <= b.y + b.h && b.x <= r.x + r.w * 0.6 && b.x + b.w >= r.x + r.w * 0.4)) continue
      if (!horizontal && regions.boxes?.some((b) => lineAt >= b.x && lineAt <= b.x + b.w && b.y <= r.y + r.h * 0.6 && b.y + b.h >= r.y + r.h * 0.4)) continue
      if (n && hits / n > 0.6) seams.push({ region: name, at: Math.round(a / dpr), direction: horizontal ? 'horizontal' : 'vertical', span: Math.round((hits / n) * 100) });
    }
  };
  scan('nav', regions.nav, true);
  scan('nav', regions.nav, false);
  scan('content', regions.content, true);
  scan('content', regions.content, false);
  return seams;
}

function solidCheck(img, regions, dpr) {
  const bad = [];
  for (const name of ['composer', 'search']) {
    const r = regions[name];
    if (!r) continue;
    let dark = 0, light = 0, n = 0;
    for (let y = Math.ceil(r.y * dpr) + 4; y < (r.y + r.h) * dpr - 4; y += 3) for (let x = Math.ceil(r.x * dpr) + 4; x < (r.x + r.w) * dpr - 4; x += 3) {
      const l = L(...rgbAt(img, x, y));
      if (l < 0.002) dark++;
      if (l > 0.97) light++;
      n++;
    }
    if (n && (dark / n > 0.6 || light / n > 0.6)) bad.push({ region: name, solid: dark > light ? 'black' : 'white', pct: Math.round((Math.max(dark, light) / n) * 100) });
  }
  return bad;
}

async function auditTarget(t, size) {
  const c = await cdp(t.webSocketDebuggerUrl);
  try {
    if (size) { await c.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 0, mobile: false }); await wait(1800); }
    await c.send('Page.bringToFront').catch(() => {});
    await wait(Number(opt('settle', 2500)));
    const opacity = await c.evaluate(PAGE_OPACITY);
    const sampled = await c.evaluate(PAGE_SAMPLES);
    const composerDom = await c.evaluate(PAGE_COMPOSER);
    await c.evaluate(PAGE_HIDE_TEXT, true);
    await wait(250);
    let img;
    try { img = await capture(c); } finally { await c.evaluate(PAGE_HIDE_TEXT, false); }
    const contrast = contrastCheck(img, sampled);
    const seams = seamCheck(img, sampled.regions, sampled.dpr);
    const solid = solidCheck(img, sampled.regions, sampled.dpr);
    const shot = await capture(c);
    return {
      opacity: { offenders: opacity.offenders, wallpaper: opacity.wallpaper, content: opacity.content, pass: opacity.offenders.length === 0 && opacity.wallpaper },
      contrast: { samples: contrast.length, available: sampled.available, failures: contrast.filter((s) => !s.pass), min: Math.min(...contrast.map((s) => s.ratio)), pass: (contrast.length >= 40 || contrast.length >= sampled.available) && contrast.length > 0 && contrast.every((s) => s.pass), enough: contrast.length >= 40 || contrast.length >= sampled.available },
      seams: { found: seams.slice(0, 10), pass: seams.length === 0 },
      composer: { innerBoxes: composerDom, solid, pass: composerDom.length === 0 && solid.length === 0 },
      status: opacity.status,
      png: shot.png,
    };
  } finally {
    if (size) await c.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
    c.close();
  }
}

// ------------------------------------------------------------------ targets

async function targetsOn(port) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(4000) })).json();
  return list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && !/^devtools:|^chrome-extension:|127\.0\.0\.1:1943\d/.test(t.url));
}

async function main() {
  let conn = null;
  const api = async (route, method = 'GET', body) => {
    const r = await fetch(`http://127.0.0.1:${conn.port}${route}`, { method, headers: { Authorization: `Bearer ${conn.token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error(`${route}: ${r.status}`);
    return r.json();
  };
  let hosts = [];
  if (opt('connection')) {
    conn = JSON.parse(fs.readFileSync(opt('connection'), 'utf8'));
    const st = await api('/api/state');
    hosts = (st.hosts?.hosts || []).map((h) => ({ platformId: h.platformId, port: h.port, targetId: String(h.key || '').split(':').slice(1).join(':') }));
  }
  for (const p of String(opt('ports', '')).split(',').filter(Boolean)) for (const t of await targetsOn(p)) hosts.push({ platformId: opt('platform', 'unknown'), port: Number(p), targetId: t.id });
  const only = opt('platforms') ? opt('platforms').split(',') : null;
  if (only) hosts = hosts.filter((h) => only.includes(h.platformId));
  const report = { at: new Date().toISOString(), installed: [], missing: [], runs: [] };
  report.installed = [...new Set(hosts.map((h) => h.platformId))];
  report.missing = SUPPORTED.filter((id) => !report.installed.includes(id));
  const SIZES = opt('sizes') ? opt('sizes').split(',').map((s) => s.split('x').map(Number)) : [null];
  const base = has('matrix') && conn ? THEMES.flatMap((th) => Object.entries(WALLS).map(([kind, wp]) => ({ theme: th, wall: kind, wp }))) : [{ theme: 'current', wall: 'current' }];
  const matrix = base.flatMap((m) => SIZES.map((size) => ({ ...m, size })));
  const shots = path.join(path.dirname(out), 'shots');
  fs.mkdirSync(shots, { recursive: true });
  for (const m of matrix) {
    if (m.wp && (m.size === SIZES[0])) { await api('/api/config', 'PATCH', { themeId: m.theme, wallpaper: m.wp, backdrop: true }); await wait(Number(opt('switch', 2600))); }
    for (const h of hosts) {
      let targets = [];
      try { targets = await targetsOn(h.port); } catch { report.runs.push({ platform: h.platformId, theme: m.theme, wall: m.wall, error: 'app not reachable (closed?)' }); continue; }
      const t = targets.find((x) => x.id === h.targetId) || targets[0];
      if (!t) continue;
      activate(h.platformId);
      try {
        let r;
        try { r = await auditTarget(t, m.size); } catch (e) { if (!/timed out/.test(e.message)) throw e; activate(h.platformId); await wait(4000); r = await auditTarget(t, m.size); }
        const name = `${h.platformId}-${m.theme}-${m.wall}${m.size ? `-${m.size.join('x')}` : ''}.png`;
        fs.writeFileSync(path.join(shots, name), r.png);
        delete r.png;
        report.runs.push({ platform: h.platformId, theme: m.theme, wall: m.wall, size: m.size, screenshot: `shots/${name}`, ...r });
        const flag = (x) => (x ? 'pass' : 'FAIL');
        console.log(`${h.platformId.padEnd(12)} ${m.theme.padEnd(9)} ${m.wall.padEnd(7)} ${m.size ? m.size.join('x').padEnd(10) : ''}opacity ${flag(r.opacity.pass)} (${r.opacity.offenders.length})  contrast ${flag(r.contrast.pass)} (${r.contrast.samples} samples, min ${r.contrast.min})  seams ${flag(r.seams.pass)} (${r.seams.found.length})  composer ${flag(r.composer.pass)}`);
      } catch (e) {
        report.runs.push({ platform: h.platformId, theme: m.theme, wall: m.wall, error: e.message });
        console.log(`${h.platformId} ${m.theme} ${m.wall} ERROR ${e.message}`);
      }
    }
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`not running / not attached: ${report.missing.join(', ') || 'none'}`);
  console.log(`report: ${out}`);
  const failed = report.runs.some((r) => r.error || !r.opacity?.pass || !r.contrast?.pass || !r.seams?.pass || !r.composer?.pass);
  process.exitCode = failed ? 1 : 0;
}

await main();
