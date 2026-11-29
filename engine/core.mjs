import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { THEMES } from '../shared/themes.ts';
import { HostManager } from './cdp/hosts.mjs';
import { discoverAllCdpEndpoints, watchAllDevToolsActivePorts, watchCdpTargets } from './cdp/transport.mjs';
import { isAppEnabled, mergeConfigPatch, themeDefaultsPatch } from './config/schema.mjs';
import { ConfigStore } from './config/store.mjs';
import { detectAllPlatforms } from './platforms/detector.mjs';
import { adapterFor } from './platforms/adapters/index.mjs';
import { AutoAttach } from './platforms/auto-attach.mjs';
import { launchPlatformWithCdp } from './platforms/detector.mjs';
import { PLATFORM_DEFINITIONS } from './platforms/registry.mjs';
import { startTelemetry } from './telemetry.mjs';
import { ensureClaudePlugin, lookVersion, wallpaperSvg, writeClaudeLook } from './claude.mjs';
import { averageWallColor, compileSwarmCss, compileThemeCss, runtimeTheme, themeById } from './themes/compiler.mjs';
import { averageColor, checkWallpaperSize, lumaGrid, probeMedia, readImageSize, renderImage, renderThumb, renderVideo, videoRenderReady } from './wallpaper/render.mjs';
import { createWorkshopWatcher, getMimeType, WallpaperVault } from './wallpaper/vault.mjs';
import { WeLibrary } from './wallpaper/we.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const VERSION = '2.4.4';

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
const FALLBACK_POLL_IDLE_MS = 10000;

function badgeFor(w, h, kind) {
  if (kind === 'still') return 'still image';
  if (w && (w < 1920 || h < 1080)) return 'small';
  if (w >= 7680) return '8K';
  if (w >= 3840) return '4K';
  if (kind === 'scene') return 'scene';
  if (kind === 'video') return 'video';
  return w >= 2560 ? 'QHD' : w ? `${h}p` : '';
}

export class LiveryEngine {
  constructor(options = {}) {
    this.log = options.log || console;
    this.options = options;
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
    this.probes = new Map();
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
      p = { ...d, ...p };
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
      void this.syncClaude().catch(() => undefined);
    }, 0);
  }

  /**
   * Claude Desktop: keeps %APPDATA%\Livery\claude-look.json in step with Livery (theme colours, panel glass and the
   * wallpaper as an SVG mosaic). Livery's Claude Code plugin applies it through Claude's official theme API.
   */
  async syncClaude() {
    const cfg = this.config;
    const { look } = compileThemeCss(cfg, 'claude', '', {});
    const t = look.theme;
    const src = look.backdrop && look.wallpaper && look.wallpaper !== 'theme' ? this.wallSource(look.wallpaper) : null;
    const file = src ? (src.kind === 'video' ? src.poster || src.file : src.file) : t.image ? path.join(this.res, t.image) : '';
    const rgbHex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const menu = (t.menu.match(/[\d.]+/g) || ['24', '24', '24']).slice(0, 3).map(Number);
    const bg = rgbHex(menu);
    const svg = await wallpaperSvg(file, { blur: look.blur, dim: look.dim, opacity: look.opacity, bg }).catch(() => undefined);
    const dark = (0.299 * menu[0] + 0.587 * menu[1] + 0.114 * menu[2]) < 128;
    const theme = { id: `livery-${t.id}`, name: `Livery - ${t.name}`, bg, text: dark ? t.light : t.dark, accent: t.accent };
    const glass = t.nav.style === 'glass' ? { blur: Math.max(8, Math.min(40, t.nav.blur)), tint: bg, opacity: 0.42 } : { blur: 0, tint: bg, opacity: 0.78 };
    // What the Livery panel inside Claude shows and can change.
    const ui = {
      themeId: t.id, wallpaper: cfg.wallpaper || 'theme', backdrop: cfg.backdrop !== false, blur: cfg.blur, dim: cfg.dim,
      themes: THEMES.map((x) => ({ id: x.id, name: x.name })),
      wallpapers: this.backgroundList().map((w) => ({ id: w.id, name: String(w.label || w.id).slice(0, 40) })),
    };
    const body = { enabled: cfg.enabled !== false && isAppEnabled(cfg, 'claude'), theme, scheme: dark ? 'dark' : 'light', glass, svg, ui };
    writeClaudeLook(this.paths.dataDir, { ...body, version: lookVersion(body) });
  }

  /**
   * Button presses in Claude's Livery panel arrive as %APPDATA%\Livery\claude-cmd.json. Only the corner panel's look
   * fields are accepted, with a known theme or wallpaper id, exactly as from any other app's corner panel.
   */
  watchClaudeCommands() {
    const file = path.join(this.paths.dataDir, 'claude-cmd.json');
    let last = '';
    try { last = JSON.parse(fs.readFileSync(file, 'utf8')).n || ''; } catch { /* none yet */ }
    fs.watchFile(file, { interval: 250 }, () => {
      let msg;
      try { msg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
      if (!msg || typeof msg.n !== 'string' || msg.n === last || !msg.patch || typeof msg.patch !== 'object') return;
      last = msg.n;
      const p = msg.patch, patch = {};
      if (typeof p.themeId === 'string' && THEMES.some((x) => x.id === p.themeId)) patch.themeId = p.themeId;
      if (typeof p.backdrop === 'boolean') patch.backdrop = p.backdrop;
      for (const k of ['blur', 'dim', 'opacity']) if (Number.isFinite(p[k])) patch[k] = p[k];
      if (typeof p.wallpaper === 'string' && (p.wallpaper === 'theme' || this.backgroundList().some((w) => w.id === p.wallpaper))) {
        if (p.wallpaper.startsWith('we:')) { this.useWallpaper(p.wallpaper, patch).catch((e) => this.notice(e.message, 'error')); return; }
        patch.wallpaper = p.wallpaper;
      }
      if (Object.keys(patch).length) this.applyPatch(patch, { source: 'panel:claude' });
    });
    this._claudeCmdFile = file;
  }

  // ---------- payloads ----------

  /** Bucketed so dragging the blur slider reuses a handful of renders. */
  blurBucket(look) {
    return Math.min(40, Math.round((look.blur || 0) / 4) * 4);
  }

  /** The wallpaper as the runtime sees it: kind, media key, average colour, luma grid. */
  wallFor(look) {
    const wp = look.wallpaper;
    const theme = themeById(look.themeId);
    const themeWall = { kind: 'theme', rgb: averageWallColor(theme.wall) };
    if (!look.backdrop || !wp || wp === 'theme') {
      const art = theme.image ? path.join(this.res, theme.image) : '';
      if (!art || !fs.existsSync(art)) return themeWall;
      const probe = this.probeOf(art);
      return { kind: 'image', key: `wp:art:${theme.id}:${this.screen.w}x${this.screen.h}:0`, mime: 'image/jpeg', rgb: this.colorOf(art, themeWall.rgb), grid: probe.grid, aspect: probe.aspect, themeArt: true };
    }
    const src = this.wallSource(wp);
    if (!src) return themeWall;
    const size = `${this.screen.w}x${this.screen.h}`;
    const battery = this.power.onBattery && this.config.settings.batterySaver;
    const probe = this.probeOf(src.file);
    // The thumbnail the panel already shows: the runtime fades to it at once while the full file loads.
    const thumb = this.backgroundList().find((b) => b.id === wp)?.thumb;
    const base = { rgb: this.colorOf(src.file, themeWall.rgb), grid: probe.grid, aspect: probe.aspect, thumb };
    if (src.kind === 'video') {
      const posterKey = src.poster ? `wp:${src.ns}-poster:${src.id}:${size}:${this.blurBucket(look)}` : '';
      if (battery || !this.config.motion) {
        if (!posterKey) return themeWall;
        return { ...base, kind: 'image', key: posterKey, mime: 'image/jpeg' };
      }
      // First use of a big video: show its poster now, re-encode in the background, then switch.
      if (!videoRenderReady(src.file, this.renderDir, { height: this.screen.h })) {
        if (!this._encoding?.has(src.file)) {
          (this._encoding ||= new Set()).add(src.file);
          renderVideo(src.file, this.renderDir, { height: this.screen.h }).finally(() => { this._encoding.delete(src.file); this.schedulePush(); });
        }
        if (posterKey) return { ...base, kind: 'image', key: posterKey, mime: 'image/jpeg', preparing: true };
      }
      return { ...base, kind: 'video', key: `wp:${src.ns}-video:${src.id}:${this.screen.h}`, mime: 'video/mp4' };
    }
    return { ...base, kind: 'image', key: `wp:${src.ns}:${src.id}:${size}:${this.blurBucket(look)}`, mime: 'image/jpeg' };
  }

  /**
   * Where a wallpaper's pixels come from. Wallpaper Engine videos and images play straight from the
   * Steam folder (a cached re-encode, no copy, no size limit); scenes go through the extractor.
   * { ns, id, kind: 'image'|'video', file, poster }
   */
  wallSource(wp) {
    if (wp.startsWith('art:')) {
      const t = themeById(wp.slice(4));
      const file = t.image ? path.join(this.res, t.image) : '';
      return file && fs.existsSync(file) ? { ns: 'art', id: t.id, kind: 'image', file } : null;
    }
    if (wp.startsWith('builtin:')) {
      const id = wp.slice(8);
      const file = path.join(this.res, 'builtin', `${id}.jpg`);
      return fs.existsSync(file) ? { ns: 'builtin', id, kind: 'image', file } : null;
    }
    if (wp.startsWith('we:')) {
      const id = wp.slice(3);
      const it = this.we.get(id);
      if (!it?.ok) return null;
      if (it.kind === 'video' && fs.existsSync(it.media)) return { ns: 'we', id, kind: 'video', file: it.media, poster: it.preview && fs.existsSync(it.preview) ? it.preview : '' };
      if ((it.kind === 'image' || it.kind === 'still') && fs.existsSync(it.media)) return this.animated({ ns: 'we', id, kind: 'image', file: it.media });
      // Scene: the extracted vault copy when ready, the preview until then. Never a black frame.
      const v = this.vaultItemFor(wp);
      if (v) {
        const s = this.vaultSource(v);
        if (s) return s;
      }
      if (it.preview && fs.existsSync(it.preview)) return this.animated({ ns: 'we', id, kind: 'image', file: it.preview });
      return null;
    }
    if (wp.startsWith('vault:')) {
      const v = this.vault.get(wp.slice(6));
      return v ? this.vaultSource(v) : null;
    }
    return null;
  }

  /** A GIF is animated: play it as a looping video (re-encoded once, light to decode). */
  animated(src) {
    return src && src.kind === 'image' && /\.gif$/i.test(src.file) ? { ...src, kind: 'video', poster: src.file } : src;
  }

  vaultSource(item) {
    const dir = path.join(this.vault.wallpapersDir, item.id);
    const media = item.mediaRel ? path.join(dir, item.mediaRel) : '';
    const preview = item.previewRel ? path.join(dir, item.previewRel) : '';
    if (item.kind === 'video' && media && fs.existsSync(media)) return { ns: 'vault', id: item.id, kind: 'video', file: media, poster: preview && fs.existsSync(preview) ? preview : '' };
    // A sprite sheet holds many frames in one image; its preview is the clean still.
    const still = item.kind === 'scene-spritesheet' ? preview : media || preview;
    if (still && fs.existsSync(still)) return this.animated({ ns: 'vault', id: item.id, kind: 'image', file: still });
    if (preview && fs.existsSync(preview)) return { ns: 'vault', id: item.id, kind: 'image', file: preview };
    return null;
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

  /** Luma grid and aspect ratio of a wallpaper file, computed once in the background. */
  probeOf(file) {
    const hit = this.probes.get(file);
    if (hit) return hit;
    const entry = { grid: undefined, aspect: undefined };
    this.probes.set(file, entry);
    Promise.all([lumaGrid(file), probeMedia(file).catch(() => null)]).then(([grid, p]) => {
      entry.grid = grid || undefined;
      if (p?.width && p?.height) entry.aspect = Math.round((p.width / p.height) * 1000) / 1000;
      else {
        const s = readImageSize(file);
        if (s?.width) entry.aspect = Math.round((s.width / s.height) * 1000) / 1000;
      }
      if (entry.grid || entry.aspect) this.schedulePush();
    });
    return entry;
  }

  payloadFor(host) {
    const cfg = this.config;
    const platformId = host.platformId || '';
    if (!isAppEnabled(cfg, platformId)) return null;
    const ctx = { degraded: this.degraded.has(platformId), onBattery: this.power.onBattery, batterySaver: cfg.settings.batterySaver };
    const { css, hash, look } = compileThemeCss(cfg, platformId, this.store.getCustomCss(), ctx);
    const wall = this.wallFor(look);
    return {
      enabled: true,
      platformId,
      css,
      cssHash: hash,
      adapter: adapterFor(platformId),
      theme: runtimeTheme(look, wall.rgb),
      wall: {
        wall,
        look: { opacity: look.opacity, blur: wall.kind === 'video' ? look.blur : 0, dim: look.dim, backdrop: look.backdrop },
        motion: cfg.motion,
        pauseHidden: cfg.settings.pauseHidden,
      },
      orb: cfg.orb,
      panel: this.panelState(platformId, look),
    };
  }

  panelState(platformId, look) {
    const cfg = this.config;
    return {
      appId: platformId,
      appName: PLATFORM_NAMES[platformId] || platformId,
      themeId: look?.themeId || cfg.themeId,
      backdrop: cfg.backdrop,
      wallpaper: cfg.wallpaper,
      opacity: cfg.opacity,
      blur: cfg.blur,
      dim: cfg.dim,
      backgrounds: this.backgroundList(),
      version: VERSION,
      look: cfg.settings.look || 'paddock',
      attention: this.attentionFor(platformId),
    };
  }

  /** The panel's "Needs you" notice, or null. */
  attentionFor(platformId) {
    if (this.degraded.has(platformId)) return { text: 'This app was running slowly, so Livery turned off blur here.', label: 'Open Livery', action: 'open-studio' };
    return null;
  }

  /** Every background the panel and Studio can pick, with thumbnail blob keys. Nothing is hidden. */
  backgroundList() {
    const out = [];
    for (const it of this.we.result?.items || []) {
      if (!it.ok) continue;
      out.push({ id: `we:${it.id}`, label: it.title, thumb: it.thumb ? `thumb:we:${it.id}` : undefined, badge: badgeFor(it.width, it.height, it.kind), group: 'we', still: it.kind === 'still' });
    }
    for (const v of this.vault.items) {
      if (v.sourceKind && v.sourceKind !== 'upload' && v.sourceKey) continue;
      if (v.sourceKey && /^we-/.test(v.sourceKey)) continue;
      if (v.workshopId) continue;
      out.push({ id: `vault:${v.id}`, label: v.title || v.id, thumb: `thumb:vault:${v.id}`, badge: badgeFor(v.width || 0, v.height || 0, v.kind), group: 'upload' });
    }
    for (const b of BUILTIN) out.push({ id: `builtin:${b.id}`, label: b.name, thumb: `thumb:builtin:${b.id}`, group: 'builtin' });
    return out;
  }

  // ---------- media ----------

  /**
   * Media keys: wp:<ns>:<id>:<WxH>:<blur> (image), wp:<ns>-poster:<id>:<WxH>:<blur> (video poster),
   * wp:<ns>-video:<id>:<height> (video, re-encoded to the window height at 30 fps), thumb:<group>:<id>.
   */
  async resolveMedia(key) {
    const parts = key.split(':');
    const [kind, ns, id] = parts;
    // Keys come from pages: only plain ids, never paths.
    if (typeof key !== 'string' || key.length > 200 || key.includes('..') || parts.some((x) => !/^[A-Za-z0-9._-]*$/.test(x))) return null;
    if (kind === 'logo' && /^[a-z0-9-]+$/.test(ns)) {
      const file = path.join(this.res, 'logos', `${ns}.svg`);
      return fs.existsSync(file) ? { filePath: file, mime: 'image/svg+xml' } : null;
    }
    if (kind === 'font' && /^[a-z0-9-]+$/.test(ns)) {
      const file = ['otf', 'ttf', 'woff2'].map((x) => path.join(this.res, 'fonts', `${ns}.${x}`)).find((f) => fs.existsSync(f));
      return file ? { filePath: file, mime: file.endsWith('woff2') ? 'font/woff2' : file.endsWith('ttf') ? 'font/ttf' : 'font/otf' } : null;
    }
    if (kind === 'theme' && /^[a-z0-9-]+$/.test(ns)) {
      const t = themeById(ns);
      const file = t.image ? path.join(this.res, t.image.replace(/\.jpg$/, parts[2] === 'full' ? '.jpg' : '-thumb.jpg')) : '';
      return file && fs.existsSync(file) ? { filePath: file, mime: 'image/jpeg' } : null;
    }
    if (kind === 'thumb') {
      const file = await this.thumbFile(ns, parts.slice(2).join(':'));
      return file ? { filePath: file, mime: 'image/jpeg' } : null;
    }
    if (kind !== 'wp' || !id) return null;
    const base = ns.replace(/-(video|poster)$/, '');
    const wp = base === 'builtin' ? `builtin:${id}` : base === 'we' ? `we:${id}` : base === 'art' ? `art:${id}` : `vault:${id}`;
    const src = this.wallSource(wp);
    if (!src) return null;
    if (ns.endsWith('-video')) {
      const out = await renderVideo(src.file, this.renderDir, { height: Number(parts[3]) || this.screen.h });
      return out ? { filePath: out, mime: 'video/mp4' } : { filePath: src.file, mime: getMimeType(src.file) };
    }
    const file = ns.endsWith('-poster') ? src.poster || src.file : src.file;
    const [w, h] = String(parts[3] || '').split('x').map(Number);
    const out = await renderImage(file, this.renderDir, { width: w || this.screen.w, height: h || this.screen.h, blur: Number(parts[4]) || 0 });
    return out ? { filePath: out, mime: 'image/jpeg' } : { filePath: file, mime: getMimeType(file) };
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

  /** Applies at once; a scene is extracted in the background (its preview shows until then). */
  async useWallpaper(value, extra = {}) {
    const next = this.applyPatch({ ...extra, wallpaper: value });
    const it = value.startsWith('we:') ? this.we.get(value.slice(3)) : null;
    if (it?.kind === 'scene' && !this.vaultItemFor(value)) {
      await this.importWe(it.id).then(() => this.schedulePush()).catch((e) => this.log.warn?.(`scene import ${it.id}: ${e.message}`));
    }
    return next;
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
        this.emit('surfaces', { platformId: host.platformId, counts: msg.counts, blur: msg.counts?.blur });
        break;
      case 'error':
        this.log.warn?.(`runtime error in ${host.platformId}: ${String(msg.message || '').slice(0, 300)}`);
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
          // The page binding is reachable by the app's own scripts, so only the corner panel's
          // look fields are accepted from it: never settings, per-app switches, CSS or anything else.
          const PANEL_KEYS = ['themeId', 'wallpaper', 'backdrop', 'opacity', 'blur', 'dim'];
          const patch = Object.fromEntries(Object.entries(msg.patch).filter(([k]) => PANEL_KEYS.includes(k)));
          if (!Object.keys(patch).length) break;
          if (typeof patch.wallpaper === 'string' && patch.wallpaper.startsWith('we:')) {
            const { wallpaper, ...rest } = patch;
            this.useWallpaper(wallpaper, rest).catch((e) => this.notice(e.message, 'error'));
            break;
          }
          this.applyPatch(patch, { source: `panel:${host.platformId}` });
        }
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
      const surfaces = mine.reduce((n, h) => n + surfaceCount(h.surfaces), 0);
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
    if (!this.config.settings.installId) this.store.update({ settings: { installId: crypto.randomUUID() } });
    this.autoAttach = new AutoAttach({
      config: () => this.config,
      relaunch: async (id) => {
        const r = await launchPlatformWithCdp(id, { restart: true, dataDir: this.paths.dataDir });
        this.kick(1500);
        return r;
      },
      ports: async () => {
        const m = new Map();
        for (const e of await discoverAllCdpEndpoints()) m.set(e.platformId, [...(m.get(e.platformId) || []), Number(e.port)]);
        return m;
      },
      // A connected app that is not themed yet (slow starters like ChatGPT): attach now, not on the next slow scan.
      connected: (id) => { if (!this.hosts.list().some((h) => h.platformId === id || (id === 'chatgpt' && h.platformId === 'codex'))) this.kick(100); },
      notice: (m) => this.notice(m),
      log: this.log,
    });
    // Only the real engine (main.mjs) watches apps; tests and scripts never touch real apps.
    if (this.options?.autoAttach) this.autoAttach.start();
    this.telemetry = startTelemetry({ config: () => this.config, version: VERSION, log: this.log });
    void this.syncClaude().catch(() => undefined);
    this.watchClaudeCommands();
    // Install Livery's Claude Code plugin once (real engine only), so Claude Desktop's Code tab follows Livery.
    if (this.options?.autoAttach) setTimeout(() => void ensureClaudePlugin(path.join(this.res, 'claude-plugin'), this.log).then((r) => this.emit('claude', r)).catch(() => undefined), 5000).unref?.();
    return this;
  }

  /** Studio's "Connect Wallpaper Engine": rescan now, remember the connection, report what was found. */
  async connectWe() {
    const res = await this.we.scan({ force: true });
    this.applyPatch({ settings: { weConnected: true, watchWorkshop: true, weAutoDiscover: true } }, { source: 'studio' });
    await this.scanWe(true);
    return { ok: true, connected: true, installed: Boolean(res?.installed), count: (res?.items || []).filter((i) => i.ok).length, installs: res?.installs || [] };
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
          if (added.length) this.notice(`Imported ${added.length === 1 ? `â€œ${added[0].title}â€` : `${added.length} wallpapers`} from Wallpaper Engine`);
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
        surfaces: surfaceCount(h.surfaces),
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
    this.autoAttach?.stop();
    if (this._claudeCmdFile) fs.unwatchFile(this._claudeCmdFile);
    this.telemetry?.stop();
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
  deepseek: ['deepseek'],
  antigravity: ['antigravity'],
  opencode: ['opencode'],
  cursor: ['cursor'],
  grok: ['grok', 'msedge', 'chrome'],
};

/** What Studio shows as "surfaces": regions plus cleared containers. */
function surfaceCount(c) {
  if (!c) return 0;
  return ['nav', 'content', 'header', 'composer', 'search', 'clear'].reduce((n, k) => n + (Number(c[k]) || 0), 0);
}

function exeMatches(platformId, exe) {
  return (EXE_HINTS[platformId] || [platformId]).some((h) => exe.includes(h));
}

function viaLabel(p, hosts) {
  const port = hosts[0]?.port;
  if (p.blocksRemoteDebugFlag && !hosts.length) return 'Installed app Â· native theming unavailable';
  if (p.blocksRemoteDebugFlag || p.transport === 'web-and-electron') return p.webAppUrl ? `Glass window Â· ${p.webAppUrl.replace(/^https?:\/\//, '')}` : 'Glass window';
  if (p.transport === 'browser-extension') return 'Browser Â· Livery Companion';
  if (p.transport === 'webview2-cdp') return `WebView2 Â· ${port || p.defaultDebugPort || 9229}`;
  return `Desktop Â· CDP ${port || p.defaultDebugPort || 'auto'}`;
}

export { THEMES };
