import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES } from '../../shared/themes.ts';
import { launchPlatformWithCdp } from '../platforms/detector.mjs';
import { PLATFORM_IDS } from '../platforms/registry.mjs';
import { isPathInside } from '../wallpaper/discovery.mjs';
import { getMimeType, MAX_UPLOAD_BYTES, validateUploadFilename } from '../wallpaper/vault.mjs';
import { BUILTIN, VERSION } from '../core.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR_CANDIDATES = [path.resolve(__dirname, '..', '..', 'ui', 'dist'), path.resolve(__dirname, 'ui')];

const ALLOWED_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;
/** Livery's own window, the dev server, the Companion extension, or no Origin at all. */
const ALLOWED_ORIGIN_RE = /^(?:tauri:\/\/localhost|https?:\/\/tauri\.localhost|https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?|chrome-extension:\/\/[a-p]{32}|extension:\/\/[\w-]+)$/i;
const MAX_JSON_BODY = 1024 * 1024;

export function isAllowedHost(h) {
  return typeof h === 'string' && ALLOWED_HOST_RE.test(h.trim());
}

export function isAllowedOrigin(o) {
  if (!o) return true;
  return typeof o === 'string' && ALLOWED_ORIGIN_RE.test(o.trim());
}

function httpError(statusCode, message, code) {
  return Object.assign(new Error(message), { statusCode, code });
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length || !a) return false;
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

function readBody(req, max = MAX_JSON_BODY) {
  return new Promise((resolve, reject) => {
    const cl = Number(req.headers['content-length']);
    if (Number.isFinite(cl) && cl > max) {
      req.resume();
      reject(httpError(413, 'Request payload too large', 'PAYLOAD_TOO_LARGE'));
      return;
    }
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > max) {
        req.destroy();
        reject(httpError(413, 'Request payload too large', 'PAYLOAD_TOO_LARGE'));
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', (e) => reject(httpError(400, e.message, 'STREAM_ERROR')));
  });
}

async function readJson(req) {
  const buf = await readBody(req);
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw httpError(400, 'Invalid JSON body', 'INVALID_JSON');
  }
}

function streamToTemp(req, dir, maxBytes) {
  return new Promise((resolve, reject) => {
    const cl = Number(req.headers['content-length']);
    if (Number.isFinite(cl) && cl > maxBytes) {
      req.resume();
      reject(httpError(413, 'File too large.', 'PAYLOAD_TOO_LARGE'));
      return;
    }
    fs.mkdirSync(dir, { recursive: true });
    const tmp = path.join(dir, `upload-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.part`);
    const ws = fs.createWriteStream(tmp, { flags: 'wx' });
    let total = 0;
    let failed = false;
    const fail = (err) => {
      if (failed) return;
      failed = true;
      req.unpipe?.(ws);
      ws.destroy();
      fs.rm(tmp, { force: true }, () => {});
      reject(err);
    };
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) fail(httpError(413, 'File too large.', 'PAYLOAD_TOO_LARGE'));
    });
    req.on('aborted', () => fail(httpError(400, 'Upload aborted', 'UPLOAD_ABORTED')));
    ws.on('error', (e) => fail(httpError(500, e.message, 'DISK_ERROR')));
    ws.on('finish', () => {
      if (failed) return;
      if (!total) fail(httpError(400, 'Empty upload', 'EMPTY_UPLOAD'));
      else resolve(tmp);
    });
    req.pipe(ws);
  });
}

function parseRange(header, total) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(String(header || '').trim());
  if (!m) return null;
  let start = m[1] === '' ? null : Number(m[1]);
  let end = m[2] === '' ? null : Number(m[2]);
  if (start === null && end === null) return { invalid: true };
  if (start === null) {
    start = Math.max(0, total - end);
    end = total - 1;
  } else end = end === null ? total - 1 : Math.min(end, total - 1);
  if (start > end || start >= total) return { invalid: true };
  return { start, end };
}

export class LiveryServer {
  /**
   * @param {object} o
   * @param {import('../core.mjs').LiveryEngine} o.engine
   * @param {string} [o.token]       per-launch bearer token; auth is off when empty (tests)
   * @param {string} [o.mediaKey]    read-only key for <img src> media URLs
   * @param {string} [o.extensionKey] persistent key the Companion extension pairs with
   * @param {(opts) => void} [o.onShutdown]
   */
  constructor(o) {
    this.engine = o.engine;
    this.token = o.token || '';
    this.mediaKey = o.mediaKey || '';
    this.extensionKey = o.extensionKey || '';
    this.onShutdown = o.onShutdown || null;
    this.sse = new Set();
    this.port = null;
    this.server = null;
    this.engine.on((type, data) => this.broadcast(type, data));
    this.uiDir = UI_DIR_CANDIDATES.find((d) => fs.existsSync(path.join(d, 'index.html'))) || null;
  }

  url() {
    return `http://127.0.0.1:${this.port}`;
  }

  broadcast(event, data = {}) {
    const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.sse) {
      try {
        res.write(msg);
      } catch {
        this.sse.delete(res);
      }
    }
  }

  authed(req, url) {
    if (!this.token) return true;
    const h = String(req.headers.authorization || '');
    const bearer = h.startsWith('Bearer ') ? h.slice(7) : '';
    return safeEqual(bearer, this.token) || safeEqual(url.searchParams.get('token') || '', this.token);
  }

  mediaAuthed(req, url) {
    return this.authed(req, url) || (this.mediaKey && safeEqual(url.searchParams.get('k') || '', this.mediaKey));
  }

  extAuthed(req) {
    return Boolean(this.extensionKey) && safeEqual(String(req.headers['x-livery-ext'] || ''), this.extensionKey);
  }

  cors(req) {
    const o = req.headers.origin;
    return o && isAllowedOrigin(o) ? { 'Access-Control-Allow-Origin': o, Vary: 'Origin' } : {};
  }

  json(req, res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...this.cors(req) });
    res.end(JSON.stringify(data));
  }

  serveFile(req, res, filePath, mime, { cors = '*' } = {}) {
    let st;
    try {
      st = fs.statSync(filePath);
    } catch {
      this.json(req, res, 404, { error: 'Not found' });
      return;
    }
    const total = st.size;
    const etag = `"${total.toString(16)}-${Math.trunc(st.mtimeMs).toString(16)}"`;
    const base = { 'Content-Type': mime || getMimeType(filePath), 'Accept-Ranges': 'bytes', ETag: etag, 'Cache-Control': 'private, max-age=300', 'Access-Control-Allow-Origin': cors };
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, base);
      res.end();
      return;
    }
    const range = req.headers.range ? parseRange(req.headers.range, total) : null;
    if (range?.invalid) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    if (range) {
      res.writeHead(206, { ...base, 'Content-Range': `bytes ${range.start}-${range.end}/${total}`, 'Content-Length': range.end - range.start + 1 });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(filePath, range).pipe(res);
      return;
    }
    res.writeHead(200, { ...base, 'Content-Length': total });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(filePath).pipe(res);
  }

  /** Full snapshot for Studio's first paint. */
  async state() {
    const e = this.engine;
    await e.platforms().catch(() => []);
    return {
      ok: true,
      version: VERSION,
      config: e.config,
      themes: THEMES.length,
      apps: await e.appsView(),
      we: e.we.publicView(),
      uploads: this.uploads(),
      builtin: BUILTIN,
      perf: e.perf(),
      hosts: e.hosts.status(),
      mediaKey: this.mediaKey,
      dataDir: e.paths.dataDir,
      migratedFrom: e.paths.migratedFrom || null,
    };
  }

  uploads() {
    return this.engine.vault.list().filter((v) => v.sourceKind === 'upload' || (!v.sourceKey?.startsWith?.('we-') && !v.workshopId)).map((v) => ({
      id: v.id,
      name: v.title,
      kind: v.kind,
      width: v.width || 0,
      height: v.height || 0,
      sizeBytes: v.sizeBytes || 0,
      value: `vault:${v.id}`,
    }));
  }

  async handle(req, res) {
    if (!isAllowedHost(req.headers.host)) return this.json(req, res, 403, { error: 'Forbidden host' });
    const origin = req.headers.origin;
    if (origin && !isAllowedOrigin(origin)) return this.json(req, res, 403, { error: 'Forbidden origin' });
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...this.cors(req),
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Filename, X-Title, X-Livery-Ext',
        'Access-Control-Max-Age': '600',
      });
      res.end();
      return;
    }
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    const p = url.pathname;
    const m = req.method;
    const e = this.engine;

    // Health is public but says nothing private.
    if (m === 'GET' && p === '/api/health') return this.json(req, res, 200, { ok: true, app: 'livery', version: VERSION, pid: process.pid, port: this.port });

    // Studio UI (only for dev/browser use; the installed app bundles it).
    if (m === 'GET' && !p.startsWith('/api/') && this.uiDir) {
      const rel = p === '/' ? 'index.html' : decodeURIComponent(p.slice(1));
      const file = path.resolve(this.uiDir, rel);
      if (!isPathInside(this.uiDir, file) && file !== path.join(this.uiDir, 'index.html')) return this.json(req, res, 403, { error: 'Forbidden' });
      return this.serveFile(req, res, fs.existsSync(file) ? file : path.join(this.uiDir, 'index.html'), undefined, { cors: '*' });
    }

    // Read-only media for <img>/<video> in Studio.
    if ((m === 'GET' || m === 'HEAD') && p.startsWith('/api/media/')) {
      if (!this.mediaAuthed(req, url)) return this.json(req, res, 401, { error: 'Unauthorized' });
      const key = decodeURIComponent(p.slice('/api/media/'.length));
      const media = await e.resolveMedia(key).catch(() => null);
      if (!media) return this.json(req, res, 404, { error: 'Not found' });
      return this.serveFile(req, res, media.filePath, media.mime);
    }

    // Companion extension (paired key).
    if (p.startsWith('/api/ext/')) return this.handleExt(req, res, url);

    if (!this.authed(req, url)) return this.json(req, res, 401, { error: 'Unauthorized' });

    if (m === 'GET' && p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', ...this.cors(req) });
      res.write(`event: connected\ndata: {"ok":true}\n\n`);
      this.sse.add(res);
      req.on('close', () => this.sse.delete(res));
      return;
    }
    if (m === 'GET' && p === '/api/state') return this.json(req, res, 200, await this.state());
    if (m === 'GET' && p === '/api/config') return this.json(req, res, 200, e.config);
    if ((m === 'PATCH' || m === 'PUT') && p === '/api/config') {
      const patch = await readJson(req);
      if (typeof patch.wallpaper === 'string' && patch.wallpaper.startsWith('we:')) {
        await e.useWallpaper(patch.wallpaper);
        delete patch.wallpaper;
      }
      return this.json(req, res, 200, e.applyPatch(patch));
    }
    if (m === 'POST' && p === '/api/config/reset') {
      e.store.reset();
      e.schedulePush();
      e.emit('config', { source: 'reset' });
      return this.json(req, res, 200, e.config);
    }
    if (m === 'PUT' && p === '/api/custom-css') {
      const body = await readJson(req);
      e.store.writeCustomCss(typeof body.css === 'string' ? body.css : '');
      e.schedulePush();
      return this.json(req, res, 200, { ok: true });
    }

    if (m === 'GET' && p === '/api/platforms') {
      if (url.searchParams.get('force') === '1') await e.platforms({ force: true });
      return this.json(req, res, 200, { ok: true, apps: await e.appsView() });
    }
    if (m === 'POST' && p === '/api/platforms/rescan') {
      await e.platforms({ force: true });
      e.kick(0);
      await Promise.allSettled(e.hosts.list().map((h) => e.hosts.evaluate(h, 'window.__LIVERY__&&window.__LIVERY__.rescan()')));
      return this.json(req, res, 200, { ok: true, apps: await e.appsView() });
    }
    let mm = /^\/api\/platforms\/([a-z0-9-]+)\/(toggle|launch|rescan)$/.exec(p);
    if (m === 'POST' && mm) {
      const [, id, action] = mm;
      if (!PLATFORM_IDS.includes(id)) return this.json(req, res, 404, { error: 'Unknown app' });
      const body = await readJson(req);
      if (action === 'toggle') {
        const enabled = typeof body.enabled === 'boolean' ? body.enabled : !(e.config.perApp?.[id]?.enabled !== false);
        e.applyPatch({ perApp: { [id]: { enabled } } });
        return this.json(req, res, 200, { ok: true, enabled });
      }
      if (action === 'rescan') {
        await Promise.allSettled(e.hosts.list().filter((h) => h.platformId === id).map((h) => e.hosts.evaluate(h, 'window.__LIVERY__&&window.__LIVERY__.rescan()')));
        return this.json(req, res, 200, { ok: true });
      }
      // launch: only ever on an explicit user click with confirm in Studio.
      if (body.confirm !== true) return this.json(req, res, 400, { error: 'Relaunch needs confirmation', code: 'CONFIRM_REQUIRED' });
      const out = await launchPlatformWithCdp(id, { restart: body.restart !== false, webMode: body.webMode === true, dataDir: e.paths.dataDir });
      e.kick(1500);
      e.later(() => e.kick(0), 5000);
      return this.json(req, res, out.ok ? 200 : 400, out);
    }
    mm = /^\/api\/platforms\/([a-z0-9-]+)\/theme$/.exec(p);
    if (m === 'POST' && mm) {
      const body = await readJson(req);
      const themeId = body.themeId === 'global' || !body.themeId ? null : String(body.themeId);
      e.applyPatch({ perApp: { [mm[1]]: { themeId } } });
      return this.json(req, res, 200, { ok: true });
    }

    if (m === 'GET' && p === '/api/we') return this.json(req, res, 200, e.we.publicView());
    if (m === 'POST' && p === '/api/we/connect') return this.json(req, res, 200, await e.connectWe());
    if (m === 'POST' && p === '/api/we/scan') {
      await e.scanWe(true);
      return this.json(req, res, 200, e.we.publicView());
    }
    mm = /^\/api\/we\/([\w.-]+)\/use$/.exec(p);
    if (m === 'POST' && mm) {
      await e.useWallpaper(`we:${mm[1]}`);
      return this.json(req, res, 200, { ok: true, config: e.config });
    }

    if (m === 'GET' && p === '/api/wallpapers') return this.json(req, res, 200, { ok: true, uploads: this.uploads() });
    if (m === 'POST' && p === '/api/wallpapers/upload') {
      const raw = decodeURIComponent(String(req.headers['x-filename'] || ''));
      const v = validateUploadFilename(raw);
      const tmp = await streamToTemp(req, path.join(e.paths.wallpapersDir, '.tmp-uploads'), MAX_UPLOAD_BYTES);
      const ext = path.extname(v.filename);
      const named = `${tmp}${ext}`;
      fs.renameSync(tmp, named);
      const title = req.headers['x-title'] ? decodeURIComponent(String(req.headers['x-title'])) : v.baseTitle;
      const item = await e.acceptUpload(named, v.filename, title);
      if (url.searchParams.get('apply') !== '0') e.applyPatch({ wallpaper: `vault:${item.id}` });
      return this.json(req, res, 201, { ok: true, item, uploads: this.uploads() });
    }
    mm = /^\/api\/wallpapers\/([\w.-]+)$/.exec(p);
    if (m === 'DELETE' && mm) {
      e.vault.remove(mm[1]);
      if (e.config.wallpaper === `vault:${mm[1]}`) e.applyPatch({ wallpaper: 'theme' });
      e.emit('vault', { removed: mm[1] });
      return this.json(req, res, 200, { ok: true, uploads: this.uploads() });
    }

    if (m === 'GET' && p === '/api/perf') return this.json(req, res, 200, e.perf());
    if (m === 'POST' && p === '/api/power') {
      const body = await readJson(req);
      e.setPower(Boolean(body.onBattery));
      return this.json(req, res, 200, { ok: true });
    }
    if (m === 'POST' && p === '/api/panel/toggle') {
      const body = await readJson(req);
      return this.json(req, res, 200, { ok: true, handled: await e.togglePanelInFocusedHost(body.exe) });
    }
    if (m === 'POST' && p === '/api/cdp/sync') {
      e.kick(0);
      const pushed = await e.hosts.pushAll({ force: true });
      return this.json(req, res, 200, { ok: true, pushed });
    }
    if (m === 'POST' && p === '/api/cdp/remove') {
      const removed = await e.hosts.removeAll();
      return this.json(req, res, 200, { ok: true, removed });
    }
    mm = /^\/api\/screenshot\/([a-z0-9-]+)$/.exec(p);
    if (m === 'GET' && mm) {
      const host = e.hosts.list().find((h) => h.platformId === mm[1] && (!url.searchParams.get('title') || h.title.includes(url.searchParams.get('title'))));
      if (!host) return this.json(req, res, 404, { error: 'App not attached' });
      const png = await e.hosts.screenshot(host);
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      res.end(png);
      return;
    }
    mm = /^\/api\/eval\/([a-z0-9-]+)$/.exec(p);
    if (m === 'POST' && mm && process.env.LIVERY_DEV === '1') {
      const body = await readJson(req);
      const out = [];
      for (const h of e.hosts.list().filter((x) => x.platformId === mm[1])) out.push({ title: h.title, value: await e.hosts.evaluate(h, String(body.expression || 'null'), 15000).catch((x) => String(x)) });
      return this.json(req, res, 200, { ok: true, out });
    }
    if (m === 'GET' && p === '/api/extension/key') return this.json(req, res, 200, { ok: true, key: this.extensionKey, port: this.port });
    if (m === 'POST' && p === '/api/shutdown') {
      const body = await readJson(req);
      this.json(req, res, 200, { ok: true });
      setTimeout(() => this.onShutdown?.({ removeInjected: body.removeInjected !== false }), 30);
      return;
    }
    return this.json(req, res, 404, { error: 'Not Found' });
  }

  /** The Companion extension gets the same payloads and media the CDP path gets. */
  async handleExt(req, res, url) {
    const e = this.engine;
    const p = url.pathname;
    if (p === '/api/ext/pair' && req.method === 'POST') {
      // Pairing needs the code Studio shows; it is the extension key itself.
      const body = await readJson(req);
      if (!safeEqual(String(body.code || ''), this.extensionKey)) return this.json(req, res, 401, { error: 'Wrong pairing code' });
      return this.json(req, res, 200, { ok: true });
    }
    if (!this.extAuthed(req)) return this.json(req, res, 401, { error: 'Not paired' });
    if (p === '/api/ext/events' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', ...this.cors(req) });
      res.write('event: connected\ndata: {}\n\n');
      this.sse.add(res);
      req.on('close', () => this.sse.delete(res));
      return;
    }
    const platformId = String(url.searchParams.get('platform') || '');
    if (p === '/api/ext/payload' && req.method === 'GET') {
      const payload = e.payloadFor({ platformId });
      return this.json(req, res, 200, { ok: true, payload, runtimeVersion: e.hosts.runtimeVersion });
    }
    if (p === '/api/ext/runtime' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', ...this.cors(req) });
      res.end(e.runtimeSource());
      return;
    }
    if (p === '/api/ext/media' && req.method === 'GET') {
      const media = await e.resolveMedia(String(url.searchParams.get('key') || '')).catch(() => null);
      if (!media) return this.json(req, res, 404, { error: 'Not found' });
      return this.serveFile(req, res, media.filePath, media.mime, { cors: req.headers.origin || '*' });
    }
    if (p === '/api/ext/message' && req.method === 'POST') {
      const body = await readJson(req);
      const fake = { platformId, key: `ext:${platformId}`, surfaces: null };
      if (body?.msg?.type === 'upload') {
        const response = await e.panelUpload({ ...fake, extension: true }, body.msg);
        return this.json(req, res, 200, { ok: true, response });
      }
      if (body?.msg && typeof body.msg === 'object') e.onHostMessage(fake, body.msg);
      return this.json(req, res, 200, { ok: true });
    }
    return this.json(req, res, 404, { error: 'Not Found' });
  }

  listen(port) {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handle(req, res).catch((err) => {
          const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
          if (!res.headersSent) this.json(req, res, status, { error: err?.message || 'Server error', code: err?.code || 'ERR' });
          else res.end();
        });
      });
      this.server.keepAliveTimeout = 5000;
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        resolve({ port: this.port, url: this.url() });
      });
    });
  }

  /** Tries each port in [from, to]; returns the first that binds. */
  async listenInRange(from = 19430, to = 19439) {
    let last;
    for (let port = from; port <= to; port++) {
      try {
        return await this.listen(port);
      } catch (err) {
        last = err;
        if (err.code !== 'EADDRINUSE' && err.code !== 'EACCES') throw err;
      }
    }
    throw last || new Error('No free port in range');
  }

  async close() {
    for (const res of this.sse) {
      try {
        res.end();
      } catch {
        // Ignore
      }
    }
    this.sse.clear();
    if (!this.server) return;
    this.server.closeAllConnections?.();
    await new Promise((r) => this.server.close(() => r()));
    this.server = null;
  }
}
