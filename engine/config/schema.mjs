import { THEMES } from '../../shared/themes.ts';
import { PLATFORM_IDS } from '../platforms/registry.mjs';

export const CONFIG_VERSION = 4;
export const THEME_IDS = Object.freeze(THEMES.map((t) => t.id));

/** Every earlier theme id (v1 presets and the 40 v2 themes) -> one of the seven v2.1 themes. */
export const LEGACY_THEME_MAP = Object.freeze({
  // v2.0
  clear: 'smoke', frost: 'smoke', onyx: 'smoke', daylight: 'chrome', 'prism-ice': 'anime', 'amber-glass': 'terminal',
  midnight: 'smoke', 'obsidian-gold': 'smoke', graphite: 'smoke', tokyo: 'anime', nord: 'blueprint', dracula: 'neon',
  mocha: 'anime', 'rose-pine': 'anime', gruvbox: 'terminal', paper: 'comic', linen: 'comic', porcelain: 'chrome',
  'solar-light': 'comic', 'mint-milk': 'anime', aurora: 'neon', 'sunset-drive': 'neon', ocean: 'blueprint', sakura: 'anime',
  lava: 'neon', toxic: 'terminal', holo: 'chrome', 'amber-crt': 'terminal', synthwave: 'neon', vaporwave: 'neon',
  'eight-bit': 'neon', 'classic-gray': 'blueprint', newsprint: 'comic', swiss: 'comic', bauhaus: 'comic', ink: 'comic',
  // v1
  'aether-quantum': 'anime', 'solaris-neon': 'neon', 'midnight-glass': 'smoke', 'obsidian-slate': 'smoke', 'tokyo-night': 'anime',
  crimson: 'neon', 'catppuccin-mocha': 'anime', cyberpunk: 'neon', emerald: 'terminal', amethyst: 'neon',
  'frosted-daylight': 'chrome', 'warm-paper': 'comic', 'nord-snow': 'blueprint', 'sakura-day': 'anime',
});

const WALLPAPER_RE = /^(?:theme|builtin:[a-z0-9-]{1,40}|vault:[a-zA-Z0-9._-]{1,120}|we:[a-zA-Z0-9._-]{1,120})$/;

export const DEFAULT_SETTINGS = Object.freeze({
  startWithWindows: true,
  keepRunning: true,
  autoUpdate: true,
  pauseHidden: true,
  batterySaver: true,
  watchWorkshop: true,
  weAutoDiscover: true,
  weCustomPaths: [],
  firstRunDone: false,
  /** Studio's own look: paddock | cockpit | swatch */
  look: 'swatch',
  /** reopen supported apps with Livery's connection as they open (no clicks) */
  autoAttach: true,
  /** also reopen apps that were already open when Livery started */
  autoAttachRunning: true,
  /** Wallpaper Engine connected once from Studio; never asked again */
  weConnected: false,
  /** ISO date the Terms of use were accepted, '' = not yet */
  termsAccepted: '',
  /** anonymous usage stats (install id, version, daily active ping) */
  telemetry: true,
  installId: '',
  /** Studio dark mode */
  dark: false,
});

export const DEFAULT_CONFIG = Object.freeze({
  version: CONFIG_VERSION,
  enabled: true,
  themeId: 'smoke',
  /** wallpaper backdrop on/off; off shows the theme's own art */
  backdrop: true,
  wallpaper: 'theme',
  /** wallpaper opacity, blur (px) and dim scrim, as the corner panel shows them */
  opacity: 100,
  blur: 0,
  dim: 18,
  perApp: {},
  motion: true,
  orb: true,
  settings: DEFAULT_SETTINGS,
});

function isObj(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function clampNumber(value, min, max, fallback) {
  const num = typeof value === 'number' ? value : Number(value);
  if (value === null || value === '' || !Number.isFinite(num)) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)));
}

function asBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

/** Neutralizes closing style tags in custom CSS so injected <style> blocks cannot break out. */
export function sanitizeCss(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<\/\s*style/gi, '/* blocked style-end */').slice(0, 200000);
}

export function sanitizeWallpaper(raw, fallback = 'theme') {
  if (typeof raw !== 'string') return fallback;
  const v = raw.trim();
  if (v === 'desktop' || v.startsWith('dither:')) return 'theme';
  return WALLPAPER_RE.test(v) ? v : fallback;
}

export function themeIdOf(raw, fallback = DEFAULT_CONFIG.themeId) {
  if (THEME_IDS.includes(raw)) return raw;
  return LEGACY_THEME_MAP[raw] || fallback;
}

function validateSettings(raw) {
  const src = isObj(raw) ? raw : {};
  const d = DEFAULT_SETTINGS;
  const paths = Array.isArray(src.weCustomPaths)
    ? [...new Set(src.weCustomPaths.filter((p) => typeof p === 'string' && p.trim() && p.length <= 500).map((p) => p.trim()))].slice(0, 20)
    : [];
  return {
    startWithWindows: asBoolean(src.startWithWindows, d.startWithWindows),
    keepRunning: asBoolean(src.keepRunning, d.keepRunning),
    autoUpdate: asBoolean(src.autoUpdate, d.autoUpdate),
    pauseHidden: asBoolean(src.pauseHidden, d.pauseHidden),
    batterySaver: asBoolean(src.batterySaver, d.batterySaver),
    watchWorkshop: asBoolean(src.watchWorkshop, d.watchWorkshop),
    weAutoDiscover: asBoolean(src.weAutoDiscover, d.weAutoDiscover),
    weCustomPaths: paths,
    firstRunDone: asBoolean(src.firstRunDone, d.firstRunDone),
    look: 'swatch',
    autoAttach: asBoolean(src.autoAttach, d.autoAttach),
    autoAttachRunning: asBoolean(src.autoAttachRunning, d.autoAttachRunning),
    weConnected: asBoolean(src.weConnected, d.weConnected),
    termsAccepted: typeof src.termsAccepted === 'string' && /^\d{4}-\d\d-\d\d/.test(src.termsAccepted) ? src.termsAccepted.slice(0, 40) : d.termsAccepted,
    telemetry: asBoolean(src.telemetry, d.telemetry),
    dark: asBoolean(src.dark, d.dark),
    installId: typeof src.installId === 'string' && /^[a-f0-9-]{36}$/.test(src.installId) ? src.installId : d.installId,
  };
}

function validatePerApp(raw) {
  const src = isObj(raw) ? raw : {};
  const out = {};
  for (const id of PLATFORM_IDS) {
    const e = src[id];
    if (!isObj(e)) continue;
    const entry = { enabled: asBoolean(e.enabled, true) };
    if (typeof e.themeId === 'string') {
      const t = themeIdOf(e.themeId, '');
      if (t) entry.themeId = t;
    }
    out[id] = entry;
  }
  return out;
}

/** True for a v1 config object (nested theme/wallpaper objects). */
export function isLegacyConfig(raw) {
  return isObj(raw) && (Number(raw.version) || 0) < 3 && (isObj(raw.theme) || isObj(raw.wallpaper));
}

/** Maps a v1 config onto the current shape, keeping what has a clear equivalent. */
export function migrateLegacyConfig(raw) {
  const theme = isObj(raw.theme) ? raw.theme : {};
  const wp = isObj(raw.wallpaper) ? raw.wallpaper : {};
  const out = { version: CONFIG_VERSION };
  out.enabled = asBoolean(theme.enabled, true);
  out.themeId = themeIdOf(theme.preset);
  if (wp.dim !== undefined) out.dim = clampNumber(Number(wp.dim) * 100, 0, 80, DEFAULT_CONFIG.dim);
  const activeId = typeof wp.activeId === 'string' ? wp.activeId : '';
  if (wp.enabled !== false && activeId && activeId !== '__desktop__') out.wallpaper = sanitizeWallpaper(`vault:${activeId}`);
  if (isObj(raw.platforms)) {
    out.perApp = {};
    for (const [id, on] of Object.entries(raw.platforms)) if (on === false) out.perApp[id] = { enabled: false };
  }
  const ui = isObj(raw.ui) ? raw.ui : {};
  out.settings = {
    startWithWindows: asBoolean(ui.launchOnStartup, DEFAULT_SETTINGS.startWithWindows),
    keepRunning: !asBoolean(ui.closeDaemonOnExit, false),
  };
  if (isObj(raw.wallpaperEngine)) {
    out.settings.weAutoDiscover = asBoolean(raw.wallpaperEngine.autoDiscover, true);
    out.settings.watchWorkshop = asBoolean(raw.wallpaperEngine.watchWorkshop, true);
    out.settings.weCustomPaths = raw.wallpaperEngine.customPaths;
  }
  return out;
}

/** Validates and normalizes any config object against the current schema. */
export function validateConfig(raw) {
  let src = isObj(raw) ? raw : {};
  if (isLegacyConfig(src)) src = migrateLegacyConfig(src);
  const d = DEFAULT_CONFIG;
  const wallpaper = sanitizeWallpaper(src.wallpaper, d.wallpaper);
  return {
    version: CONFIG_VERSION,
    enabled: asBoolean(src.enabled, d.enabled),
    themeId: themeIdOf(src.themeId),
    backdrop: asBoolean(src.backdrop, d.backdrop),
    wallpaper,
    opacity: clampNumber(src.opacity, 0, 100, d.opacity),
    blur: clampNumber(src.blur, 0, 40, d.blur),
    dim: clampNumber(src.dim, 0, 80, d.dim),
    perApp: validatePerApp(src.perApp),
    motion: asBoolean(src.motion, d.motion),
    orb: asBoolean(src.orb, d.orb),
    settings: validateSettings(src.settings),
  };
}

/** Deep-merges a partial patch onto a validated config. `perApp` entries merge per app. */
export function mergeConfigPatch(current, patch) {
  const base = validateConfig(current);
  const p = isObj(patch) ? patch : {};
  const perApp = { ...base.perApp };
  if (isObj(p.perApp)) {
    for (const [id, entry] of Object.entries(p.perApp)) {
      if (entry === null) {
        delete perApp[id];
        continue;
      }
      if (!isObj(entry)) continue;
      const next = { ...(perApp[id] || { enabled: true }), ...entry };
      if (entry.themeId === null) delete next.themeId;
      perApp[id] = next;
    }
  }
  return validateConfig({
    ...base,
    ...p,
    settings: { ...base.settings, ...(isObj(p.settings) ? p.settings : {}) },
    perApp,
  });
}

/** Applying a theme resets the wallpaper look to that theme's defaults. */
export function themeDefaultsPatch(themeId) {
  const t = THEMES.find((x) => x.id === themeId);
  if (!t) return {};
  return { themeId: t.id, dim: t.dim, blur: t.blur, opacity: t.opacity };
}

/** Resolves the effective look for one app: global config plus its per-app theme. */
export function resolveAppLook(config, platformId) {
  const entry = config.perApp?.[platformId];
  return {
    themeId: entry?.themeId || config.themeId,
    backdrop: config.backdrop,
    wallpaper: config.wallpaper,
    opacity: config.opacity,
    blur: config.blur,
    dim: config.dim,
  };
}

export function isAppEnabled(config, platformId) {
  return config.enabled !== false && config.perApp?.[platformId]?.enabled !== false;
}
