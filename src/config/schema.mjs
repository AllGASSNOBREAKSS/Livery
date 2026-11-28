import { THEME_PRESETS } from '../themes/presets.mjs';
import { PLATFORM_IDS } from '../platforms/registry.mjs';

const PRESET_LIST = Object.values(THEME_PRESETS);

export const PRESET_IDS = Object.freeze(PRESET_LIST.map((p) => p.id));

export const DARK_PRESET_IDS = Object.freeze(
  PRESET_LIST.filter((p) => p.appearance === 'dark').map((p) => p.id)
);
export const LIGHT_PRESET_IDS = Object.freeze(
  PRESET_LIST.filter((p) => p.appearance === 'light').map((p) => p.id)
);
export const SUPPORTED_LANGUAGES = Object.freeze(['en', 'vi', 'zh', 'es', 'fr', 'hi']);
export const SEARCH_BORDER_STYLES = Object.freeze(['prismatic', 'specular', 'neon', 'minimal']);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const CHAT_WIDTH_NUM_RE = /^\d{3,4}$/;
const DANGEROUS_FONT_CHARS_RE = /[{};<>\\]|url\s*\(|expression\s*\(/gi;

function buildDefaultPlatformsMap() {
  const map = {};
  for (const id of PLATFORM_IDS) {
    map[id] = true;
  }
  return Object.freeze(map);
}

export const DEFAULT_CONFIG = Object.freeze({
  version: 2,
  ui: {
    language: 'en',
    showQuickLauncher: true,
    studioPort: 19430,
    launchOnStartup: false,
    closeDaemonOnExit: false,
  },
  theme: {
    enabled: true,
    preset: 'aether-quantum',
    darkPreset: 'aether-quantum',
    lightPreset: 'frosted-daylight',
    mode: 'auto',
    accentColor: '',
    fontSans: '',
    fontMono: '',
    fontSize: 14,
    glassEnabled: true,
    glassBlur: 22,
    surfaceOpacity: 0.40,
    chatMaxWidth: '900',
    customCssEnabled: true,
    animatedAppLogo: true,
    animatedLogoSpeed: 'normal',
  },
  searchBar: {
    enabled: true,
    opacity: 0.34,
    blur: 24,
    borderStyle: 'prismatic',
    radius: 20,
    glowIntensity: 0.45,
  },
  wallpaper: {
    enabled: true,
    activeId: '',
    opacity: 0.74,
    blur: 0,
    dim: 0.22,
    brightness: 0.96,
    matte: 0.18,
    vignette: 0.26,
    saturation: 1.12,
    fit: 'cover',
    ambientAura: true,
    pauseOnBlur: false,
    ecoMode: true,
  },
  platforms: buildDefaultPlatformsMap(),
  wallpaperEngine: {
    autoDiscover: true,
    customPaths: [],
    watchWorkshop: true,
  },
  composer: {
    showContextMeter: true,
    contextMeterStyle: 'pill',
    contextMaxTokensOverride: 0,
    showModelLogos: true,
    modelLogoSize: 16,
  },
});

function clampNumber(value, min, max, fallback, decimals = null) {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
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

/**
 * Strips CSS-breaking or injection characters from user-provided font stack strings.
 */
export function sanitizeFontStack(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(DANGEROUS_FONT_CHARS_RE, '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 200);
}

/**
 * Neutralizes closing style tags in custom CSS so injected <style> blocks cannot break out.
 */
export function sanitizeCss(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/<\/\s*style/gi, '/* blocked style-end */')
    .slice(0, 200000);
}

function normalizeChatMaxWidth(raw, fallback) {
  if (raw === 'full') return 'full';
  const str = String(raw ?? '').trim();
  if (CHAT_WIDTH_NUM_RE.test(str)) {
    const num = Number(str);
    return String(Math.min(1600, Math.max(640, num)));
  }
  return fallback;
}

function normalizeCustomPaths(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > 500 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= 20) break;
  }
  return out;
}

function normalizePlatformsMap(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const id of PLATFORM_IDS) {
    out[id] = asBoolean(src[id], true);
  }
  return out;
}

/**
 * Validates and normalizes an arbitrary configuration object against the PrismDeck schema.
 */
export function validateConfig(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const uiSrc = src.ui && typeof src.ui === 'object' ? src.ui : {};
  const themeSrc = src.theme && typeof src.theme === 'object' ? src.theme : {};
  const sbSrc = src.searchBar && typeof src.searchBar === 'object' ? src.searchBar : {};
  const wpSrc = src.wallpaper && typeof src.wallpaper === 'object' ? src.wallpaper : {};
  const weSrc = src.wallpaperEngine && typeof src.wallpaperEngine === 'object' ? src.wallpaperEngine : {};
  const compSrc = src.composer && typeof src.composer === 'object' ? src.composer : {};

  const preset = PRESET_IDS.includes(themeSrc.preset) ? themeSrc.preset : DEFAULT_CONFIG.theme.preset;
  const inferredDark = DARK_PRESET_IDS.includes(preset) ? preset : DEFAULT_CONFIG.theme.darkPreset;
  const inferredLight = LIGHT_PRESET_IDS.includes(preset) ? preset : DEFAULT_CONFIG.theme.lightPreset;

  const darkPreset = DARK_PRESET_IDS.includes(themeSrc.darkPreset) ? themeSrc.darkPreset : inferredDark;
  const lightPreset = LIGHT_PRESET_IDS.includes(themeSrc.lightPreset) ? themeSrc.lightPreset : inferredLight;

  const accentRaw = typeof themeSrc.accentColor === 'string' ? themeSrc.accentColor.trim() : '';
  const accentColor = HEX_COLOR_RE.test(accentRaw) ? accentRaw.toUpperCase() : '';

  const activeIdRaw = typeof wpSrc.activeId === 'string' ? wpSrc.activeId.trim() : '';
  const activeId = /^[a-zA-Z0-9._-]{1,120}$/.test(activeIdRaw) ? activeIdRaw : '';

  return {
    version: 2,
    ui: {
      language: SUPPORTED_LANGUAGES.includes(uiSrc.language) ? uiSrc.language : DEFAULT_CONFIG.ui.language,
      showQuickLauncher: asBoolean(uiSrc.showQuickLauncher, DEFAULT_CONFIG.ui.showQuickLauncher),
      studioPort: clampNumber(uiSrc.studioPort, 1024, 65535, DEFAULT_CONFIG.ui.studioPort),
      launchOnStartup: asBoolean(uiSrc.launchOnStartup, DEFAULT_CONFIG.ui.launchOnStartup),
      closeDaemonOnExit: asBoolean(uiSrc.closeDaemonOnExit, DEFAULT_CONFIG.ui.closeDaemonOnExit),
    },
    theme: {
      enabled: asBoolean(themeSrc.enabled, DEFAULT_CONFIG.theme.enabled),
      preset,
      darkPreset,
      lightPreset,
      mode: ['auto', 'dark', 'light'].includes(themeSrc.mode) ? themeSrc.mode : DEFAULT_CONFIG.theme.mode,
      accentColor,
      fontSans: sanitizeFontStack(themeSrc.fontSans),
      fontMono: sanitizeFontStack(themeSrc.fontMono),
      fontSize: clampNumber(themeSrc.fontSize, 12, 18, DEFAULT_CONFIG.theme.fontSize),
      glassEnabled: asBoolean(themeSrc.glassEnabled, DEFAULT_CONFIG.theme.glassEnabled),
      glassBlur: clampNumber(themeSrc.glassBlur, 0, 36, DEFAULT_CONFIG.theme.glassBlur),
      surfaceOpacity: clampNumber(themeSrc.surfaceOpacity, 0.12, 1.0, DEFAULT_CONFIG.theme.surfaceOpacity, 2),
      chatMaxWidth: normalizeChatMaxWidth(themeSrc.chatMaxWidth, DEFAULT_CONFIG.theme.chatMaxWidth),
      customCssEnabled: asBoolean(themeSrc.customCssEnabled, DEFAULT_CONFIG.theme.customCssEnabled),
      animatedAppLogo: asBoolean(themeSrc.animatedAppLogo, DEFAULT_CONFIG.theme.animatedAppLogo),
      animatedLogoSpeed: ['slow', 'normal', 'fast'].includes(themeSrc.animatedLogoSpeed)
        ? themeSrc.animatedLogoSpeed
        : DEFAULT_CONFIG.theme.animatedLogoSpeed,
    },
    searchBar: {
      enabled: asBoolean(sbSrc.enabled, DEFAULT_CONFIG.searchBar.enabled),
      opacity: clampNumber(sbSrc.opacity, 0.05, 0.95, DEFAULT_CONFIG.searchBar.opacity, 2),
      blur: clampNumber(sbSrc.blur, 0, 36, DEFAULT_CONFIG.searchBar.blur),
      borderStyle: SEARCH_BORDER_STYLES.includes(sbSrc.borderStyle)
        ? sbSrc.borderStyle
        : DEFAULT_CONFIG.searchBar.borderStyle,
      radius: clampNumber(sbSrc.radius, 8, 32, DEFAULT_CONFIG.searchBar.radius),
      glowIntensity: clampNumber(sbSrc.glowIntensity, 0, 1.0, DEFAULT_CONFIG.searchBar.glowIntensity, 2),
    },
    wallpaper: {
      enabled: asBoolean(wpSrc.enabled, DEFAULT_CONFIG.wallpaper.enabled),
      activeId,
      opacity: clampNumber(wpSrc.opacity, 0.05, 1.0, DEFAULT_CONFIG.wallpaper.opacity, 2),
      blur: clampNumber(wpSrc.blur, 0, 28, DEFAULT_CONFIG.wallpaper.blur),
      dim: clampNumber(wpSrc.dim, 0, 0.85, DEFAULT_CONFIG.wallpaper.dim, 2),
      brightness: clampNumber(wpSrc.brightness, 0.25, 1.4, DEFAULT_CONFIG.wallpaper.brightness, 2),
      matte: clampNumber(wpSrc.matte, 0, 0.85, DEFAULT_CONFIG.wallpaper.matte, 2),
      vignette: clampNumber(wpSrc.vignette, 0, 0.85, DEFAULT_CONFIG.wallpaper.vignette, 2),
      saturation: clampNumber(wpSrc.saturation, 0.5, 1.8, DEFAULT_CONFIG.wallpaper.saturation, 2),
      fit: wpSrc.fit === 'contain' ? 'contain' : 'cover',
      ambientAura: asBoolean(wpSrc.ambientAura, DEFAULT_CONFIG.wallpaper.ambientAura),
      pauseOnBlur: asBoolean(wpSrc.pauseOnBlur, DEFAULT_CONFIG.wallpaper.pauseOnBlur),
      ecoMode: asBoolean(wpSrc.ecoMode, DEFAULT_CONFIG.wallpaper.ecoMode),
    },
    platforms: normalizePlatformsMap(src.platforms),
    wallpaperEngine: {
      autoDiscover: asBoolean(weSrc.autoDiscover, DEFAULT_CONFIG.wallpaperEngine.autoDiscover),
      customPaths: normalizeCustomPaths(weSrc.customPaths),
      watchWorkshop: asBoolean(weSrc.watchWorkshop, DEFAULT_CONFIG.wallpaperEngine.watchWorkshop),
    },
    composer: {
      showContextMeter: asBoolean(compSrc.showContextMeter, DEFAULT_CONFIG.composer.showContextMeter),
      contextMeterStyle: ['pill', 'ring', 'bar'].includes(compSrc.contextMeterStyle)
        ? compSrc.contextMeterStyle
        : DEFAULT_CONFIG.composer.contextMeterStyle,
      contextMaxTokensOverride:
        Number(compSrc.contextMaxTokensOverride) > 0
          ? clampNumber(compSrc.contextMaxTokensOverride, 32000, 2000000, 0)
          : 0,
      showModelLogos: asBoolean(compSrc.showModelLogos, DEFAULT_CONFIG.composer.showModelLogos),
      modelLogoSize: clampNumber(compSrc.modelLogoSize, 12, 22, DEFAULT_CONFIG.composer.modelLogoSize),
    },
  };
}

/**
 * Deep-merges a partial patch onto an existing validated config.
 */
export function mergeConfigPatch(current, patch) {
  const base = validateConfig(current);
  const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
  return validateConfig({
    version: 2,
    ui: { ...base.ui, ...(p.ui && typeof p.ui === 'object' ? p.ui : {}) },
    theme: { ...base.theme, ...(p.theme && typeof p.theme === 'object' ? p.theme : {}) },
    searchBar: { ...base.searchBar, ...(p.searchBar && typeof p.searchBar === 'object' ? p.searchBar : {}) },
    wallpaper: { ...base.wallpaper, ...(p.wallpaper && typeof p.wallpaper === 'object' ? p.wallpaper : {}) },
    platforms: { ...base.platforms, ...(p.platforms && typeof p.platforms === 'object' ? p.platforms : {}) },
    wallpaperEngine: {
      ...base.wallpaperEngine,
      ...(p.wallpaperEngine && typeof p.wallpaperEngine === 'object' ? p.wallpaperEngine : {}),
    },
    composer: {
      ...base.composer,
      ...(p.composer && typeof p.composer === 'object' ? p.composer : {}),
    },
  });
}
