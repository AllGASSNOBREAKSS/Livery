import { sanitizeCss, validateConfig } from '../config/schema.mjs';
import { buildPlatformCssRules } from './platform-rules.mjs';
import { getPreset } from './presets.mjs';

const DEFAULT_FONT_SANS = '"Google Sans", "Google Sans Text", "Inter", system-ui, sans-serif';
const DEFAULT_FONT_MONO = '"Google Sans Code", "JetBrains Mono", ui-monospace, monospace';

const compiledCssCache = new Map();
const COMPILED_CSS_CACHE_MAX = 24;

function buildTokenDeclarations(preset, accentColor) {
  const tokens = { ...preset.tokens };
  if (accentColor) {
    tokens['--primary'] = accentColor;
    tokens['--link'] = accentColor;
    tokens['--prism-accent'] = accentColor;
  } else {
    tokens['--prism-accent'] = tokens['--primary'];
  }
  return Object.entries(tokens)
    .map(([key, value]) => `  ${key}: ${value};`)
    .join('\n');
}

function resolveModePresets(theme) {
  const selected = getPreset(theme.preset);
  if (theme.mode === 'dark') {
    const darkPreset = selected.appearance === 'dark' ? selected : getPreset(theme.darkPreset);
    return { dark: darkPreset, light: null, forced: darkPreset };
  }
  if (theme.mode === 'light') {
    const lightPreset = selected.appearance === 'light' ? selected : getPreset(theme.lightPreset);
    return { dark: null, light: lightPreset, forced: lightPreset };
  }
  const dark = selected.appearance === 'dark' ? selected : getPreset(theme.darkPreset);
  const light = selected.appearance === 'light' ? selected : getPreset(theme.lightPreset);
  return { dark, light, forced: null };
}

function buildSearchBorderCss(searchBar) {
  if (!searchBar.enabled) return '';
  const glow = Math.round((searchBar.glowIntensity ?? 0.45) * 100);
  if (searchBar.borderStyle === 'minimal') {
    return `
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.40) !important;`;
  }
  if (searchBar.borderStyle === 'specular') {
    return `
  border: 1px solid rgba(255, 255, 255, 0.22) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.24), 0 18px 42px -12px rgba(0, 0, 0, 0.55) !important;`;
  }
  if (searchBar.borderStyle === 'neon') {
    return `
  border: 1px solid color-mix(in srgb, var(--prism-accent, #38BDF8) 70%, transparent) !important;
  box-shadow: 0 0 24px color-mix(in srgb, var(--prism-accent, #38BDF8) ${Math.max(18, Math.round(glow * 0.55))}%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;`;
  }
  // 'prismatic' (default futuristic holographic hairline)
  return `
  border: 1px solid color-mix(in srgb, var(--prism-accent, #38BDF8) 38%, rgba(255, 255, 255, 0.18)) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 0 28px -6px color-mix(in srgb, var(--prism-accent, #38BDF8) ${Math.max(16, Math.round(glow * 0.6))}%, transparent), 0 16px 40px -12px rgba(0, 0, 0, 0.56) !important;`;
}

/**
 * Compiles the full multi-platform PrismDeck CSS stylesheet.
 */
export function compileThemeCss(rawConfig, customCss = '') {
  const config = validateConfig(rawConfig);
  const cleanCustomInput = typeof customCss === 'string' ? customCss : '';
  const cacheKey = `${JSON.stringify(config)}\0${cleanCustomInput}`;
  const cached = compiledCssCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const { theme, searchBar, wallpaper } = config;
  const parts = [];

  const wpBlurPx = Number(wallpaper.blur) || 0;
  const wpBrightness = wallpaper.brightness ?? 0.96;
  const wpMatte = wallpaper.matte ?? 0.18;
  const wpFilter = [
    wpBlurPx > 0 ? `blur(${wpBlurPx}px)` : '',
    wpBrightness !== 1 ? `brightness(${wpBrightness})` : '',
    wallpaper.saturation !== 1 ? `saturate(${wallpaper.saturation})` : '',
  ]
    .filter(Boolean)
    .join(' ') || 'none';

  const wpMediaFrame =
    wpBlurPx > 0
      ? `inset: calc(var(--prism-wp-blur, 0px) * -1.4); width: calc(100% + var(--prism-wp-blur, 0px) * 2.8); height: calc(100% + var(--prism-wp-blur, 0px) * 2.8);`
      : `inset: 0; width: 100%; height: 100%;`;

  parts.push(`/* PrismDeck Compiled Stylesheet */
html {
  --prism-wp-opacity: ${wallpaper.opacity};
  --prism-wp-blur: ${wpBlurPx}px;
  --prism-wp-dim: ${wallpaper.dim};
  --prism-wp-brightness: ${wpBrightness};
  --prism-wp-matte: ${wpMatte};
  --prism-wp-vignette: ${wallpaper.vignette};
  --prism-wp-fit: ${wallpaper.fit};
  --prism-search-alpha: ${Math.round(searchBar.opacity * 100)}%;
  --prism-search-blur: ${searchBar.blur}px;
  --prism-search-radius: ${searchBar.radius}px;
}

#prismdeck-wallpaper-root {
  position: fixed;
  top: var(--prism-wp-top, 0px);
  right: 0;
  bottom: 0;
  left: 0;
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
  contain: strict;
  isolation: isolate;
  transform: translateZ(0);
  background: var(--prism-boot-bg, var(--body-background, var(--background, #070B14)));
  opacity: 0;
  transition: opacity 180ms ease-out;
}

html[data-prismdeck-wallpaper="on"]:not([data-prismdeck-browser-hole="1"]) #prismdeck-wallpaper-root {
  opacity: 1;
}

@keyframes prismdeck-aurora-drift {
  0%, 100% { transform: translate3d(-2%, -2%, 0) scale(1.06) rotate(0deg); }
  50% { transform: translate3d(2%, 2%, 0) scale(1.12) rotate(4deg); }
}

#prismdeck-wallpaper-root .prismdeck-wp-aura {
  position: absolute;
  inset: -15%;
  width: 130%;
  height: 130%;
  pointer-events: none;
  background:
    radial-gradient(circle at 18% 22%, color-mix(in srgb, var(--prism-accent, #38BDF8) 42%, transparent) 0%, transparent 48%),
    radial-gradient(circle at 82% 28%, color-mix(in srgb, var(--primary, #A855F7) 30%, rgba(168, 85, 247, 0.28)) 0%, transparent 46%),
    radial-gradient(circle at 52% 84%, color-mix(in srgb, var(--link, #F472B6) 24%, transparent) 0%, transparent 52%);
  filter: blur(46px);
  opacity: ${wallpaper.ambientAura ? '0.9' : '0'};
  animation: prismdeck-aurora-drift 18s ease-in-out infinite;
}

#prismdeck-wallpaper-root .prismdeck-wp-media {
  position: absolute;
  ${wpMediaFrame}
  object-fit: var(--prism-wp-fit, cover);
  object-position: center center !important;
  border: 0;
  filter: ${wpFilter};
  opacity: var(--prism-wp-opacity, 0.74);
  pointer-events: none;
  transform: translateZ(0);
  transition: opacity 180ms ease-out;
}

#prismdeck-wallpaper-root .prismdeck-wp-media[data-wp-entering="1"] {
  opacity: 0 !important;
}

#prismdeck-wallpaper-root[data-prism-desktop-backdrop="1"] .prismdeck-wp-media {
  inset: -32px;
  width: calc(100% + 64px);
  height: calc(100% + 64px);
  filter: blur(max(18px, var(--prism-wp-blur, 0px))) saturate(${wallpaper.saturation});
  object-fit: cover !important;
}

#prismdeck-wallpaper-root .prismdeck-wp-scrim {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(ellipse at center, transparent 42%, rgba(2, 6, 16, var(--prism-wp-vignette, 0.26)) 100%),
    linear-gradient(180deg, color-mix(in srgb, var(--background, #070B14) calc(var(--prism-wp-matte, 0.18) * 100%), transparent) 0%, color-mix(in srgb, var(--sidebar, #0B101C) calc(var(--prism-wp-matte, 0.18) * 100%), transparent) 100%),
    color-mix(in srgb, var(--background, #060910) calc(var(--prism-wp-dim, 0.22) * 100%), transparent);
}

html[data-prism-host-theme="light"] #prismdeck-wallpaper-root .prismdeck-wp-scrim {
  background:
    radial-gradient(ellipse at center, transparent 48%, rgba(15, 23, 42, calc(var(--prism-wp-vignette, 0.26) * 0.45)) 100%),
    rgba(246, 248, 252, var(--prism-wp-dim, 0.22));
}

html[data-prismdeck-hidden="1"],
html[data-prismdeck-hidden="1"] * {
  animation-play-state: paused !important;
}`);

  if (theme.enabled) {
    const modePresets = resolveModePresets(theme);
    const surfacePct = Math.round(theme.surfaceOpacity * 100);
    const sidebarPct = Math.max(14, surfacePct - 6);
    const chatWidth = theme.chatMaxWidth === 'full' ? '100%' : `${theme.chatMaxWidth}px`;
    const glassBlurVal = theme.glassEnabled ? `${theme.glassBlur}px` : '0px';

    if (modePresets.forced) {
      parts.push(`html[data-prismdeck="on"] {
${buildTokenDeclarations(modePresets.forced, theme.accentColor)}
  color-scheme: ${modePresets.forced.appearance};
}`);
    } else {
      parts.push(`html[data-prismdeck="on"][data-prism-host-theme="dark"],
html[data-prismdeck="on"]:not([data-prism-host-theme]) {
${buildTokenDeclarations(modePresets.dark, theme.accentColor)}
  color-scheme: dark;
}
html[data-prismdeck="on"][data-prism-host-theme="light"] {
${buildTokenDeclarations(modePresets.light, theme.accentColor)}
  color-scheme: light;
}`);
    }

    const resolvedFontSans = theme.fontSans || DEFAULT_FONT_SANS;
    const resolvedFontMono = theme.fontMono || DEFAULT_FONT_MONO;
    const glassBlurDecl = theme.glassEnabled
      ? 'backdrop-filter: blur(var(--prism-glass-blur)) saturate(165%) !important; -webkit-backdrop-filter: blur(var(--prism-glass-blur)) saturate(165%) !important;'
      : '';
    const searchBarGlassDecl = searchBar.enabled
      ? `background: color-mix(in srgb, var(--card) var(--prism-search-alpha, 34%), transparent) !important; backdrop-filter: blur(var(--prism-search-blur, 24px)) saturate(175%) !important; -webkit-backdrop-filter: blur(var(--prism-search-blur, 24px)) saturate(175%) !important;`
      : '';
    const searchBorderCss = buildSearchBorderCss(searchBar);

    parts.push(`html[data-prismdeck="on"] {
  --max-conversation-width: ${chatWidth};
  --prism-glass-blur: ${glassBlurVal};
  --prism-surface-alpha: ${surfacePct}%;
  --prism-sidebar-alpha: ${sidebarPct}%;
  --font-sans: ${resolvedFontSans};
  --font-mono: ${resolvedFontMono};
}

html[data-prismdeck="on"]:not([data-prismdeck-wallpaper="on"]) {
  background-color: var(--background) !important;
  color: var(--foreground);
}

html[data-prismdeck="on"][data-prismdeck-wallpaper="on"] {
  background: transparent !important;
  background-color: transparent !important;
}

html[data-prismdeck="on"][data-prismdeck-wallpaper="on"] > body {
  background: transparent !important;
  background-color: transparent !important;
  color: var(--foreground, inherit);
}

/* Preset-themed accent & subtle frosted scrollbars across all dashboards */
html[data-prismdeck="on"] ::selection {
  background: color-mix(in srgb, var(--prism-accent, #38BDF8) 36%, transparent);
}
html[data-prismdeck="on"] ::-webkit-scrollbar {
  width: 7px;
  height: 7px;
}
html[data-prismdeck="on"] ::-webkit-scrollbar-track {
  background: transparent;
}
html[data-prismdeck="on"] ::-webkit-scrollbar-thumb {
  background: color-mix(in srgb, var(--prism-accent, #38BDF8) 34%, rgba(148, 163, 184, 0.25));
  border-radius: 999px;
}

/* Keep xterm terminals crisp & GPU-isolated */
html[data-prismdeck="on"] .xterm,
html[data-prismdeck="on"] .xterm * {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

/* Universal Glass Search Bar / Command Palette Enhancer */
html[data-prismdeck="on"] :is(
  input[type="search"],
  [role="searchbox"],
  [role="combobox"][aria-label*="Search" i],
  [data-testid="search-input"]
) {
  ${searchBarGlassDecl}
  ${searchBorderCss}
  border-radius: var(--prism-search-radius, 20px) !important;
}

${buildPlatformCssRules({ glassBlurDecl, searchBarGlassDecl, searchBorderCss })}`);
  }

  if (theme.customCssEnabled && cleanCustomInput.trim()) {
    parts.push(`/* Custom CSS */\n${sanitizeCss(cleanCustomInput)}`);
  }

  const out = parts.join('\n\n');
  if (compiledCssCache.size >= COMPILED_CSS_CACHE_MAX) {
    const firstKey = compiledCssCache.keys().next().value;
    compiledCssCache.delete(firstKey);
  }
  compiledCssCache.set(cacheKey, out);
  return out;
}

/**
 * Compiles lightweight frosted-glass CSS for Antigravity Swarm sidecar iframes.
 */
export function compileSwarmCss(rawConfig) {
  const config = validateConfig(rawConfig);
  if (!config.theme.enabled) return '';
  const preset = getPreset(config.theme.preset);
  const accent = config.theme.accentColor || preset.tokens['--primary'] || '#38BDF8';
  const blurPx = config.theme.glassEnabled ? config.theme.glassBlur : 0;
  const alphaPct = Math.round(config.theme.surfaceOpacity * 100);
  return `
html, body {
  background: transparent !important;
  color: ${preset.tokens['--foreground']} !important;
}
[class*="card"], [class*="panel"], [class*="board"] {
  background: color-mix(in srgb, ${preset.tokens['--card']} ${alphaPct}%, transparent) !important;
  backdrop-filter: blur(${blurPx}px) saturate(165%) !important;
  border-color: ${accent}33 !important;
}
`;
}
