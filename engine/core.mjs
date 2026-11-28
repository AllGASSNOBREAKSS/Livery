import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONTS, THEMES } from '../shared/themes.ts';
import { HostManager } from './cdp/hosts.mjs';
import { discoverAllCdpEndpoints, watchAllDevToolsActivePorts, watchCdpTargets } from './cdp/transport.mjs';
import { isAppEnabled, mergeConfigPatch, themeDefaultsPatch } from './config/schema.mjs';
import { ConfigStore } from './config/store.mjs';
import { detectAllPlatforms } from './platforms/detector.mjs';
import { PLATFORM_DEFINITIONS } from './platforms/registry.mjs';
import { averageWallColor, compileSwarmCss, compileThemeCss, parseColor, ROLES_VERSION, themeById } from './themes/compiler.mjs';
import { PLATFORM_HINTS } from './themes/hints.mjs';
import { resolveDesktopWallpaper } from './wallpaper/desktop-wallpaper.mjs';
import { averageColor, checkWallpaperSize, probeMedia, readImageSize, renderImage, renderThumb, renderVideo } from './wallpaper/render.mjs';
import { createWorkshopWatcher, getMimeType, WallpaperVault } from './wallpaper/vault.mjs';
import { WeLibrary } from './wallpaper/we.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const VERSION = '2.0.0';

/** Where bundled resources live: next to engine.cjs when packaged, the Tauri resources dir in dev. */
export function resolveResourcesDir() {
  if (process.env.LIVERY_RESOURCES && fs.existsSync(process.env.LIVERY_RESOURCES)) return process.env.LIVERY_RESOURCES;
  const packaged = path.join(__dirname, 'runtime', 'livery-runtime.js');
  if (fs.existsSync(packaged)) return __dirname;
  return path.resolve(__dirname, '..', 'app', 'src-tauri', 'resources', 'engine');
}

export const BUILTIN = Object.freeze([
  { id: 'b-gold', name: 'Gold Dust' },
  { id: 'b-ice', name: 'Ice Field' },
  { id: 'b-rose', name: 'Rose Dunes' },
  { id: 'b-night', name: 'Night Rays' },
  { id: 'b-forest', name: 'Canopy' },
  { id: 'b-mono', name: 'Mono Rings' },
]);

const PLATFORM_NAMES = Object.fromEntries(PLATFORM_DEFINITIONS.map((p) => [p.id, p.name]));
const FALLBACK_POLL_ATTACHED_MS = 15000;
const FALLBACK_POLL_IDLE_MS = 30000;

function fontFamily(css) {
  const m = /"([^"]+)"/.exec(css || '');
  return m ? m[1] : '';
}

function badgeFor(w, h, kind) {
  if (w >= 7680) return '8K';
  if (w >= 5120) return '5K';
  if (w >= 3840) return '4K';
  if (kind === 'scene') return 'SCENE';
  if (w >= 2560) return 'QHD';
  return w ? `${h}p` : '';
}

export class LiveryEngine {
  constructor(options = {}) {
    this.log = options.log || console;
    this.store = new ConfigStore({ dataDir: options.dataDir });
    this.store.load();
    this.paths = this.store.paths;
    this.res = options.resourcesDir || resolveResourcesDir();
    this.runtimePath = path.join(this.res, 'runtime', 'livery-runtime.js');
    this.renderDir = path.join(this.paths.cacheDir, 'render');
    this.thumbDir = path.join(this.paths.cacheDir, 'thumbs');
    this.vault = new WallpaperVault(this.paths.wallpapersDir);
    this.vault.load();
    this.we = new WeLibrary({ cacheDir: this.paths.cacheDir, getSettings: () => this.store.get().settings, log: this.log });
    this.power = { onBattery: false };
    this.degraded = new Set();
    this.screen = { w: 2560, h: 1440 };
    this.colors = new Map();
    this.platformCache = { at: 0, list: [] };
    this.listeners = new Set();
    this.uploads = new Map();
    this.stopped = false;
    this.timers = new Set();
    this._runtime = { sig: '', src: '' };
    this.hosts = new HostManager({
      runtimeSource: () => this.runtimeSource(),
      payloadFor: (host) => this.payloadFor(host),
      resolveMedia: (key, host) => this.resolveMedia(key, host),
      onMessage: (host, msg) => this.onHostMessage(host, msg),
      onChange: (kind, host) => this.emit('hosts', { kind, platformId: host.platformId }),
      log: this.log,
    });
    this.hosts.swarmCss = compileSwarmCss(this.store.get());
    this.we.onChange(() => this.emit('we', {}));
  }

  // ---------- events ----------

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(type, data) {
    for (const fn of this.listeners) {
      try {
        fn(type, data);
      } catch {
        // Isolate
      }
    }
  }

  notice(message, kind = 'info') {
    this.emit('notice', { message, kind });
  }

  later(fn, ms) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      if (!this.stopped) fn();
    }, ms);
    t.unref?.();
    this.timers.add(t);
    return t;
  }

  // ---------- runtime source ----------

  runtimeSource() {
    try {
      const st = fs.statSync(this.runtimePath);
      const sig = `${st.size}:${st.mtimeMs}`;
      if (this._runtime.sig !== sig) this._runtime = { sig, src: fs.readFileSync(this.runtimePath, 'utf8') };
    } catch {
      if (!this._runtime.src) this._runtime = { sig: 'missing', src: '/* livery runtime missing */' };
    }
    return this._runtime.src;
  }

  // ---------- config ----------

  get config() {
    return this.store.get();
  }

  /** Applies a validated patch from Studio, the panel or the tray, then pushes once. */
  applyPatch(patch, { source = 'studio' } = {}) {
    let p = patch && typeof patch === 'object' ? { ...patch } : {};
    if (typeof p.themeId === 'string' && p.themeId !== this.config.themeId && !p.keepLook) {
      const d = themeDefaultsPatch(p.themeId);
      p = { ...d, ...p, tweaks: { ...(d.tweaks || {}), ...(p.tweaks || {}) } };
    }
    delete p.keepLook;
    const before = JSON.stringify(this.config);
    const next = this.store.update(p);
    if (JSON.stringify(next) === before) return next;
    this.hosts.swarmCss = compileSwarmCss(next);
    this.schedulePush();
    if (this.targetWatchers && (p.perApp || Object.hasOwn(p, 'enabled'))) this.kick(0);
    this.emit('config', { source });
    return next;
  }

  schedulePush() {
    if (this._pushTimer) return;
    this._pushTimer = this.later(async () => {
      this._pushTimer = null;
      await this.hosts.pushAll().catch(() => 0);
    }, 0);
  }

  // ---------- payloads ----------

  wallFor(look) {
    const wp = look.wallpaper;
    const theme = themeById(look.themeId);
    const themeWall = { kind: 'theme', rgb: averageWallColor(theme.wall) };
    if (!wp || wp === 'theme' || wp.startsWith('dither:')) return themeWall;
    const size = `${this.screen.w}x${this.screen.h}`;
    const battery = this.power.onBattery && this.config.settings.batterySaver;
    if (wp === 'desktop') {
      const d = resolveDesktopWallpaper();
      if (!d?.available || !d.filePath) return themeWall;
      const key = `wp:desktop:${d.versionKey || 'v'}:${size}`;
      return { kind: 'image', key, mime: 'image/jpeg', rgb: this.colorOf(d.filePath, themeWall.rgb) };
    }
    if (wp.startsWith('builtin:')) {
      const id = wp.slice(8);
      const file = path.join(this.res, 'builtin', `${id}.jpg`);
      if (!fs.existsSync(file)) return themeWall;
      return { kind: 'image', key: `wp:builtin:${id}:${size}`, mime: 'image/jpeg', rgb: this.colorOf(file, themeWall.rgb) };
    }
    const item = this.vaultItemFor(wp);
    if (!item) return themeWall;
    const media = path.join(this.vault.wallpapersDir, item.id, item.mediaRel || item.previewRel || '');
    if (!fs.existsSync(media)) return themeWall;
    if (item.kind === 'video') {
      if (battery || !this.config.motion) {
        const poster = item.previewRel ? path.join(this.vault.wallpapersDir, item.id, item.previewRel) : '';
        if (poster && fs.existsSync(poster)) return { kind: 'image', key: `wp:poster:${item.id}:${size}`, mime: 'image/jpeg', rgb: this.colorOf(poster, themeWall.rgb) };
        return themeWall;
      }
      return { kind: 'video', key: `wp:video:${item.id}:${this.screen.h}`, mime: 'video/mp4', rgb: this.colorOf(media, themeWall.rgb) };
    }
    return { kind: 'image', key: `wp:vault:${item.id}:${size}`, mime: 'image/jpeg', rgb: this.colorOf(media, themeWall.rgb) };
  }

  vaultItemFor(wp) {
    if (wp.startsWith('vault:')) return this.vault.get(wp.slice(6));
    if (wp.startsWith('we:')) {
      const id = wp.slice(3);
      const we = this.we.get(id);
      const key = we?._raw?.sourceKey;
      return (key && this.vault.findBySourceKey(key)) || this.vault.items.find((i) => i.workshopId === id) || null;
    }
    return null;
  }

  colorOf(file, fallback) {
    if (this.colors.has(file)) return this.colors.get(file) || fallback;
    this.colors.set(file, null);
    averageColor(file).then((rgb) => {
      if (!rgb) return;
      this.colors.set(file, rgb);
      this.schedulePush();
    });
    return fallback;
  }

  payloadFor(host) {
    const cfg = this.config;
    const platformId = host.platformId || '';
    if (!isAppEnabled(cfg, platformId)) return null;
    const ctx = { degraded: this.degraded.has(platformId), onBattery: this.power.onBattery, batterySaver: cfg.settings.batterySaver };
    const { css, hash, look } = compileThemeCss(cfg, platformId, this.store.getCustomCss(), ctx);
    const wall = this.wallFor({ ...look, themeId: look.themeId, wallpaper: look.wallpaper });
    const fonts = [];
    const fam = fontFamily(look.fontCss);
    if (fam) fonts.push({ family: fam, key: `font:${look.fontId}` });
    return {
      enabled: true,
      platformId,
      css,
      cssHash: hash,
      hints: PLATFORM_HINTS[platformId] || {},
      smart: cfg.smart,
      rolesVersion: ROLES_VERSION,
      wall,
      dim: look.dim / 100,
      effects: look.effects,
      motion: cfg.motion,
      fullMotion: cfg.settings.fullMotion,
      pauseHidden: cfg.settings.pauseHidden,
      blur: look.blur,
      textRgb: parseColor(look.theme.text) || [255, 255, 255],
      fonts,
      orb: cfg.orb,
      panel: this.panelState(platformId, look),
    };
  }

  panelState(platformId, look) {
    const cfg = this.config;
    const apps = this.appsSummary();
    return {
      appId: platformId,
      appName: PLATFORM_NAMES[platformId] || platformId,
      themeId: look?.themeId || cfg.themeId,
      glass: cfg.glass,
      blur: cfg.blur,
      dim: cfg.dim,
      wallpaper: cfg.wallpaper,
      smart: cfg.smart,
      tweaks: cfg.tweaks,
      apps,
      backgrounds: this.backgroundList(),
      weImported: (this.we.result?.items || []).filter((i) => i.ok).length,
      version: VERSION,
    };
  }

  /** Every background the panel and Studio can pick, with thumbnail blob keys. */
  backgroundList() {
    const out = [];
    const showLow = this.config.settings.showLowRes;
    for (const it of this.we.result?.items || []) {
      if (!it.ok || (it.lowRes && !showLow)) continue;
      out.push({ id: `we:${it.id}`, label: it.title, thumb: it.thumb ? `thumb:we:${it.id}` : undefined, badge: badgeFor(it.width, it.height, it.kind), group: 'we' });
    }
    for (const v of this.vault.items) {
      if (v.sourceKind && v.sourceKind !== 'upload' && v.sourceKey) continue;
      if (v.sourceKey && /^we-/.test(v.sourceKey)) continue;
      out.push({ id: `vault:${v.id}`, label: v.title || v.id, thumb: `thumb:vault:${v.id}`, badge: badgeFor(v.width || 0, v.height || 0, v.kind), group: 'upload' });
    }
    for (const b of BUILTIN) out.push({ id: `builtin:${b.id}`, label: b.name, thumb: `thumb:builtin:${b.id}`, group: 'builtin' });
    return out;
  }

  // ---------- media ----------

  async resolveMedia(key) {
    const parts = key.split(':');
    const [kind, a, b] = parts;
    const [w, h] = String(parts[parts.length - 1] || '').split('x').map(Number);
    const size = { width: w || this.screen.w, height: h || this.screen.h };
    if (kind === 'logo' && /^[a-z0-9-]+$/.test(a)) {
      const file = path.join(this.res, 'logos', `${a}.svg`);
      return fs.existsSync(file) ? { filePath: file, mime: 'image/svg+xml' } : null;
    }
    if (kind === 'font') {
      const file = path.join(this.res, 'fonts', `${a}.woff2`);
      return fs.existsSync(file) ? { filePath: file, mime: 'font/woff2' } : null;
    }
    if (kind === 'thumb') {
      const file = await this.thumbFile(a, parts.slice(2).join(':'));
      return file ? { filePath: file, mime: 'image/jpeg' } : null;
    }
    if (kind !== 'wp') return null;
    let src = '';
    let blur = 0;
    if (a === 'desktop') {
      const d = resolveDesktopWallpaper();
      src = d?.filePath || '';
      blur = 24;
    } else if (a === 'builtin') {
      src = path.join(this.res, 'builtin', `${b}.jpg`);
    } else if (a === 'vault' || a === 'poster' || a === 'video') {
      const item = this.vault.get(b);
      if (!item) return null;
      const rel = a === 'poster' ? item.previewRel : item.mediaRel || item.previewRel;
      src = path.join(this.vault.wallpapersDir, item.id, rel || '');
      if (a === 'video') {
        const out = await renderVideo(src, this.renderDir, { height: Number(parts[3]) || this.screen.h });
        return out ? { filePath: out, mime: 'video/mp4' } : fs.existsSync(src) ? { filePath: src, mime: getMimeType(src) } : null;
      }
    }
    if (!src || !fs.existsSync(src)) return null;
    const out = await renderImage(src, this.renderDir, { ...size, blur });
    if (out) return { filePath: out, mime: 'image/jpeg' };
    return { filePath: src, mime: getMimeType(src) };
  }

  async thumbFile(group, id) {
    if (group === 'we') {
      const it = this.we.get(id);
      return it?.thumb && fs.existsSync(it.thumb) ? it.thumb : null;
    }
    if (group === 'builtin') {
      const src = path.join(this.res, 'builtin', `${id}.jpg`);
      return fs.existsSync(src) ? renderThumb(src, this.thumbDir) : null;
    }
    if (group === 'vault') {
      const item = this.vault.get(id);
      if (!item) return null;
      const rel = item.previewRel || item.mediaRel;
      const src = path.join(this.vault.wallpapersDir, item.id, rel || '');
      return fs.existsSync(src) ? renderThumb(src, this.thumbDir) : null;
    }
    return null;
  }

  // ---------- uploads (Studio and panel share these rules) ----------

  /** Validates a finished upload by real pixel size, then stores it in the vault. */
  async acceptUpload(tempPath, filename, title) {
    const ext = path.extname(filename).toLowerCase();
    const isVideo = ['.mp4', '.webm', '.mov', '.mkv', '.m4v'].includes(ext);
    let size = null;
    if (isVideo) {
      const p = await probeMedia(tempPath);
      size = p ? { width: p.width, height: p.height } : null;
    } else {
      size = readImageSize(tempPath);
      if (!size && ext === '.avif') {
        const p = await probeMedia(tempPath);
        size = p ? { width: p.width, height: p.height } : null;
      }
    }
    const check = checkWallpaperSize(size?.width || 0, size?.height || 0);
    if (!check.ok) {
      try {
        fs.rmSync(tempPath, { force: true });
      } catch {
        // Ignore
      }
      const err = new Error(check.message);
      err.statusCode = 422;
      err.code = 'WALLPAPER_REJECTED';
      throw err;
    }
    const item = this.vault.installFromUpload({ filename, filePath: tempPath, title, moveFile: true });
    const rec = this.vault.get(item.id);
    if (rec) {
      rec.width = check.width;
      rec.height = check.height;
      rec.sourceKind = 'upload';
      if (isVideo) {
        const thumb = await renderThumb(path.join(this.vault.wallpapersDir, rec.id, rec.mediaRel), path.join(this.vault.wallpapersDir, rec.id), 960).catch(() => null);
        if (thumb) {
          const dest = path.join(this.vault.wallpapersDir, rec.id, 'preview.jpg');
          try {
            fs.renameSync(thumb, dest);
            rec.previewRel = 'preview.jpg';
          } catch {
            // Ignore
          }
        }
        void renderVideo(path.join(this.vault.wallpapersDir, rec.id, rec.mediaRel), this.renderDir, { height: this.screen.h });
      }
      this.vault.save();
    }
    this.emit('vault', { id: item.id });
    this.schedulePush();
    return this.vault.enrichItem(this.vault.get(item.id));
  }

  /** Imports a Wallpaper Engine item into the vault (extracting scenes) and returns its vault id. */
  async importWe(id) {
    const it = this.we.get(id);
    if (!it?.ok || !it._raw) throw Object.assign(new Error(it?.why || 'This wallpaper cannot be imported.'), { statusCode: 400 });
    const existing = this.vault.findBySourceKey(it._raw.sourceKey);
    if (existing) return existing;
    await new Promise((r) => setImmediate(r));
    const item = this.vault.installFromWallpaperEngine(it._raw);
    const rec = this.vault.get(item.id);
    if (rec) {
      rec.workshopId = it.workshopId || '';
      rec.width = rec.width || it.width;
      rec.height = rec.height || it.height;
      this.vault.save();
    }
    this.emit('vault', { id: item.id });
    return item;
  }

  async useWallpaper(value) {
    if (value.startsWith('we:')) await this.importWe(value.slice(3));
    return this.applyPatch({ wallpaper: value });
  }

  // ---------- host messages (the corner panel) ----------

  onHostMessage(host, msg) {
    switch (msg.type) {
      case 'hello':
        if (msg.screen?.w && msg.screen?.h) {
          const w = Math.round(msg.screen.w * (msg.screen.dpr || 1));
          const h = Math.round(msg.screen.h * (msg.screen.dpr || 1));
          if (w * h > this.screen.w * this.screen.h || !this._screenSeen) {
            this._screenSeen = true;
            const next = { w: Math.min(7680, Math.max(1280, w)), h: Math.min(4320, Math.max(720, h)) };
            if (next.w !== this.screen.w || next.h !== this.screen.h) {
              this.screen = next;
              this.schedulePush();
            }
          }
        }
        break;
      case 'surfaces':
        this.emit('surfaces', { platformId: host.platformId, counts: msg.counts, blur: msg.blur });
        break;
      case 'perf':
        if (msg.perf?.degraded && !this.degraded.has(host.platformId)) {
          this.degraded.add(host.platformId);
          this.notice(`Livery lowered effects in ${PLATFORM_NAMES[host.platformId] || host.platformId} to keep it smooth`);
          void this.hosts.push(host).catch(() => {});
        }
        this.emit('perf', { platformId: host.platformId });
        break;
      case 'patch':
        if (msg.patch && typeof msg.patch === 'object') {
          const patch = { ...msg.patch };
          if (patch.app && typeof patch.app === 'object') {
            const { id, enabled } = patch.app;
            if (typeof id === 'string') patch.perApp = { [id]: { enabled: Boolean(enabled) } };
            delete patch.app;
          }
          if (typeof patch.wallpaper === 'string' && patch.wallpaper.startsWith('we:')) {
            this.useWallpaper(patch.wallpaper).catch((e) => this.notice(e.message, 'error'));
            delete patch.wallpaper;
          }
          this.applyPatch(patch, { source: `panel:${host.platformId}` });
        }
        break;
      case 'upload':
        void this.panelUpload(host, msg);
        break;
      case 'open-studio':
        this.emit('open-studio', {});
        break;
      default:
        break;
    }
  }

  /** Chunked upload from the corner panel; same validation as Studio. */
  async panelUpload(host, msg) {
    const { name, seq, data, done } = msg;
    const id = msg.uploadId || msg.id;
    const reply = async (data) => {
      if (host.extension) return data;
      await this.hosts.pushData(host, msg.id, data);
      return data;
    };
    if (typeof id !== 'string' || typeof name !== 'string') return;
    let up = this.uploads.get(id);
    if (!up) {
      const tmp = path.join(this.paths.wallpapersDir, '.tmp-uploads', `panel-${crypto.randomBytes(6).toString('hex')}${path.extname(name).slice(0, 6)}`);
      fs.mkdirSync(path.dirname(tmp), { recursive: true });
      up = { tmp, fd: fs.openSync(tmp, 'w'), bytes: 0, next: 0 };
      this.uploads.set(id, up);
    }
    try {
      if (typeof data === 'string' && seq === up.next) {
        const buf = Buffer.from(data, 'base64');
        up.bytes += buf.length;
        if (up.bytes > 512 * 1024 * 1024) throw Object.assign(new Error('File too large. Max 512 MB.'), { statusCode: 413 });
        fs.writeSync(up.fd, buf);
        up.next++;
      }
      if (!done) {
        return reply({ ok: true });
      }
      fs.closeSync(up.fd);
      this.uploads.delete(id);
      const item = await this.acceptUpload(up.tmp, name, path.basename(name, path.extname(name)));
      this.applyPatch({ wallpaper: `vault:${item.id}` }, { source: `panel:${host.platformId}` });
      return reply({ ok: true, id: item.id, width: item.width, height: item.height });
    } catch (err) {
      try {
        fs.closeSync(up.fd);
      } catch {
        // Ignore
      }
      try {
        fs.rmSync(up.tmp, { force: true });
      } catch {
        // Ignore
      }
      this.uploads.delete(id);
      return reply({ ok: false, error: err.message });
    }
  }

  // ---------- apps ----------

  async platforms({ force = false } = {}) {
    if (!force && Date.now() - this.platformCache.at < 5000) return this.platformCache.list;
    if (this._platformJob) return this._platformJob;
    this._platformJob = detectAllPlatforms()
      .then((list) => {
        this.platformCache = { at: Date.now(), list };
        return list;
      })
      .finally(() => {
        this._platformJob = null;
      });
    return this._platformJob;
  }

  /** Apps with a v2 status: styled | scanning | needs-relaunch | running | installed | not-installed | paused. */
  appsSummary() {
    const cfg = this.config;
    const hosts = this.hosts.list();
    return (this.platformCache.list.length ? this.platformCache.list : PLATFORM_DEFINITIONS).map((p) => {
      const mine = hosts.filter((h) => h.platformId === p.id);
      const surfaces = mine.reduce((n, h) => n + (h.surfaces?.total || 0), 0);
      const enabled = isAppEnabled(cfg, p.id);
      let status = 'not-installed';
      if (!enabled) status = 'paused';
      else if (mine.length) status = surfaces > 0 ? 'styled' : 'scanning';
      else if (p.blocksRemoteDebugFlag && p.installed) status = 'native-only';
      else if (p.running && p.transport !== 'browser-extension') status = 'needs-relaunch';
      else if (p.installed) status = 'installed';
      return { id: p.id, name: p.name, status, surfaces, enabled, installed: Boolean(p.installed), running: Boolean(p.running) };
    });
  }

  async appsView() {
    await this.platforms();
    const cfg = this.config;
    const hosts = this.hosts.list();
    return this.platformCache.list.map((p) => {
      const base = this.appsSummary().find((a) => a.id === p.id);
      const mine = hosts.filter((h) => h.platformId === p.id);
      const roles = {};
      for (const h of mine) for (const [k, v] of Object.entries(h.surfaces || {})) if (k !== 'total') roles[k] = (roles[k] || 0) + v;
      return {
        ...base,
        transport: p.transport,
        via: viaLabel(p, mine),
        theme: cfg.perApp?.[p.id]?.themeId || 'global',
        blocksRemoteDebugFlag: Boolean(p.blocksRemoteDebugFlag),
        webAppUrl: p.webAppUrl || '',
        defaultDebugPort: p.defaultDebugPort || null,
        roles,
        hosts: mine.length,
        degraded: this.degraded.has(p.id),
        perf: mine.map((h) => h.perf).filter(Boolean)[0] || null,
      };
    });
  }

  // ---------- discovery loop ----------

  async start() {
    this.portWatcher = watchAllDevToolsActivePorts(() => this.kick(200));
    this.targetWatchers = new Map();
    void this.platforms({ force: true });
    this.kick(10);
    setImmediate(() => this.scanWe(true));
    this.scheduleDayNight();
    return this;
  }

  async scanWe(force) {
    const res = await this.we.scan({ force }).catch(() => null);
    if (!res) return;
    if (this.config.settings.watchWorkshop && !this.workshopWatcher) {
      const dirs = [...res.workshopDirs, ...res.projectDirs, ...res.installs.map((d) => path.join(d, 'projects'))].filter((d) => fs.existsSync(d));
      if (dirs.length) {
        const before = new Set(res.items.filter((i) => i.ok).map((i) => i.id));
        this.workshopWatcher = createWorkshopWatcher(dirs, async () => {
          const next = await this.we.scan({ force: true }).catch(() => null);
          const added = (next?.items || []).filter((i) => i.ok && !before.has(i.id));
          for (const a of added) before.add(a.id);
          if (added.length) this.notice(`Imported ${added.length === 1 ? `“${added[0].title}”` : `${added.length} wallpapers`} from Wallpaper Engine`);
          this.schedulePush();
        });
      }
    }
    this.schedulePush();
  }

  /** Runs discovery now-ish, then falls back to a slow poll. Target events wake it early. */
  kick(delay = 0) {
    if (this.stopped) return;
    clearTimeout(this.loopTimer);
    this.loopTimer = setTimeout(() => this.loop(), delay);
    this.loopTimer.unref?.();
  }

  async loop() {
    if (this.stopped) return;
    if (this.loopBusy) {
      this.kick(500);
      return;
    }
    this.loopBusy = true;
    try {
      const endpoints = await discoverAllCdpEndpoints();
      for (const ep of endpoints) await this.ensureTargetWatcher(ep);
      await this.hosts.syncEndpoints(endpoints);
    } catch (err) {
      this.log.warn?.(`discovery: ${err.message}`);
    } finally {
      this.loopBusy = false;
    }
    this.kick(this.hosts.list().length ? FALLBACK_POLL_ATTACHED_MS : FALLBACK_POLL_IDLE_MS);
  }

  async ensureTargetWatcher(ep) {
    if (this.targetWatchers.has(ep.port)) return;
    this.targetWatchers.set(ep.port, { pending: true });
    const w = await watchCdpTargets(ep.port, (ev) => {
      if (ev.kind === 'page' || ev.kind === 'swarm' || ev.kind === 'page-destroyed') this.kick(300);
    }, { platformId: ep.platformId, onDisconnect: () => this.targetWatchers.delete(ep.port) }).catch(() => null);
    if (w?.connected) this.targetWatchers.set(ep.port, w);
    else this.targetWatchers.delete(ep.port);
  }

  scheduleDayNight() {
    const now = new Date();
    const next = new Date(now);
    const h = now.getHours();
    if (h < 7) next.setHours(7, 0, 5, 0);
    else if (h < 19) next.setHours(19, 0, 5, 0);
    else {
      next.setDate(next.getDate() + 1);
      next.setHours(7, 0, 5, 0);
    }
    this.later(() => {
      if (this.config.tweaks.autoDayNight) this.schedulePush();
      this.scheduleDayNight();
    }, Math.max(60000, next - now));
  }

  setPower(onBattery) {
    if (this.power.onBattery === Boolean(onBattery)) return;
    this.power.onBattery = Boolean(onBattery);
    this.schedulePush();
    this.emit('power', this.power);
  }

  perf() {
    const mem = process.memoryUsage();
    const cpu = process.cpuUsage();
    const now = process.hrtime.bigint();
    let cpuPct = 0;
    if (this._lastCpu) {
      const dt = Number(now - this._lastCpu.t) / 1e3;
      const du = cpu.user + cpu.system - this._lastCpu.u;
      cpuPct = dt > 0 ? (du / dt / os.cpus().length) * 100 : 0;
    }
    this._lastCpu = { t: now, u: cpu.user + cpu.system };
    return {
      engine: { pid: process.pid, cpu: Math.round(cpuPct * 100) / 100, rssMB: Math.round(mem.rss / 1048576), heapMB: Math.round(mem.heapUsed / 1048576) },
      hosts: this.hosts.list().map((h) => ({
        platformId: h.platformId,
        title: h.title,
        blurLayers: h.perf?.blurLayers ?? h.surfaces?.blur ?? null,
        frameMs: h.perf?.frameMs ?? null,
        degraded: this.degraded.has(h.platformId),
        surfaces: h.surfaces?.total || 0,
      })),
      power: this.power,
    };
  }

  /** Focus-aware panel toggle for the global hotkey. Returns true when a host handled it. */
  async togglePanelInFocusedHost(exeHint = '') {
    const hosts = this.hosts.list();
    const hint = String(exeHint || '').toLowerCase();
    const byExe = hint ? hosts.filter((h) => exeMatches(h.platformId, hint)) : [];
    const pool = byExe.length ? byExe : hosts;
    const ordered = [...pool].sort((a, b) => (b.focusedAt || 0) - (a.focusedAt || 0));
    for (const h of ordered) {
      const focused = await this.hosts.evaluate(h, 'document.hasFocus()').catch(() => false);
      if (!focused && !byExe.length) continue;
      const ok = await this.hosts.evaluate(h, 'window.__LIVERY__ ? window.__LIVERY__.togglePanel() : false').catch(() => false);
      if (ok) return true;
    }
    return false;
  }

  async stop({ removeInjected = false } = {}) {
    if (this.stopped) return;
    this.stopped = true;
    clearTimeout(this.loopTimer);
    for (const t of this.timers) clearTimeout(t);
    this.portWatcher?.close?.();
    this.workshopWatcher?.close?.();
    for (const w of this.targetWatchers?.values() || []) w.close?.();
    if (removeInjected) await this.hosts.removeAll().catch(() => 0);
    else this.hosts.closeAll();
  }
}

const EXE_HINTS = {
  chatgpt: ['chatgpt'],
  codex: ['codex', 'chatgpt'],
  claude: ['msedge', 'chrome'],
  kimi: ['kimi', 'msedge', 'chrome'],
  deepseek: ['deepseek'],
  ollama: ['ollama'],
  antigravity: ['antigravity'],
  'antigravity-ide': ['antigravity'],
  opencode: ['opencode'],
  hermes: ['hermes'],
  cursor: ['cursor'],
  grok: ['grok'],
  gemini: ['msedge', 'chrome'],
};

function exeMatches(platformId, exe) {
  return (EXE_HINTS[platformId] || [platformId]).some((h) => exe.includes(h));
}

function viaLabel(p, hosts) {
  const port = hosts[0]?.port;
  if (p.blocksRemoteDebugFlag && !hosts.length) return 'Installed app · native theming unavailable';
  if (p.blocksRemoteDebugFlag || p.transport === 'web-and-electron') return p.webAppUrl ? `Glass window · ${p.webAppUrl.replace(/^https?:\/\//, '')}` : 'Glass window';
  if (p.transport === 'browser-extension') return 'Browser · Livery Companion';
  if (p.transport === 'webview2-cdp') return `WebView2 · ${port || p.defaultDebugPort || 9229}`;
  return `Desktop · CDP ${port || p.defaultDebugPort || 'auto'}`;
}

export { THEMES, FONTS };
