import crypto from 'node:crypto';
import { THEMES } from '../../shared/themes.ts';
import { resolveAppLook, sanitizeCss } from '../config/schema.mjs';
import { adapterCss } from '../platforms/adapters/index.mjs';

/**
 * Livery theme compiler v2.1: takeover by default.
 *
 * The engine emits one static sheet per platform. It never targets app class names. It styles:
 *   - html/body transparent, one wallpaper layer per window (#livery-wallpaper),
 *   - [data-livery-clear]   opaque app containers found by the runtime sweep -> transparent,
 *   - [data-livery-region]  nav (one continuous panel), content, header, composer, search,
 *   - [data-livery-keep]    preserved surfaces: code (readable backing) and menus (solid glass),
 *   - [data-livery-sel]     selected rows / active tabs, re-tinted to the theme,
 *   - [data-livery-ink]     text whose own colour failed 4.5:1, recoloured to the region palette.
 *
 * The runtime adds a second, dynamic sheet: the app's own design tokens re-declared with theme
 * values, and per-region text colours computed from the wallpaper's luminance grid.
 * Blur exists only on the nav panel and the composer (plus the corner panel): at most 3.
 */
export const RUNTIME_PROTOCOL = 5;

const P = 'html[data-livery="on"]';

export function themeById(id) {
  return THEMES.find((t) => t.id === id) || THEMES[0];
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** [r,g,b,a] from #hex, rgb() or rgba(). */
export function parseRgba(str) {
  const s = String(str || '').trim();
  const hex = hexToRgb(s);
  if (hex) return [...hex, 1];
  const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/i.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  return null;
}

export function parseColor(str) {
  if (Array.isArray(str)) return str;
  const c = parseRgba(str);
  return c ? c.slice(0, 3) : null;
}

export function relativeLuminance([r, g, b]) {
  const f = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Average colour of every hex colour stop in a CSS background string. */
export function averageWallColor(wall) {
  const hexes = String(wall || '').match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
  const rgbs = hexes.map(hexToRgb).filter(Boolean);
  if (!rgbs.length) return [16, 16, 16];
  const sum = rgbs.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
  return sum.map((v) => Math.round(v / rgbs.length));
}

/** Resolves everything the CSS and the runtime need for one platform. ctx: { degraded, onBattery, batterySaver } */
export function resolveLook(config, platformId, ctx = {}) {
  const look = resolveAppLook(config, platformId);
  const t = themeById(look.themeId);
  let blur = look.blur;
  if (ctx.onBattery && ctx.batterySaver !== false) blur = Math.min(blur, 8);
  return {
    platformId,
    theme: t,
    themeId: t.id,
    backdrop: look.backdrop,
    wallpaper: look.backdrop ? look.wallpaper : 'theme',
    opacity: look.opacity / 100,
    blur,
    dim: look.dim / 100,
    degraded: Boolean(ctx.degraded),
  };
}

/** A dominant wallpaper colour, darkened so a tinted glass panel stays calm. */
export function autoTint(rgb) {
  const [r, g, b] = rgb || [40, 36, 60];
  const k = Math.min(1, 70 / Math.max(r, g, b, 1));
  return [Math.round(r * k), Math.round(g * k), Math.round(b * k)];
}

function surface(s, wallRgb, degraded) {
  const rgb = s.tint === 'auto' ? autoTint(wallRgb) : s.tint.split(',').map(Number);
  const glass = s.style === 'glass' && !degraded;
  // A glass surface that loses its blur (low-power mode) gets a firmer tint instead.
  const alpha = glass || s.style === 'solid' ? s.alpha : Math.max(s.alpha, 0.72);
  return { glass, rgb, alpha, blur: glass ? s.blur : 0 };
}

/** The theme as the runtime needs it (numbers, not CSS). */
export function runtimeTheme(L, wallRgb) {
  const t = L.theme;
  const menu = parseRgba(t.menu) || [24, 24, 24, 0.96];
  const line = parseRgba(t.line) || [255, 255, 255, 0.12];
  return {
    id: t.id,
    kind: t.kind,
    wallLuma: t.wallLuma,
    nav: surface(t.nav, wallRgb, L.degraded),
    composer: surface(t.composer, wallRgb, L.degraded),
    menu: menu.slice(0, 3),
    menuAlpha: menu[3],
    accent: parseColor(t.accent) || [255, 255, 255],
    line: line.slice(0, 3),
    lineAlpha: line[3],
    light: parseColor(t.light) || [255, 255, 255],
    dark: parseColor(t.dark) || [17, 17, 17],
    prefer: t.prefer,
    scanlines: Boolean(t.scanlines) && !L.degraded,
  };
}

const SELECTED = ':is([aria-selected="true"], [aria-current]:not([aria-current="false"]), [data-state="active"], [data-active="true"], [data-selected="true"], .active, .selected, .is-active, .is-selected)';
const INNER = ':is(div, form, fieldset, section, textarea, input, [contenteditable], .ProseMirror, p, span, label)';

function rules(L) {
  const t = L.theme;
  const card = t.card ? `border: ${t.card} !important;` : '';
  return `
${P} {
  --lv-accent: ${t.accent};
  --lv-on-accent: ${t.onAccent};
  --lv-line: ${t.line};
  --lv-wall: ${t.wall};
  --lv-menu: ${t.menu};
  --lv-hover: color-mix(in srgb, var(--lv-text) 9%, transparent);
  --lv-sel: color-mix(in srgb, var(--lv-text) 15%, transparent);
  --lv-nav-edge: ${t.nav.shadow};
  --lv-comp-border: ${t.composer.border};
  --lv-comp-shadow: ${t.composer.shadow};
  --lv-comp-radius: ${t.composer.radius}px;
  accent-color: ${t.accent};
  caret-color: ${t.accent};
}
${P}, ${P} body { background: transparent !important; background-color: transparent !important; background-image: none !important; }
${P} body { isolation: isolate; color: var(--lv-text); }

/* Leftover opaque containers found by the sweep. */
${P} [data-livery-clear] { background: transparent !important; background-color: transparent !important; background-image: none !important; box-shadow: none !important; border-color: var(--lv-line) !important; }
${P} [data-livery-clear="sticky"] { background: var(--lv-sticky) !important; }
${P} [data-livery-clear]:is(a, button, [role="button"], [role="option"], [role="treeitem"], [role="menuitem"], [role="tab"], [role="row"], li):hover { background: var(--lv-hover) !important; }
${P} [data-livery-region="nav"] :is(a, button, [role="button"], [role="treeitem"], [role="option"], [role="link"]):not([data-livery-sel]):hover { background-color: var(--lv-hover) !important; }
${P} [data-livery-clear]${SELECTED} { background: var(--lv-sel) !important; background-image: none !important; }
${P} [data-livery-ink] { color: var(--lv-text) !important; }
${P} [data-livery-ink="muted"] { color: var(--lv-muted) !important; }
${P} [data-livery-ink="clip"], ${P} [data-livery-ink="clip"] * { color: var(--lv-muted) !important; -webkit-text-fill-color: var(--lv-muted) !important; background-image: none !important; }
${P} [data-livery-ink="dark"] { color: #111 !important; }
${P} [data-livery-ink="light"] { color: #fff !important; }

/* Navigation: one continuous panel, no inner backgrounds, no seams. */
${P} [data-livery-region="nav"] { background: var(--lv-nav-bg) !important; background-image: none !important; backdrop-filter: var(--lv-nav-filter) !important; -webkit-backdrop-filter: var(--lv-nav-filter) !important; box-shadow: var(--lv-nav-edge) !important; border-color: transparent !important; color: var(--lv-text) !important; text-shadow: none !important; }
${P} [data-livery-region="nav"] :is(hr, [role="separator"]) { background: var(--lv-line) !important; border-color: var(--lv-line) !important; }

/* Content shows the wallpaper; readable text through the contrast step. */
${P} [data-livery-region="content"] { background: transparent !important; color: var(--lv-text) !important; }
${P} [data-livery-region="header"] { background: transparent !important; box-shadow: none !important; border-color: var(--lv-line) !important; color: var(--lv-text) !important; }

/* Composer and search: one glass box, every inner layer transparent. */
${P} [data-livery-region="composer"] { background: var(--lv-comp-bg) !important; background-image: none !important; backdrop-filter: var(--lv-comp-filter) !important; -webkit-backdrop-filter: var(--lv-comp-filter) !important; border: var(--lv-comp-border) !important; box-shadow: var(--lv-comp-shadow) !important; border-radius: var(--lv-comp-radius) !important; color: var(--lv-text) !important; text-shadow: none !important; }
${P} [data-livery-region="search"] { background: var(--lv-search-bg) !important; background-image: none !important; border: var(--lv-comp-border) !important; box-shadow: none !important; border-radius: calc(var(--lv-comp-radius) * .6) !important; color: var(--lv-text) !important; text-shadow: none !important; }
${P} :is([data-livery-region="composer"], [data-livery-region="search"]) ${INNER}:not([data-livery-keep]) { background-color: transparent !important; background-image: none !important; box-shadow: none !important; border-color: transparent !important; }
${P} :is([data-livery-region="composer"], [data-livery-region="search"]) :is(textarea, input, [contenteditable], .ProseMirror, p) { color: var(--lv-text) !important; }
${P} :is([data-livery-region="composer"], [data-livery-region="search"]) :is(textarea, input)::placeholder { color: var(--lv-muted) !important; opacity: 1 !important; }
${P} [data-livery-region="composer"] [data-placeholder]::before, ${P} [data-livery-region="composer"] .placeholder { color: var(--lv-muted) !important; }
${P} [data-livery-region="composer"] :is(button[data-testid="send-button"], button[type="submit"], button[aria-label*="Send" i]):not(:disabled) { background: var(--lv-accent) !important; color: var(--lv-on-accent) !important; }

/* Preserved: code, terminals, editors and diffs keep a readable backing. */
${P} [data-livery-keep="code"] { background-color: rgba(10,10,14,.8) !important; text-shadow: none !important; }
${P} [data-livery-keep="code-light"] { background-color: rgba(255,255,255,.92) !important; text-shadow: none !important; }
${P} :not(pre) > code { background-color: var(--lv-code-inline) !important; text-shadow: none !important; }
/* Preserved: menus, popovers, tooltips, dialogs and toasts are solid glass. */
${P} [data-livery-keep="menu"] { background: var(--lv-menu) !important; background-image: none !important; color: var(--lv-menu-text) !important; border-color: var(--lv-line) !important; text-shadow: none !important; ${card} }

${P} ::selection { background: color-mix(in srgb, var(--lv-accent) 40%, transparent); }
${P} :focus-visible { outline-color: var(--lv-accent) !important; }
${P} ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--lv-text) 24%, transparent) !important; border-radius: 99px; }
${P} ::-webkit-scrollbar-track, ${P} ::-webkit-scrollbar-corner { background: transparent !important; }
${t.glow ? `${P} [data-livery-region="composer"]:focus-within { box-shadow: var(--lv-comp-shadow), 0 0 26px color-mix(in srgb, var(--lv-accent) 45%, transparent) !important; }` : ''}

/* Runtime layers. All static; the wallpaper is one layer behind everything. */
#livery-wallpaper { position: fixed !important; inset: 0 !important; z-index: -1 !important; pointer-events: none !important; overflow: hidden !important; contain: strict; background: var(--lv-wall); }
#livery-wallpaper > .lv-media { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; }
#livery-wallpaper > .lv-media.lv-on { opacity: var(--lv-wall-opacity, 1); }
#livery-wallpaper > .lv-shade { position: absolute; inset: 0; background: rgba(0,0,0,var(--lv-dim, 0)); }
#livery-wallpaper > .lv-fill { position: absolute; inset: -6%; width: 112%; height: 112%; object-fit: cover; filter: blur(32px) saturate(120%); opacity: .9; }
#livery-fx { position: fixed !important; z-index: 2147483000 !important; pointer-events: none !important; contain: strict; background: repeating-linear-gradient(0deg, rgba(0,0,0,.2) 0 1px, transparent 1px 3px); }`;
}

export function hashKey(obj) {
  return crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

const cssCache = new Map();

/** Compiles the static stylesheet for one platform. Cached by theme + platform + custom CSS. */
export function compileThemeCss(config, platformId = '', customCss = '', ctx = {}) {
  const L = resolveLook(config, platformId, ctx);
  const key = hashKey({ t: L.theme.id, p: platformId, customCss, v: RUNTIME_PROTOCOL });
  const hit = cssCache.get(key);
  if (hit) return { css: hit, hash: key, look: L };
  const css = [
    `/* Livery 2.1 · ${L.theme.name} · ${platformId || 'generic'} */`,
    rules(L),
    adapterCss(platformId),
    customCss ? `/* custom */\n${sanitizeCss(customCss)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  if (cssCache.size > 64) cssCache.clear();
  cssCache.set(key, css);
  return { css, hash: key, look: L };
}

/** Antigravity's Swarm sidecar iframes only get a minimal transparent-background sheet. */
export function compileSwarmCss(config) {
  if (config.enabled === false) return '';
  return 'html, body { background: transparent !important; }';
}

export { THEMES };
