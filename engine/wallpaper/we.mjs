import fs from 'node:fs';
import path from 'node:path';
import { scanWallpaperEngineLibrary } from './discovery.mjs';
import { probeMedia, readImageSize, renderThumb } from './render.mjs';

/**
 * Wallpaper Engine library for Studio and the corner panel (PRD §8.1).
 *
 * Wraps the v1 discovery scan (Steam root → libraryfolders.vdf → app 431960 → workshop + projects)
 * and adds what v2 shows: compatibility with a reason, resolution and low-res labels, cached 480 px
 * thumbnails, stale "last used" references from config.json, and an empty state.
 */
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.avi']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif']);
const LOW_W = 1920;
const LOW_H = 1080;

/** JSON with a UTF-8 BOM, comments or trailing commas. */
export function parseLooseJson(text) {
  const s = String(text || '').replace(/^﻿/, '');
  try {
    return JSON.parse(s);
  } catch {
    const cleaned = s
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:"'])\/\/.*$/gm, '$1')
      .replace(/,\s*([}\]])/g, '$1');
    try {
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

function readJson(p) {
  try {
    return parseLooseJson(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** Reads `project.json`, or `<folder>.json` for default projects. */
export function readProject(dir) {
  const candidates = [path.join(dir, 'project.json'), path.join(dir, `${path.basename(dir)}.json`)];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const j = readJson(p);
      if (j && typeof j === 'object') return { file: p, data: j };
    }
  }
  return null;
}

/** "Last used" references in every install's config.json whose file no longer exists. */
export function findStaleSelections(weDirs) {
  const stale = [];
  for (const dir of weDirs) {
    const cfg = readJson(path.join(dir, 'config.json'));
    if (!cfg || typeof cfg !== 'object') continue;
    for (const [user, node] of Object.entries(cfg)) {
      const sel = node?.general?.wallpaperconfig?.selectedwallpapers;
      if (!sel || typeof sel !== 'object') continue;
      for (const [monitor, entry] of Object.entries(sel)) {
        const file = typeof entry?.file === 'string' ? entry.file : '';
        if (!file) continue;
        if (fs.existsSync(file.replace(/\//g, path.sep))) continue;
        const m = /431960[\\/](\d+)/.exec(file);
        stale.push({ install: dir, user, monitor, file, workshopId: m ? m[1] : '' });
      }
    }
  }
  return stale;
}

function classify(item) {
  const t = String(item.type || '').toLowerCase();
  // Web and application wallpapers run code, so Livery shows their preview as a still image.
  if (t === 'web' || t === 'application') {
    const preview = item.previewPath && fs.existsSync(item.previewPath) ? item.previewPath : '';
    return preview ? { ok: true, kind: 'still', staticPreview: true, media: preview, preview } : { ok: false, why: 'Skipped: this wallpaper has no preview image.' };
  }
  const folder = item.folderDir;
  const file = item.filePath && fs.existsSync(item.filePath) ? item.filePath : '';
  if (t === 'video' || VIDEO_EXTS.has(path.extname(file).toLowerCase())) {
    return file ? { ok: true, kind: 'video', media: file } : { ok: false, why: 'Skipped: the video file is missing. Re-download it in Steam.' };
  }
  if (IMAGE_EXTS.has(path.extname(file).toLowerCase())) return { ok: true, kind: 'image', media: file };
  if (t === 'scene') {
    const pkg = path.join(folder, 'scene.pkg');
    const preview = item.previewPath && fs.existsSync(item.previewPath) ? item.previewPath : '';
    if (fs.existsSync(pkg)) return { ok: true, kind: 'scene', media: pkg, preview };
    if (preview) return { ok: true, kind: 'scene', staticPreview: true, media: preview, preview };
    return { ok: false, why: 'Skipped: this scene has no packaged media or preview to import.' };
  }
  return { ok: false, why: `Skipped: unsupported type "${t || 'unknown'}".` };
}

export class WeLibrary {
  constructor({ cacheDir, getSettings, log } = {}) {
    this.cacheDir = cacheDir;
    this.thumbDir = path.join(cacheDir, 'we');
    this.metaPath = path.join(this.thumbDir, 'meta.json');
    this.getSettings = getSettings || (() => ({}));
    this.log = log || console;
    this.meta = readJson(this.metaPath) || {};
    this.result = null;
    this.scanning = null;
    this.listeners = new Set();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) {
      try {
        fn(this.result);
      } catch {
        // Isolate
      }
    }
  }

  saveMeta() {
    try {
      fs.mkdirSync(this.thumbDir, { recursive: true });
      fs.writeFileSync(this.metaPath, JSON.stringify(this.meta));
    } catch {
      // Ignore
    }
  }

  get(id) {
    return this.result?.items.find((i) => i.id === id) || null;
  }

  /** Idempotent scan; concurrent callers share one run. */
  scan({ force = false } = {}) {
    if (this.scanning) return this.scanning;
    if (!force && this.result && Date.now() - this.result.scannedAtMs < 30000) return Promise.resolve(this.result);
    this.scanning = this.runScan().finally(() => {
      this.scanning = null;
    });
    return this.scanning;
  }

  async runScan() {
    const t0 = Date.now();
    const s = this.getSettings();
    // The discovery scan is synchronous fs work; yield first so a request in flight finishes.
    await new Promise((r) => setImmediate(r));
    const raw = scanWallpaperEngineLibrary({ autoDiscover: s.weAutoDiscover !== false, customPaths: s.weCustomPaths || [] });
    const weDirs = raw.wallpaperEngineDirs || [];
    const items = [];
    for (const it of raw.items || []) {
      const c = classify(it);
      const id = it.workshopId || it.sourceKey || it.id;
      const sizeKey = `${c.media || it.filePath}|${it.sizeBytes || 0}`;
      const cached = this.meta[id]?.key === sizeKey ? this.meta[id] : null;
      items.push({
        id,
        workshopId: it.workshopId || '',
        sourceKind: it.sourceKind,
        title: it.title || id,
        type: it.type || 'unknown',
        kind: c.kind || null,
        ok: c.ok,
        why: c.why || '',
        staticPreview: Boolean(c.staticPreview),
        width: cached?.width || 0,
        height: cached?.height || 0,
        lowRes: Boolean(cached?.width && (cached.width < LOW_W || cached.height < LOW_H)),
        sizeBytes: it.sizeBytes || 0,
        folder: it.folderDir,
        library: libraryOf(it.folderDir),
        media: c.media || '',
        preview: c.preview || it.previewPath || '',
        thumb: cached?.thumb && fs.existsSync(cached.thumb) ? cached.thumb : '',
        tags: it.tags || [],
        activeOnDesktop: Boolean(it.activeOnDesktop),
        _sizeKey: sizeKey,
        _raw: it,
      });
    }
    const stale = findStaleSelections(weDirs);
    const ready = items.filter((i) => i.ok);
    this.result = {
      ok: true,
      installed: weDirs.length > 0,
      installs: weDirs,
      steamRoots: raw.steamRoots || [],
      workshopDirs: raw.workshopDirs || [],
      projectDirs: weDirs.flatMap((d) => ['defaultprojects', 'myprojects'].map((s2) => path.join(d, 'projects', s2)).filter((p) => fs.existsSync(p))),
      items,
      stats: {
        total: items.length,
        ready: ready.length,
        video: items.filter((i) => i.kind === 'video').length,
        scene: items.filter((i) => i.kind === 'scene').length,
        skipped: items.length - ready.length,
        lowRes: items.filter((i) => i.lowRes).length,
      },
      stale,
      staleNotice: stale.length ? 'Last used wallpaper was removed from Steam.' : '',
      empty: weDirs.length > 0 && ready.length === 0,
      emptyNotice:
        weDirs.length > 0 && ready.length === 0
          ? "Wallpaper Engine is installed but has no downloaded wallpapers. Subscribe to some in Steam Workshop and they'll appear here automatically."
          : '',
      scanMs: Date.now() - t0,
      scannedAtMs: Date.now(),
    };
    this.emit();
    void this.enrich();
    return this.result;
  }

  /** Background: resolution + thumbnails for items not in the cache. */
  async enrich() {
    const items = this.result?.items || [];
    let changed = false;
    for (const it of items) {
      if (!it.ok) continue;
      const cached = this.meta[it.id];
      if (cached?.key === it._sizeKey && (cached.thumb ? fs.existsSync(cached.thumb) : true)) continue;
      let width = 0;
      let height = 0;
      const src = it.kind === 'video' ? it.media : it.preview || it.media;
      if (it.kind === 'video') {
        const p = await probeMedia(it.media);
        width = p?.width || 0;
        height = p?.height || 0;
      } else if (src) {
        const s = readImageSize(src);
        width = s?.width || 0;
        height = s?.height || 0;
      }
      const thumb = src && it.kind !== 'scene' ? await renderThumb(src, this.thumbDir) : it.preview ? await renderThumb(it.preview, this.thumbDir) : null;
      const lowRes = width > 0 && (width < LOW_W || height < LOW_H);
      this.meta[it.id] = { key: it._sizeKey, width, height, lowRes, thumb: thumb || '' };
      Object.assign(it, { width, height, lowRes, thumb: thumb || '' });
      changed = true;
    }
    if (changed) {
      this.result.stats.lowRes = items.filter((i) => i.lowRes).length;
      this.saveMeta();
      this.emit();
    }
  }

  /** What Studio and the panel see (no absolute paths for media). */
  publicView() {
    const r = this.result;
    if (!r) return { ok: true, scanning: true, items: [], stats: { total: 0, ready: 0, video: 0, scene: 0, skipped: 0, lowRes: 0 } };
    return {
      ...r,
      scanning: Boolean(this.scanning),
      items: r.items.map(({ media: _m, preview: _p, thumb, _sizeKey, _raw, ...rest }) => ({
        ...rest,
        hasThumb: Boolean(thumb),
        hidden: false,
        res: rest.width ? `${rest.width}×${rest.height}` : rest.kind === 'scene' ? 'scene' : '—',
      })),
    };
  }
}

function libraryOf(folder) {
  const m = /^(.*?)[\\/]steamapps[\\/]/i.exec(String(folder || ''));
  return m ? m[1] : path.dirname(String(folder || ''));
}
