/**
 * Measures how long a wallpaper switch takes to show in each attached app: time from the config
 * PATCH to the new layer being on screen (thumbnail first, then the full file).
 * Usage: node scripts/switch-latency.mjs --connection conn.json --walls we:123,builtin:b-gold,...
 */
import fs from 'node:fs';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const conn = JSON.parse(fs.readFileSync(opt('connection'), 'utf8'));
const walls = opt('walls', 'builtin:b-gold,builtin:b-night').split(',');
const api = async (route, method = 'GET', body) => (await fetch(`http://127.0.0.1:${conn.port}${route}`, { method, headers: { Authorization: `Bearer ${conn.token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })).json();

async function session(port, id) {
  const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const t = list.find((x) => x.id === id) || list.find((x) => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0;
  const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result); wait.delete(m.id); };
  const ev = (expression) => new Promise((r) => { const k = ++n; wait.set(k, (x) => r(x?.result?.value)); ws.send(JSON.stringify({ id: k, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); });
  return { ev, close: () => ws.close() };
}

const st = await api('/api/state');
const hosts = st.hosts.hosts;
const sessions = await Promise.all(hosts.map(async (h) => ({ h, s: await session(h.port, String(h.key).split(':').slice(1).join(':')) })));
const results = [];
for (const wp of walls) {
  const t0 = performance.now();
  await api('/api/config', 'PATCH', { wallpaper: wp, backdrop: true });
  const first = new Map(), full = new Map();
  while (performance.now() - t0 < 8000 && full.size < sessions.length) {
    for (const { h, s } of sessions) {
      if (full.has(h.platformId)) continue;
      const w = await s.ev('JSON.stringify(window.__LIVERY__ && window.__LIVERY__.status().wall)');
      const key = JSON.parse(w || '{}').key || '';
      const id = wp.split(':').slice(1).join(':');
      if (key && !first.has(h.platformId) && (key.includes(id) || key.startsWith('thumb:'))) first.set(h.platformId, Math.round(performance.now() - t0));
      if (key.includes(id) && !key.startsWith('thumb:')) full.set(h.platformId, Math.round(performance.now() - t0));
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  for (const { h } of sessions) results.push({ wallpaper: wp, app: h.platformId, firstVisibleMs: first.get(h.platformId) ?? null, fullMs: full.get(h.platformId) ?? null });
}
for (const { s } of sessions) s.close();
console.table(results);
if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(results, null, 2));
