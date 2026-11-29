/**
 * Recon dump for an app page over CDP: screenshot, every CSS custom property with its computed value,
 * the top 6 DOM levels (tag, classes, data-component/slot, rect, background, colour, z-index, position)
 * and Livery's region/sweep marks if the runtime is present.
 * Usage: node scripts/recon.mjs --port <cdp port> --out <dir> --name <label> [--url-match <substring>]
 */
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const port = opt('port');
const out = path.resolve(opt('out', 'recon'));
const name = opt('name', 'page');
fs.mkdirSync(out, { recursive: true });

const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const t = list.find((x) => x.type === 'page' && (!opt('url-match') || x.url.includes(opt('url-match'))) && !x.url.startsWith('devtools:'));
if (!t) throw new Error('no page target');
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0;
const pending = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.j(new Error(m.error.message)) : p.r(m.result); } };
const send = (method, params = {}) => new Promise((r, j) => { const n = ++id; pending.set(n, { r, j }); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (pending.delete(n)) j(new Error(`${method} timed out`)); }, 30000); });
const evaluate = async (fn) => { const r = await send('Runtime.evaluate', { expression: `(${fn})()`, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; };

const DUMP = () => {
  const cs = getComputedStyle(document.documentElement)
  const tokens = {}
  for (const s of [...document.styleSheets]) { try { for (const r of s.cssRules) { const st = r.style; if (!st) continue; for (let i = 0; i < st.length; i++) if (st[i].startsWith('--')) tokens[st[i]] = cs.getPropertyValue(st[i]).trim() } } catch { /* cross-origin */ } }
  const node = (el, depth) => {
    const c = getComputedStyle(el), r = el.getBoundingClientRect()
    const o = { tag: el.tagName.toLowerCase(), cls: (el.getAttribute('class') || '').slice(0, 120), comp: el.getAttribute('data-component') || el.getAttribute('data-slot') || undefined, rect: [r.x, r.y, r.width, r.height].map(Math.round), bg: c.backgroundColor, img: c.backgroundImage === 'none' ? undefined : c.backgroundImage.slice(0, 80), color: c.color, z: c.zIndex, pos: c.position, livery: [...el.attributes].filter((a) => a.name.startsWith('data-livery')).map((a) => `${a.name}=${a.value}`).join(' ') || undefined }
    if (depth < 6) o.kids = [...el.children].filter((k) => !k.id?.startsWith('livery')).slice(0, 30).map((k) => node(k, depth + 1))
    return o
  }
  return { url: location.href, title: document.title, size: [innerWidth, innerHeight], tokens, layout: node(document.body, 0), livery: window.__LIVERY__?.status?.() || null }
}

const dump = await evaluate(DUMP);
const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(shot.data, 'base64'));
fs.writeFileSync(path.join(out, `${name}-tokens.json`), JSON.stringify(dump.tokens, null, 1));
fs.writeFileSync(path.join(out, `${name}-layout.json`), JSON.stringify({ url: dump.url, title: dump.title, size: dump.size, layout: dump.layout, livery: dump.livery }, null, 1));
console.log(`${name}: ${Object.keys(dump.tokens).length} tokens, saved to ${out}`);
ws.close();
