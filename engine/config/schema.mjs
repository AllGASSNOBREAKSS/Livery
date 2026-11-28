import { FONTS, THEMES } from '../../shared/themes.ts';
import { PLATFORM_IDS } from '../platforms/registry.mjs';

export const CONFIG_VERSION = 3;
export const THEME_IDS = Object.freeze(THEMES.map((t) => t.id));
export const FONT_IDS = Object.freeze(Object.keys(FONTS));
export const EDGE_STYLES = Object.freeze(['specular', 'hairline', 'glow', 'none']);
export const DITHER_PATTERNS = Object.freeze(['veil', 'horizon', 'dunes', 'waves']);

/** v1 preset id -> nearest v2 theme id. */
export const LEGACY_PRESET_MAP = Object.freeze({
  'aether-quantum': 'prism-ice',
  'solaris-neon': 'amber-glass',
  'midnight-glass': 'midnight',
  'obsidian-slate': 'graphite',
  'tokyo-night': 'tokyo',
  sakura: 'sakura',
  crimson: 'lava',
  'catppuccin-mocha': 'mocha',
  dracula: 'dracula',
  'rose-pine': 'rose-pine',
  gruvbox: 'gruvbox',
  cyberpunk: 'synthwave',
  emerald: 'toxic',
  amethyst: 'dracula',
  'frosted-daylight': 'daylight',
  'warm-paper': 'paper',
  'nord-snow': 'porcelain',
  'sakura-day': 'mint-milk',
});

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DANGEROUS_FONT_CHARS_RE = /[{};<>\\]|url\s*\(|expression\s*\(/gi;
const WALLPAPER_RE = /^(?:theme|desktop|dither:(?:veil|horizon|dunes|waves)|builtin:[a-z0-9-]{1,40}|vault:[a-zA-Z0-9._-]{1,120}|we:[a-zA-Z0-9._-]{1,120})$/;

export const DEFAULT_TWEAKS = Object.freeze({
  sidebar: 'show',
  chatWidth: 'normal',
  density: 'comfortable',
  composer: 'docked',
  taskPanel: true,
  font: 'theme',
  fontSize: 14,
  lineHeight: 1.55,
  accent: 'theme',
  bubble: 'glass',
  radius: 'theme',
  grain: false,
  scanlines: false,
  vignette: true,
  glow: false,
  hideUpgrade: true,
  hideDisclaimer: false,
  hideModelPicker: false,
  zen: false,
  autoDayNight: false,
  cursorTrail: false,
});

export const DEFAULT_SETTINGS = Object.freeze({
  startWithWindows: true,
  keepRunning: true,
  autoUpdate: true,
  pauseHidden: true,
  fullMotion: false,
  batterySaver: true,
  capBlur: true,
  showLowRes: false,
  watchWorkshop: true,
  weAutoDiscover: true,
  weCustomPaths: [],
  firstRunDone: false,
});

export const DEFAULT_CONFIG = Object.freeze({
  version: CONFIG_VERSION,
  enabled: true,
  themeId: 'clear',
  glass: 6,
  blur: 14,
  dim: 18,
  edge: 'specular',
  wallpaper: 'theme',
  tweaks: DEFAULT_TWEAKS,
  perApp: {},
  smart: true,
  motion: true,
  orb: true,
  settings: DEFAULT_SETTINGS,
});

function isObj(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function clampNumber(value, min, max, fallback, decimals = null) {
  const num = typeof value === 'number' ? value : Number(value);
  if (value === null || value === '' || !Number.isFinite(num)) return fallback;
  const clamped = Math.min(max, Math.max(min, num));
  if (decimals === null) return Math.round(clamped);
  const factor = 10 ** decimals;
  return Math.round(clamped * factor) / factor;
}

function asBoolean(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return fallback;
}

function oneOf(value, list, fallback) {
  return list.includes(value) ? value : fallback;
}

/** Strips CSS-breaking or injection characters from font stack strings. */
export function sanitizeFontStack(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(DANGEROUS_FONT_CHARS_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 200);
}

/** Neutralizes closing style tags in custom CSS so injected <style> blocks cannot break out. */
export function sanitizeCss(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/<\/\s*style/gi, '/* blocked style-end */').slice(0, 200000);
}

export function sanitizeWallpaper(raw, fallback = 'theme') {
  if (typeof raw !== 'string') return fallback;
  const v = raw.trim();
  return WALLPAPER_RE.test(v) ? v : fallback;
}

export function sanitizeAccent(raw, fallback = 'theme') {
  if (raw === 'theme') return 'theme';
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) return raw.trim().toLowerCase();
  return fallback;
}

export function validateTweaks(raw, base = DEFAULT_TWEAKS) {
  const src = isObj(raw) ? raw : {};
  const d = base;
  return {
    sidebar: oneOf(src.sidebar, ['show', 'auto', 'hidden'], d.sidebar),
    chatWidth: oneOf(src.chatWidth, ['narrow', 'normal', 'wide', 'full'], d.chatWidth),
    density: oneOf(src.density, ['comfortable', 'compact'], d.density),
    composer: oneOf(src.composer, ['docked', 'floating'], d.composer),
    taskPanel: asBoolean(src.taskPanel, d.taskPanel),
    font: src.font === 'theme' || FONT_IDS.includes(src.font) ? src.font : d.font,
    fontSize: clampNumber(src.fontSize, 11, 20, d.fontSize),
    lineHeight: clampNumber(src.lineHeight, 1.2, 2, d.lineHeight, 2),
    accent: sanitizeAccent(src.accent, d.accent),
    bubble: oneOf(src.bubble, ['accent', 'glass', 'outline', 'none'], d.bubble),
    radius: src.radius === 'theme' ? 'theme' : src.radius === undefined ? d.radius : clampNumber(src.radius, 0, 32, d.radius === 'theme' ? 16 : d.radius),
    grain: asBoolean(src.grain, d.grain),
    scanlines: asBoolean(src.scanlines, d.scanlines),
    vignette: asBoolean(src.vignette, d.vignette),
    glow: asBoolean(src.glow, d.glow),
    hideUpgrade: asBoolean(src.hideUpgrade, d.hideUpgrade),
    hideDisclaimer: asBoolean(src.hideDisclaimer, d.hideDisclaimer),
    hideModelPicker: asBoolean(src.hideModelPicker, d.hideModelPicker),
    zen: asBoolean(src.zen, d.zen),
    autoDayNight: asBoolean(src.autoDayNight, d.autoDayNight),
    cursorTrail: asBoolean(src.cursorTrail, d.cursorTrail),
  };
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
    fullMotion: asBoolean(src.fullMotion, d.fullMotion),
    batterySaver: asBoolean(src.batterySaver, d.batterySaver),
    capBlur: asBoolean(src.capBlur, d.capBlur),
    showLowRes: asBoolean(src.showLowRes, d.showLowRes),
    watchWorkshop: asBoolean(src.watchWorkshop, d.watchWorkshop),
    weAutoDiscover: asBoolean(src.weAutoDiscover, d.weAutoDiscover),
    weCustomPaths: paths,
    firstRunDone: asBoolean(src.firstRunDone, d.firstRunDone),
  };
}

/** Per-app overrides accept the same look fields as the global config. */
function validateOverrides(raw) {
  if (!isObj(raw)) return undefined;
  const out = {};
  if (raw.glass !== undefined) out.glass = clampNumber(raw.glass, 0, 95, 6);
  if (raw.blur !== undefined) out.blur = clampNumber(raw.blur, 0, 36, 14);
  if (raw.dim !== undefined) out.dim = clampNumber(raw.dim, 0, 80, 18);
  if (raw.edge !== undefined) out.edge = oneOf(raw.edge, EDGE_STYLES, 'specular');
  if (raw.wallpaper !== undefined) out.wallpaper = sanitizeWallpaper(raw.wallpaper);
  if (isObj(raw.tweaks)) {
    const t = validateTweaks(raw.tweaks);
    out.tweaks = Object.fromEntries(Object.keys(raw.tweaks).filter((k) => k in t).map((k) => [k, t[k]]));
  }
  return Object.keys(out).length ? out : undefined;
}

function validatePerApp(raw) {
  const src = isObj(raw) ? raw : {};
  const out = {};
  for (const id of PLATFORM_IDS) {
    const e = src[id];
    if (!isObj(e)) continue;
    const entry = { enabled: asBoolean(e.enabled, true) };
    if (typeof e.themeId === 'string' && THEME_IDS.includes(e.themeId)) entry.themeId = e.themeId;
    const ov = validateOverrides(e.overrides);
    if (ov) entry.overrides = ov;
    out[id] = entry;
  }
  return out;
}

/** True for a v1 (schema version 2 or older) config object. */
export function isLegacyConfig(raw) {
  return isObj(raw) && (Number(raw.version) || 0) < CONFIG_VERSION && (isObj(raw.theme) || isObj(raw.wallpaper));
}

/** Maps a v1 config onto the v2 shape, keeping what has a clear equivalent. */
export function migrateLegacyConfig(raw) {
  const theme = isObj(raw.theme) ? raw.theme : {};
  const wp = isObj(raw.wallpaper) ? raw.wallpaper : {};
  const out = { version: CONFIG_VERSION };
  out.enabled = asBoolean(theme.enabled, true);
  out.themeId = LEGACY_PRESET_MAP[theme.preset] || DEFAULT_CONFIG.themeId;
  if (theme.glassBlur !== undefined) out.blur = clampNumber(theme.glassBlur, 0, 36, DEFAULT_CONFIG.blur);
  if (theme.surfaceOpacity !== undefined) out.glass = clampNumber(Number(theme.surfaceOpacity) * 100, 0, 95, DEFAULT_CONFIG.glass);
  if (wp.dim !== undefined) out.dim = clampNumber(Number(wp.dim) * 100, 0, 80, DEFAULT_CONFIG.dim);
  const activeId = typeof wp.activeId === 'string' ? wp.activeId : '';
  if (wp.enabled !== false && activeId) {
    out.wallpaper = activeId === '__desktop__' ? 'desktop' : sanitizeWallpaper(`vault:${activeId}`);
  }
  const tweaks = {};
  if (HEX_COLOR_RE.test(String(theme.accentColor || ''))) tweaks.accent = theme.accentColor;
  if (theme.fontSize !== undefined) tweaks.fontSize = theme.fontSize;
  if (theme.chatMaxWidth === 'full') tweaks.chatWidth = 'full';
  out.tweaks = tweaks;
  if (isObj(raw.platforms)) {
    out.perApp = {};
    for (const [id, on] of Object.entries(raw.platforms)) {
      if (on === false) out.perApp[id] = { enabled: false };
    }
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

/** Validates and normalizes any config object against the Livery v2 schema. */
export function validateConfig(raw) {
  let src = isObj(raw) ? raw : {};
  if (isLegacyConfig(src)) src = migrateLegacyConfig(src);
  const d = DEFAULT_CONFIG;
  return {
    version: CONFIG_VERSION,
    enabled: asBoolean(src.enabled, d.enabled),
    themeId: THEME_IDS.includes(src.themeId) ? src.themeId : LEGACY_PRESET_MAP[src.themeId] || d.themeId,
    glass: clampNumber(src.glass, 0, 95, d.glass),
    blur: clampNumber(src.blur, 0, 36, d.blur),
    dim: clampNumber(src.dim, 0, 80, d.dim),
    edge: oneOf(src.edge, EDGE_STYLES, d.edge),
    wallpaper: sanitizeWallpaper(src.wallpaper, d.wallpaper),
    tweaks: validateTweaks(src.tweaks),
    perApp: validatePerApp(src.perApp),
    smart: asBoolean(src.smart, d.smart),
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
      const prev = perApp[id] || { enabled: true };
      const next = { ...prev, ...entry };
      if (entry.themeId === null) delete next.themeId;
      if (entry.overrides === null) delete next.overrides;
      else if (isObj(entry.overrides)) next.overrides = { ...(prev.overrides || {}), ...entry.overrides };
      perApp[id] = next;
    }
  }
  return validateConfig({
    ...base,
    ...p,
    tweaks: { ...base.tweaks, ...(isObj(p.tweaks) ? p.tweaks : {}) },
    settings: { ...base.settings, ...(isObj(p.settings) ? p.settings : {}) },
    perApp,
  });
}

/** Applying a theme resets glass, blur and its effect tweaks, the same as Studio does. */
export function themeDefaultsPatch(themeId) {
  const t = THEMES.find((x) => x.id === themeId);
  if (!t) return {};
  const fx = t.effects || [];
  return {
    themeId: t.id,
    glass: Math.round(t.alpha * 100),
    blur: t.blur,
    tweaks: { scanlines: fx.includes('scanlines'), grain: fx.includes('grain'), glow: fx.includes('glow') },
  };
}

/** Resolves the effective look for one app: global config plus its per-app theme and overrides. */
export function resolveAppLook(config, platformId) {
  const entry = config.perApp?.[platformId];
  const look = {
    themeId: config.themeId,
    glass: config.glass,
    blur: config.blur,
    dim: config.dim,
    edge: config.edge,
    wallpaper: config.wallpaper,
    tweaks: { ...config.tweaks },
  };
  if (entry?.themeId && entry.themeId !== config.themeId) {
    const t = THEMES.find((x) => x.id === entry.themeId);
    if (t) {
      look.themeId = t.id;
      look.glass = Math.round(t.alpha * 100);
      look.blur = t.blur;
    }
  }
  const ov = entry?.overrides;
  if (ov) {
    for (const k of ['glass', 'blur', 'dim', 'edge', 'wallpaper']) if (ov[k] !== undefined) look[k] = ov[k];
    if (ov.tweaks) Object.assign(look.tweaks, ov.tweaks);
  }
  return look;
}

export function isAppEnabled(config, platformId) {
  return config.enabled !== false && config.perApp?.[platformId]?.enabled !== false;
}
