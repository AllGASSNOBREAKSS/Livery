import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  disableAutostart,
  enableAutostart,
  getAutostartStatus,
} from '../autostart/windows-autostart.mjs';
import { detectAllPlatforms, launchPlatformWithCdp } from '../platforms/detector.mjs';
import { PLATFORM_IDS } from '../platforms/registry.mjs';
import * as themeCompiler from '../themes/compiler.mjs';
import { listPresets } from '../themes/presets.mjs';
import {
  isDesktopWallpaperActiveId,
  resolveDesktopWallpaper,
  toPublicDesktopWallpaperMeta,
} from '../wallpaper/desktop-wallpaper.mjs';
import { isPathInside, scanWallpaperEngineLibrary } from '../wallpaper/discovery.mjs';
import {
  VIDEO_PROFILES,
  analyzeVaultWallpapers,
  detectHardwareProfile,
  invalidateProbeCacheForPath,
  resolveVideoProfile,
} from '../wallpaper/resource-advisor.mjs';
import { MAX_UPLOAD_BYTES, getMimeType, validateUploadFilename } from '../wallpaper/vault.mjs';
import { findFfmpegPath, generateThumbnailFile } from '../wallpaper/video-optimizer.mjs';
import { fetchWorkshopMetadata, parseWorkshopInput } from '../wallpaper/workshop-lookup.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const STUDIO_DIR = path.join(REPO_ROOT, 'studio');
const ASSETS_DIR = path.join(REPO_ROOT, 'assets');
const EXTENSION_DIR = path.join(REPO_ROOT, 'extension');

const ALLOWED_HOST_RE = /^(?:localhost|127\.0\.0\.1)(?::\d{1,5})?$/i;
const ALLOWED_ORIGIN_RE =
  /^(?:https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?|chrome-extension:\/\/.*|moz-extension:\/\/.*|edge-extension:\/\/.*|app:\/\/.*|vscode-file:\/\/.*|file:\/\/.*|null)$/i;

const MAX_JSON_BODY = 1024 * 1024;
export const MAX_MEDIA_UPLOAD_BODY = MAX_UPLOAD_BYTES;
const MAX_HOT_MEDIA_CACHE_BYTES = 20 * 1024 * 1024;

function createHttpError(statusCode, message, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  return err;
}

export function isAllowedHost(hostHeader) {
  if (!hostHeader || typeof hostHeader !== 'string') return false;
  return ALLOWED_HOST_RE.test(hostHeader.trim());
}

export function isAllowedOrigin(originHeader) {
  if (!originHeader) return true;
  if (typeof originHeader !== 'string') return false;
  return ALLOWED_ORIGIN_RE.test(originHeader.trim());
}

function sendJson(res, status, data, origin, extraHeaders = {}) {
  const body = JSON.stringify(data);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  };
  if (origin && isAllowedOrigin(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else {
    headers['Access-Control-Allow-Origin'] = '*';
  }
  res.writeHead(status, headers);
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(text);
}

function readBodyBuffer(req, maxBytes = MAX_JSON_BODY) {
  return new Promise((resolve, reject) => {
    const rawCl = req.headers['content-length'];
    if (rawCl !== undefined) {
      const cl = Number(rawCl);
      if (Number.isFinite(cl) && cl > maxBytes) {
        req.pause();
        reject(createHttpError(413, 'Request payload too large', 'PAYLOAD_TOO_LARGE'));
        return;
      }
    }
    const chunks = [];
    let total = 0;
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      req.pause();
      reject(err);
    };
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        fail(createHttpError(413, 'Request payload too large', 'PAYLOAD_TOO_LARGE'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('aborted', () => fail(createHttpError(400, 'Request aborted', 'UPLOAD_ABORTED')));
    req.on('error', (err) => fail(createHttpError(400, err.message || 'Stream error', 'STREAM_ERROR')));
  });
}

async function readJsonBody(req) {
  const buf = await readBodyBuffer(req, MAX_JSON_BODY);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw createHttpError(400, 'Invalid JSON body', 'INVALID_JSON');
  }
}

function streamRequestToTempFile(req, { tempDir, maxBytes }) {
  return new Promise((resolve, reject) => {
    const rawCl = req.headers['content-length'];
    if (rawCl !== undefined) {
      const cl = Number(rawCl);
      if (Number.isFinite(cl) && cl > maxBytes) {
        req.pause();
        reject(createHttpError(413, 'Upload exceeds 512 MiB maximum size', 'PAYLOAD_TOO_LARGE'));
        return;
      }
      if (Number.isFinite(cl) && cl === 0) {
        reject(createHttpError(400, 'Empty upload payload', 'EMPTY_UPLOAD'));
        return;
      }
    }

    fs.mkdirSync(tempDir, { recursive: true });
    const tempFilePath = path.join(
      tempDir,
      `upload-${process.pid}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.part`
    );
    const writeStream = fs.createWriteStream(tempFilePath, { flags: 'wx' });
    let totalBytes = 0;
    let settled = false;
    let aborted = false;

    const unlinkTemp = () => {
      try {
        if (fs.existsSync(tempFilePath)) fs.rmSync(tempFilePath, { force: true });
      } catch {
        // Ignore
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      aborted = true;
      req.pause();
      try {
        writeStream.destroy();
      } catch {
        // Ignore
      }
      unlinkTemp();
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled || aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        fail(createHttpError(413, 'Upload exceeds 512 MiB maximum size', 'PAYLOAD_TOO_LARGE'));
        return;
      }
      if (!writeStream.write(chunk)) req.pause();
    });

    writeStream.on('drain', () => {
      if (!settled && !aborted) req.resume();
    });

    req.on('end', () => {
      if (settled || aborted) return;
      if (totalBytes === 0) {
        fail(createHttpError(400, 'Empty upload payload', 'EMPTY_UPLOAD'));
        return;
      }
      writeStream.end(() => {
        if (settled || aborted) return;
        settled = true;
        resolve({ tempFilePath, bytesWritten: totalBytes });
      });
    });

    req.on('aborted', () => fail(createHttpError(400, 'Upload aborted', 'UPLOAD_ABORTED')));
    req.on('error', (err) => fail(createHttpError(400, err.message || 'Upload stream error', 'STREAM_ERROR')));
    writeStream.on('error', (err) => fail(createHttpError(500, err.message || 'Disk write error', 'DISK_ERROR')));
  });
}

function parseRangeHeader(rangeHeader, totalSize) {
  if (!rangeHeader || typeof rangeHeader !== 'string') return null;
  const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!m) return { invalid: true };
  let start = m[1] === '' ? null : Number(m[1]);
  let end = m[2] === '' ? null : Number(m[2]);
  if (start === null && end === null) return { invalid: true };
  if (start === null) {
    if (!Number.isInteger(end) || end <= 0) return { invalid: true };
    start = Math.max(0, totalSize - end);
    end = totalSize - 1;
  } else {
    if (!Number.isInteger(start) || start < 0 || start >= totalSize) return { invalid: true };
    end = end === null ? totalSize - 1 : Math.min(end, totalSize - 1);
  }
  if (start > end) return { invalid: true };
  return { invalid: false, start, end };
}

export class PrismServer {
  constructor(options = {}) {
    this.store = options.store;
    this.vault = options.vault;
    this.injector = options.injector || null;
    this.onTriggerCdpBurst = options.onTriggerCdpBurst || null;
    this.onBroadcast = options.onBroadcast || null;
    this.onShutdown = options.onShutdown || null;
    this.onOpenStudio = options.onOpenStudio || null;
    this.defaultSteamRoots = options.defaultSteamRoots || null;
    this.autostartOptions = options.autostartOptions || {};
    this.sseClients = new Set();
    this.port = null;
    this.server = null;
    this.weScanCache = null;
    this.hotMediaCache = null;
    this.compiledCssCache = { key: '', css: '', swarmCss: '' };
  }

  getStudioUrl() {
    const p = this.port || this.store.get().ui.studioPort || 19430;
    return `http://127.0.0.1:${p}`;
  }

  invalidateHotMediaCache() {
    this.hotMediaCache = null;
  }

  warmActiveMediaCache() {
    // Non-blocking best-effort warm
    const cfg = this.store.get();
    if (!cfg.wallpaper.enabled || !cfg.wallpaper.activeId || isDesktopWallpaperActiveId(cfg.wallpaper.activeId)) {
      this.hotMediaCache = null;
      return;
    }
    const wp = this.vault.get(cfg.wallpaper.activeId);
    if (!wp?.mediaRel) return;
    const itemDir = path.join(this.vault.wallpapersDir, wp.id);
    const mediaPath = path.resolve(itemDir, wp.mediaRel);
    if (!isPathInside(itemDir, mediaPath) || !fs.existsSync(mediaPath)) return;
    try {
      const stat = fs.statSync(mediaPath);
      if (stat.size > 0 && stat.size <= MAX_HOT_MEDIA_CACHE_BYTES) {
        const buffer = fs.readFileSync(mediaPath);
        this.hotMediaCache = {
          filePath: mediaPath,
          size: stat.size,
          mtimeMs: Math.trunc(stat.mtimeMs),
          mimeType: getMimeType(mediaPath),
          etag: `"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`,
          buffer,
        };
      }
    } catch {
      // Ignore
    }
  }

  getCompiledStyles() {
    const config = this.store.get();
    const customCss = this.store.getCustomCss();
    const key = `${JSON.stringify(config)}\0${customCss}`;
    if (this.compiledCssCache.key === key) {
      return this.compiledCssCache;
    }
    const css = themeCompiler.compileThemeCss(config, customCss);
    const swarmCss = themeCompiler.compileSwarmCss(config);
    this.compiledCssCache = { key, css, swarmCss };
    return this.compiledCssCache;
  }

  buildRuntimePayload() {
    const config = this.store.get();
    const { css, swarmCss } = this.getCompiledStyles();
    const desktopMeta = toPublicDesktopWallpaperMeta(resolveDesktopWallpaper());
    return {
      config,
      customCss: this.store.getCustomCss(),
      compiledCss: css,
      compiledSwarmCss: swarmCss,
      vault: this.vault.list(),
      presets: listPresets(config.ui.language),
      desktopWallpaper: desktopMeta,
      studioUrl: this.getStudioUrl(),
      extensionDir: EXTENSION_DIR,
      cdpStatus: this.injector ? this.injector.getStatus() : null,
    };
  }

  broadcast(eventName, data = {}) {
    if (typeof this.onBroadcast === 'function') {
      try {
        this.onBroadcast(eventName, data);
      } catch {
        // Ignore
      }
    }
    const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of Array.from(this.sseClients)) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  async syncCdpIfConfigured() {
    if (!this.injector) return null;
    const payload = this.buildRuntimePayload();
    return this.injector.syncAllEndpoints(null, payload, { wallpapersDir: this.vault.wallpapersDir });
  }

  scanWeLibrary({ force = false } = {}) {
    if (!force && this.weScanCache && Date.now() - this.weScanCache.scannedAtMs < 30000) {
      return this.weScanCache;
    }
    const cfg = this.store.get();
    const res = scanWallpaperEngineLibrary({
      autoDiscover: cfg.wallpaperEngine.autoDiscover,
      customPaths: cfg.wallpaperEngine.customPaths,
      defaultSteamRoots: this.defaultSteamRoots || undefined,
    });
    this.weScanCache = { ...res, scannedAtMs: Date.now() };
    return this.weScanCache;
  }

  serveStaticAsset(req, res, filePath) {
    if (!fs.existsSync(filePath)) {
      sendText(res, 404, 'Not Found');
      return;
    }
    const mime = getMimeType(filePath);
    const data = fs.readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  serveMediaFile(req, res, filePath, { mimeOverride = '' } = {}) {
    if (!fs.existsSync(filePath)) {
      sendText(res, 404, 'Media not found');
      return;
    }
    const stat = fs.statSync(filePath);
    const total = stat.size;
    const etag = `"${total.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
    const mime = mimeOverride || getMimeType(filePath);

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
      res.end();
      return;
    }

    const range = parseRangeHeader(req.headers.range, total);
    if (range?.invalid) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}`, 'Access-Control-Allow-Origin': '*' });
      res.end();
      return;
    }

    const baseHeaders = {
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': 'no-cache',
      'Access-Control-Allow-Origin': '*',
    };

    if (range) {
      const len = range.end - range.start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${range.start}-${range.end}/${total}`,
        'Content-Length': len,
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(filePath, { start: range.start, end: range.end }).pipe(res);
      return;
    }

    res.writeHead(200, { ...baseHeaders, 'Content-Length': total });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    if (this.hotMediaCache && this.hotMediaCache.filePath === filePath && this.hotMediaCache.etag === etag) {
      res.end(this.hotMediaCache.buffer);
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }

  async handleRequest(req, res) {
    const origin = req.headers.origin;
    if (!isAllowedHost(req.headers.host)) {
      sendJson(res, 403, { error: 'Forbidden host' }, origin);
      return;
    }
    if (origin && !isAllowedOrigin(origin)) {
      sendJson(res, 403, { error: 'Forbidden origin' }, origin);
      return;
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': origin || '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Filename, X-Title',
        'Access-Control-Max-Age': '600',
      });
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host}`);
    const pathname = reqUrl.pathname;

    try {
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        this.serveStaticAsset(req, res, path.join(STUDIO_DIR, 'index.html'));
        return;
      }
      if (req.method === 'GET' && ['/app.js', '/styles.css', '/i18n.js'].includes(pathname)) {
        this.serveStaticAsset(req, res, path.join(STUDIO_DIR, pathname.slice(1)));
        return;
      }
      if (req.method === 'GET' && pathname.startsWith('/assets/')) {
        const assetPath = path.resolve(ASSETS_DIR, pathname.slice(8));
        if (!isPathInside(ASSETS_DIR, assetPath)) {
          sendText(res, 403, 'Forbidden');
          return;
        }
        this.serveStaticAsset(req, res, assetPath);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(
          res,
          200,
          {
            ok: true,
            app: 'prismdeck',
            version: '2.0.0',
            pid: process.pid,
            port: this.port,
            studioUrl: this.getStudioUrl(),
            extensionDir: EXTENSION_DIR,
            cdpStatus: this.injector ? this.injector.getStatus() : null,
          },
          origin
        );
        return;
      }

      if (req.method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': origin || '*',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, studioUrl: this.getStudioUrl() })}\n\n`);
        this.sseClients.add(res);
        req.on('close', () => this.sseClients.delete(res));
        return;
      }

      if (req.method === 'GET' && pathname === '/api/runtime/payload') {
        sendJson(res, 200, this.buildRuntimePayload(), origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/platforms') {
        const detected = await detectAllPlatforms();
        const enabledMap = this.store.get().platforms || {};
        const platforms = detected.map((p) => ({
          ...p,
          enabled: enabledMap[p.id] !== false,
        }));
        sendJson(res, 200, { ok: true, platforms, extensionDir: EXTENSION_DIR }, origin);
        return;
      }

      const launchMatch = /^\/api\/platforms\/([a-z0-9-]+)\/launch$/.exec(pathname);
      if (req.method === 'POST' && launchMatch) {
        const platId = launchMatch[1];
        if (!PLATFORM_IDS.includes(platId)) {
          sendJson(res, 404, { error: 'Unknown platform' }, origin);
          return;
        }
        const body = await readJsonBody(req);
        const launched = await launchPlatformWithCdp(platId, { restart: body.restart !== false });
        if (launched.ok && typeof this.onTriggerCdpBurst === 'function') {
          this.onTriggerCdpBurst({ durationMs: 6000, reason: `launch-${platId}` });
        }
        sendJson(res, launched.ok ? 200 : 400, launched, origin);
        return;
      }

      const toggleMatch = /^\/api\/platforms\/([a-z0-9-]+)\/toggle$/.exec(pathname);
      if (req.method === 'POST' && toggleMatch) {
        const platId = toggleMatch[1];
        if (!PLATFORM_IDS.includes(platId)) {
          sendJson(res, 404, { error: 'Unknown platform' }, origin);
          return;
        }
        const body = await readJsonBody(req);
        const cur = this.store.get().platforms?.[platId] !== false;
        const nextVal = typeof body.enabled === 'boolean' ? body.enabled : !cur;
        this.store.update({ platforms: { [platId]: nextVal } });
        await this.syncCdpIfConfigured().catch(() => {});
        this.broadcast('config-updated', { platformId: platId, enabled: nextVal });
        sendJson(res, 200, this.buildRuntimePayload(), origin);
        return;
      }

      if ((req.method === 'PATCH' || req.method === 'PUT') && pathname === '/api/config') {
        const patch = await readJsonBody(req);
        this.store.update(patch);
        this.warmActiveMediaCache();
        await this.syncCdpIfConfigured().catch(() => {});
        const payload = this.buildRuntimePayload();
        this.broadcast('config-updated', { config: payload.config });
        sendJson(res, 200, payload, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/config/reset') {
        this.store.reset();
        this.invalidateHotMediaCache();
        await this.syncCdpIfConfigured().catch(() => {});
        const payload = this.buildRuntimePayload();
        this.broadcast('config-updated', { config: payload.config });
        sendJson(res, 200, payload, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/config/export') {
        sendJson(res, 200, this.store.exportPayload(), origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/config/import') {
        const body = await readJsonBody(req);
        this.store.importPayload(body);
        this.warmActiveMediaCache();
        await this.syncCdpIfConfigured().catch(() => {});
        const payload = this.buildRuntimePayload();
        this.broadcast('config-updated', { config: payload.config });
        sendJson(res, 200, payload, origin);
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/custom-css') {
        const body = await readJsonBody(req);
        this.store.writeCustomCss(typeof body.css === 'string' ? body.css : '');
        await this.syncCdpIfConfigured().catch(() => {});
        const payload = this.buildRuntimePayload();
        this.broadcast('config-updated', { customCss: true });
        sendJson(res, 200, payload, origin);
        return;
      }

      if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/api/desktop-wallpaper') {
        const resolved = resolveDesktopWallpaper();
        if (!resolved.available || !resolved.filePath) {
          sendJson(res, 404, { error: 'Desktop wallpaper unavailable' }, origin);
          return;
        }
        this.serveMediaFile(req, res, resolved.filePath, { mimeOverride: resolved.mimeType });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/wallpapers') {
        sendJson(res, 200, { ok: true, items: this.vault.list() }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/wallpapers/upload') {
        const rawFilename = decodeURIComponent(String(req.headers['x-filename'] || ''));
        const validated = validateUploadFilename(rawFilename);
        const tempDir = path.join(this.vault.wallpapersDir, '.tmp-uploads');
        const { tempFilePath } = await streamRequestToTempFile(req, {
          tempDir,
          maxBytes: MAX_MEDIA_UPLOAD_BODY,
        });
        const title = req.headers['x-title'] ? decodeURIComponent(String(req.headers['x-title'])) : validated.baseTitle;
        const item = this.vault.installFromUpload({
          filename: validated.filename,
          filePath: tempFilePath,
          title,
          moveFile: true,
        });
        if (item.kind === 'video' && !item.previewRel && findFfmpegPath()) {
          const itemDir = path.join(this.vault.wallpapersDir, item.id);
          const mediaPath = path.join(itemDir, item.mediaRel);
          const thumbPath = path.join(itemDir, 'preview.jpg');
          await generateThumbnailFile(mediaPath, thumbPath).catch(() => {});
          if (fs.existsSync(thumbPath)) {
            item.previewRel = 'preview.jpg';
            this.vault.save();
          }
        }
        const autoApply = reqUrl.searchParams.get('apply') !== '0';
        if (autoApply) {
          this.store.update({ wallpaper: { enabled: true, activeId: item.id } });
          this.warmActiveMediaCache();
          await this.syncCdpIfConfigured().catch(() => {});
        }
        this.broadcast('vault-updated', { item });
        sendJson(res, 201, { ok: true, item, payload: this.buildRuntimePayload() }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/wallpapers/install') {
        const body = await readJsonBody(req);
        let item;
        if (body.sourcePath || body.folderPath) {
          item = this.vault.installFromWallpaperEngine(body);
        } else {
          throw createHttpError(400, 'Missing sourcePath', 'INVALID_INPUT');
        }
        if (body.activate !== false) {
          this.store.update({ wallpaper: { enabled: true, activeId: item.id } });
          this.warmActiveMediaCache();
          await this.syncCdpIfConfigured().catch(() => {});
        }
        this.broadcast('vault-updated', { item });
        sendJson(res, 201, { ok: true, item, payload: this.buildRuntimePayload() }, origin);
        return;
      }

      const wpMediaMatch = /^\/api\/wallpapers\/([a-zA-Z0-9._-]+)\/media$/.exec(pathname);
      if ((req.method === 'GET' || req.method === 'HEAD') && wpMediaMatch) {
        const item = this.vault.get(wpMediaMatch[1]);
        if (!item) {
          sendJson(res, 404, { error: 'Wallpaper not found' }, origin);
          return;
        }
        const rel = reqUrl.searchParams.get('thumb') === '1' && item.previewRel ? item.previewRel : item.mediaRel || item.previewRel;
        if (!rel) {
          sendJson(res, 404, { error: 'Media file missing' }, origin);
          return;
        }
        const itemDir = path.join(this.vault.wallpapersDir, item.id);
        const target = path.resolve(itemDir, rel);
        if (!isPathInside(itemDir, target)) {
          sendJson(res, 403, { error: 'Forbidden path' }, origin);
          return;
        }
        this.serveMediaFile(req, res, target);
        return;
      }

      const wpDelMatch = /^\/api\/wallpapers\/([a-zA-Z0-9._-]+)$/.exec(pathname);
      if (req.method === 'DELETE' && wpDelMatch) {
        const id = wpDelMatch[1];
        this.vault.remove(id);
        if (this.store.get().wallpaper.activeId === id) {
          this.store.update({ wallpaper: { activeId: '__desktop__' } });
          this.invalidateHotMediaCache();
          await this.syncCdpIfConfigured().catch(() => {});
        }
        this.broadcast('vault-updated', { removedId: id });
        sendJson(res, 200, { ok: true, payload: this.buildRuntimePayload() }, origin);
        return;
      }

      const wpConvMatch = /^\/api\/wallpapers\/([a-zA-Z0-9._-]+)\/convert-video$/.exec(pathname);
      if (req.method === 'POST' && wpConvMatch) {
        const body = await readJsonBody(req);
        const profile = resolveVideoProfile(body.profile || 'balanced-1080p30');
        const updated = await this.vault.optimizeVideoForEco(wpConvMatch[1], { profile });
        invalidateProbeCacheForPath(path.join(this.vault.wallpapersDir, wpConvMatch[1], updated.mediaRel));
        this.warmActiveMediaCache();
        await this.syncCdpIfConfigured().catch(() => {});
        this.broadcast('vault-updated', { item: updated });
        sendJson(res, 200, { ok: true, item: updated, profiles: VIDEO_PROFILES }, origin);
        return;
      }

      if ((req.method === 'GET' || req.method === 'POST') && pathname === '/api/we/scan') {
        const force = req.method === 'POST' || reqUrl.searchParams.get('force') === '1';
        sendJson(res, 200, this.scanWeLibrary({ force }), origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/we/lookup') {
        const body = await readJsonBody(req);
        const parsed = parseWorkshopInput(body.input || body.workshopId || '');
        const meta = await fetchWorkshopMetadata(parsed.workshopId);
        sendJson(res, 200, { ok: true, ...meta }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/advisor') {
        const hw = detectHardwareProfile();
        const report = analyzeVaultWallpapers(this.vault.list(), this.vault.wallpapersDir, hw, this.store.get());
        sendJson(res, 200, { ok: true, hardware: hw, report }, origin);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/autostart') {
        const status = await getAutostartStatus(this.autostartOptions);
        sendJson(res, 200, status, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/autostart/enable') {
        const body = await readJsonBody(req);
        const status = await enableAutostart({ ...this.autostartOptions, patchShortcuts: body.patchShortcuts !== false });
        this.store.update({ ui: { launchOnStartup: true } });
        sendJson(res, 200, status, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/autostart/disable') {
        const status = await disableAutostart(this.autostartOptions);
        this.store.update({ ui: { launchOnStartup: false } });
        sendJson(res, 200, status, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/cdp/sync') {
        const status = await this.syncCdpIfConfigured();
        sendJson(res, 200, { ok: true, cdpStatus: status }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/cdp/burst') {
        const body = await readJsonBody(req);
        if (typeof this.onTriggerCdpBurst === 'function') {
          this.onTriggerCdpBurst(body);
        }
        sendJson(res, 200, { ok: true, triggered: true }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/cdp/remove') {
        const removed = this.injector ? await this.injector.removeFromAllEndpoints() : 0;
        sendJson(res, 200, { ok: true, removed }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/studio/open') {
        if (typeof this.onOpenStudio === 'function') {
          const out = await this.onOpenStudio(this.getStudioUrl());
          sendJson(res, 200, { ok: true, ...out }, origin);
          return;
        }
        sendJson(res, 200, { ok: true, studioUrl: this.getStudioUrl() }, origin);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/daemon/shutdown') {
        const body = await readJsonBody(req);
        sendJson(res, 200, { ok: true, shuttingDown: true }, origin);
        setTimeout(() => {
          this.onShutdown?.({ removeInjected: Boolean(body.removeInjected) });
        }, 40);
        return;
      }

      sendJson(res, 404, { error: 'Not Found' }, origin);
    } catch (err) {
      const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
      sendJson(res, status, { error: err?.message || 'Internal Server Error', code: err?.code || 'ERR' }, origin);
    }
  }

  listen(port = 19430) {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res).catch((err) => {
          if (!res.headersSent) {
            sendJson(res, 500, { error: err?.message || 'Server error' }, req.headers.origin);
          }
        });
      });
      this.server.on('error', reject);
      this.server.listen(port, '127.0.0.1', () => {
        const addr = this.server.address();
        this.port = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ port: this.port, url: this.getStudioUrl() });
      });
    });
  }

  async close() {
    this.invalidateHotMediaCache();
    for (const res of Array.from(this.sseClients)) {
      try {
        res.end();
      } catch {
        // Ignore
      }
    }
    this.sseClients.clear();
    if (!this.server) return;
    await new Promise((resolve) => this.server.close(() => resolve()));
    this.server = null;
  }
}
