import crypto from 'node:crypto';
import { FONTS, THEMES } from '../../shared/themes.ts';
import { resolveAppLook, sanitizeCss } from '../config/schema.mjs';
import { platformVarOverrides } from './hints.mjs';

/**
 * Livery theme compiler v2.
 *
 * Emits, for one platform:
 *   1. CSS custom properties on html[data-livery="on"]
 *   2. role rules ([data-livery-role=…], tagged by Smart Mode in the runtime)
 *   3. small per-platform variable overrides
 *   4. tweak rules
 *   5. static effect rules (no animation anywhere)
 *
 * Blur is only ever applied through [data-livery-blur="1"], which the runtime puts on at most three
 * non-nested surfaces. Large containers get tint only.
 */
export const ROLES_VERSION = 4;
export const BLUR_SURFACE_CAP = 3;

const P = 'html[data-livery="on"]';
const CHAT_WIDTH = { narrow: '640px', normal: '', wide: '1040px', full: '100%' };
const CODE_EXCLUDE = ':not(pre, pre *, code, code *, kbd, samp, .monaco-editor, .monaco-editor *, .xterm, .xterm *, [class*="mono"], [class*="mono"] *, [class*="code"] *)';

export const GRAIN_URI = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#n)" opacity=".55"/></svg>')}")`;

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

/** Average colour of every hex colour stop in a CSS background string. */
export function averageWallColor(wall) {
  const hexes = String(wall || '').match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g) || [];
  const rgbs = hexes.map(hexToRgb).filter(Boolean);
  if (!rgbs.length) return [16, 16, 16];
  const sum = rgbs.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]);
  return sum.map((v) => Math.round(v / rgbs.length));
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

export function parseColor(str) {
  if (Array.isArray(str)) return str;
  const s = String(str || '').trim();
  const hex = hexToRgb(s);
  if (hex) return hex;
  const m = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  return null;
}

/**
 * Smallest black or white scrim alpha that brings `text` to 4.5:1 over `backdrop`.
 * Returns { color: 'r,g,b', alpha }.
 */
export function scrimFor(text, backdrop) {
  const t = parseColor(text) || [255, 255, 255];
  const bg = parseColor(backdrop) || [16, 16, 16];
  if (contrastRatio(t, bg) >= 4.5) return { color: '0,0,0', alpha: 0 };
  const towards = relativeLuminance(t) > 0.5 ? [0, 0, 0] : [255, 255, 255];
  for (let a = 0.05; a <= 0.95; a += 0.05) {
    const mixed = bg.map((v, i) => v * (1 - a) + towards[i] * a);
    if (contrastRatio(t, mixed) >= 4.5) return { color: towards.join(','), alpha: Math.round(a * 100) / 100 };
  }
  return { color: towards.join(','), alpha: 0.95 };
}

function edgeShadow(edge, t, accent) {
  if (edge === 'specular') return `inset 0 1px 0 rgba(255,255,255,${t.light ? 0.9 : 0.32}), 0 0 0 1px rgba(${t.light ? '0,0,0,.08' : '255,255,255,.12'})`;
  if (edge === 'hairline') return `0 0 0 1px rgba(${t.light ? '0,0,0,.18' : '255,255,255,.22'})`;
  if (edge === 'glow') return `0 0 0 1px ${accent}88, 0 0 24px ${accent}44`;
  return 'none';
}

/** Day/night: the theme id to use right now (07:00–19:00 is day). */
export function dayNightThemeId(themeId, enabled, now = new Date()) {
  if (!enabled) return themeId;
  const t = themeById(themeId);
  const h = now.getHours();
  const day = h >= 7 && h < 19;
  if (day) return t.light ? t.id : 'daylight';
  return t.light ? 'clear' : t.id;
}

/**
 * Resolves everything the CSS and the runtime need for one platform.
 * ctx: { degraded, onBattery, batterySaver, now }
 */
export function resolveLook(config, platformId, ctx = {}) {
  const look = resolveAppLook(config, platformId);
  const themeId = dayNightThemeId(look.themeId, look.tweaks.autoDayNight, ctx.now);
  const t = themeById(themeId);
  const w = look.tweaks;
  const accent = w.accent === 'theme' ? t.accent : w.accent;
  const radius = w.radius === 'theme' ? t.radius : w.radius;
  const fontId = w.font === 'theme' ? t.font : w.font;
  let blur = look.blur;
  if (ctx.degraded) blur = Math.round(blur * 0.6);
  if (ctx.onBattery && ctx.batterySaver !== false) blur = Math.min(blur, 12);
  const effectsOff = Boolean(ctx.degraded);
  return {
    platformId,
    theme: t,
    themeId: t.id,
    tweaks: w,
    accent,
    radius,
    fontId,
    fontCss: FONTS[fontId]?.css || FONTS.geist.css,
    blur,
    alpha: look.glass / 100,
    dim: look.dim,
    edge: look.edge,
    wallpaper: look.wallpaper,
    effects: {
      grain: !effectsOff && w.grain,
      scanlines: !effectsOff && w.scanlines,
      vignette: !effectsOff && w.vignette,
      glow: !effectsOff && w.glow,
    },
  };
}

function varsBlock(L) {
  const t = L.theme;
  const a = L.alpha;
  const lines = [
    `--lv-text: ${t.text}`,
    `--lv-muted: ${t.muted}`,
    `--lv-accent: ${L.accent}`,
    `--lv-on-accent: ${t.onAccent}`,
    `--lv-glass: rgba(${t.glass},${a.toFixed(2)})`,
    `--lv-glass-strong: rgba(${t.glass},${Math.min(0.95, a + 0.1).toFixed(2)})`,
    `--lv-glass-solid: rgba(${t.glass},${Math.max(a, 0.86).toFixed(2)})`,
    `--lv-tint: rgba(${t.glass},${(a * 0.6).toFixed(3)})`,
    `--lv-tint-strong: rgba(${t.glass},${Math.min(0.9, a + 0.06).toFixed(2)})`,
    `--lv-line: ${t.light ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.12)'}`,
    `--lv-blur: ${L.blur}px`,
    `--lv-radius: ${L.radius}px`,
    `--lv-font: ${L.fontCss}`,
    `--lv-edge: ${edgeShadow(L.edge, t, L.accent)}`,
    `--lv-fs: ${L.tweaks.fontSize}px`,
    `--lv-lh: ${L.tweaks.lineHeight}`,
    `--lv-wall: ${t.wall}`,
    `--lv-dim: ${(L.dim / 100).toFixed(2)}`,
    `accent-color: ${L.accent}`,
    `caret-color: ${L.accent}`,
    `color-scheme: ${t.light ? 'light' : 'dark'}`,
  ];
  return `${P} {\n  ${lines.join(';\n  ')};${platformVarOverrides(L.platformId)}\n}`;
}

function roleRules() {
  const r = (role) => `${P} [data-livery-role="${role}"]`;
  return `
${P}, ${P} body { background: transparent !important; background-color: transparent !important; }
${P} body { color: var(--lv-text); isolation: isolate; }
${P} body :is(p, li, h1, h2, h3, h4, h5, h6, blockquote, label, textarea, input, [contenteditable="true"])${CODE_EXCLUDE},
${P} :is([data-livery-role="sidebar"], [data-livery-role="task-panel"], [data-livery-role="header"]) :is(a, span, button:not(:disabled))${CODE_EXCLUDE} { color: var(--lv-text) !important; }
${P} :is([data-livery-role="sidebar"], [data-livery-role="composer"], [data-livery-role="task-panel"]) { color: var(--lv-text) !important; }
${r('app-bg')} { background-color: transparent !important; background-image: none !important; }
${r('sidebar')}, ${r('task-panel')} { background: var(--lv-glass) !important; border-color: var(--lv-line) !important; }
${r('composer')} { background: var(--lv-glass-strong) !important; border-radius: var(--lv-radius) !important; box-shadow: var(--lv-edge) !important; border-color: var(--lv-line) !important; }
${r('composer')} :is(textarea, [contenteditable="true"], .ProseMirror, input) { background: transparent !important; background-color: transparent !important; }
${r('search')} { background: var(--lv-tint-strong) !important; border-radius: calc(var(--lv-radius) * .75) !important; box-shadow: var(--lv-edge) !important; border-color: var(--lv-line) !important; }
${r('search')} input { background: transparent !important; }
${r('header')} { background: var(--lv-tint) !important; }
${r('card')} { background: var(--lv-tint) !important; border-color: var(--lv-line) !important; }
${r('modal')}, ${r('menu')} { background: var(--lv-glass-solid) !important; color: var(--lv-text); border-color: var(--lv-line) !important; }
${r('bubble-ai')} { background: transparent !important; }
${r('bubble-ai')} a { color: var(--lv-accent) !important; }
${P} [data-livery-blur="1"] { backdrop-filter: blur(var(--lv-blur)) saturate(140%) !important; -webkit-backdrop-filter: blur(var(--lv-blur)) saturate(140%) !important; }
${r('composer')} :is(button[data-testid="send-button"], button[type="submit"], button[aria-label*="Send" i]):not(:disabled) { background: var(--lv-accent) !important; color: var(--lv-on-accent) !important; }
${P} ::selection { background: color-mix(in srgb, var(--lv-accent) 38%, transparent); }
${P} :focus-visible { outline-color: var(--lv-accent) !important; }
${P} ::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--lv-text) 22%, transparent) !important; border-radius: 99px; }
${P} ::-webkit-scrollbar-track { background: transparent !important; }`;
}

function bubbleRule(L) {
  const sel = `${P} [data-livery-role="bubble-user"]`;
  switch (L.tweaks.bubble) {
    case 'accent':
      return `${sel} { background: var(--lv-accent) !important; color: var(--lv-on-accent) !important; border-radius: var(--lv-radius) !important; }\n${sel} * { color: inherit !important; }`;
    case 'outline':
      return `${sel} { background: transparent !important; border: 1px solid var(--lv-accent) !important; border-radius: var(--lv-radius) !important; }`;
    case 'none':
      return `${sel} { background: transparent !important; border-color: transparent !important; box-shadow: none !important; }`;
    default:
      return `${sel} { background: var(--lv-glass-strong) !important; box-shadow: var(--lv-edge) !important; border-radius: var(--lv-radius) !important; }`;
  }
}

function tweakRules(L) {
  const w = L.tweaks;
  const r = (role) => `${P} [data-livery-role="${role}"]`;
  const out = [bubbleRule(L)];

  // Font on text containers only, never on code.
  out.push(`${P} body,
${P} body :is(p, li, h1, h2, h3, h4, h5, h6, blockquote, td, th, label, button, textarea, input, [contenteditable="true"], .prose, .markdown, .font-sans, [class*="font-sans"], .font-claude-message, [class*="font-ui"])${CODE_EXCLUDE} { font-family: var(--lv-font) !important; }`);

  if (w.fontSize !== 14 || w.lineHeight !== 1.55) {
    out.push(`${r('bubble-ai')}, ${r('bubble-user')}, ${r('composer')} :is(textarea, [contenteditable="true"]) { font-size: var(--lv-fs) !important; line-height: var(--lv-lh) !important; }
${r('bubble-ai')} :is(p, li, h1, h2, h3, h4, blockquote)${CODE_EXCLUDE} { font-size: inherit !important; line-height: inherit !important; }`);
  }

  if (w.sidebar === 'auto' && !w.zen) {
    out.push(`${r('sidebar')} { width: 60px !important; min-width: 60px !important; max-width: 60px !important; overflow: hidden !important; transition: width .18s ease, min-width .18s ease, max-width .18s ease; }
${r('sidebar')}:hover { width: 280px !important; min-width: 280px !important; max-width: 280px !important; }`);
  }
  if (w.sidebar === 'hidden' || w.zen) out.push(`${r('sidebar')} { display: none !important; }`);
  if (!w.taskPanel || w.zen) out.push(`${r('task-panel')} { display: none !important; }`);
  if (w.zen) out.push(`${r('header')}, ${r('upsell')}, ${r('disclaimer')}, ${r('model-picker')} { display: none !important; }`);

  const cw = CHAT_WIDTH[w.chatWidth];
  if (cw) {
    out.push(`${r('chat-column')} { max-width: ${cw} !important; }
${P} { --thread-content-max-width: ${cw} !important; --max-conversation-width: ${cw} !important; }`);
  }

  if (w.density === 'compact') {
    out.push(`${r('bubble-user')} { padding: 6px 12px !important; }
${r('bubble-ai')} :is(p, li)${CODE_EXCLUDE} { margin-block: .3em !important; }
${r('chat-column')} { row-gap: 6px !important; }
${r('composer')} { padding-block: 4px !important; }`);
  }

  if (w.composer === 'floating') {
    out.push(`${r('composer')} { border-radius: 26px !important; margin-bottom: 14px !important; transform: translateY(-6px); box-shadow: var(--lv-edge), 0 18px 50px rgba(0,0,0,.45) !important; }`);
  }

  if (w.hideUpgrade) out.push(`${r('upsell')} { display: none !important; }`);
  if (w.hideDisclaimer) out.push(`${r('disclaimer')} { display: none !important; }`);
  if (w.hideModelPicker) out.push(`${r('model-picker')} { display: none !important; }`);
  return out.join('\n');
}

function effectRules(L) {
  if (!L.effects.glow) return '';
  return `${P} [data-livery-role="bubble-ai"] { text-shadow: 0 0 12px ${L.accent}88; }
${P} [data-livery-role="composer"] { box-shadow: var(--lv-edge), 0 0 30px ${L.accent}55 !important; }`;
}

/** Styles for the runtime-owned wallpaper and effects layers. All static. */
function layerRules(L) {
  return `
#livery-wallpaper { position: fixed !important; inset: 0 !important; z-index: -1 !important; pointer-events: none !important; overflow: hidden !important; contain: strict; background: var(--lv-wall); }
#livery-wallpaper > img, #livery-wallpaper > video { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
#livery-wallpaper > .lv-shade { position: absolute; inset: 0; background: ${L.effects.vignette ? 'radial-gradient(120% 90% at 50% 45%, transparent 55%, rgba(0,0,0,.45)), ' : ''}rgba(var(--lv-scrim-rgb, 0,0,0), var(--lv-shade, var(--lv-dim))); }
#livery-fx { position: fixed !important; inset: 0 !important; z-index: 2147483000 !important; pointer-events: none !important; contain: strict; }
#livery-fx > .lv-grain { position: absolute; inset: 0; background-image: ${GRAIN_URI}; opacity: .22; mix-blend-mode: overlay; }
#livery-fx > .lv-scan { position: absolute; inset: 0; background: repeating-linear-gradient(0deg, rgba(0,0,0,.22) 0 1px, transparent 1px 3px); }`;
}

export function hashKey(obj) {
  return crypto.createHash('sha1').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

const cssCache = new Map();

/**
 * Compiles the full stylesheet for one platform.
 * Cached by hash(resolved look + platform + custom CSS + rolesVersion).
 */
export function compileThemeCss(config, platformId = '', customCss = '', ctx = {}) {
  const L = resolveLook(config, platformId, ctx);
  const key = hashKey({ L: { ...L, theme: L.theme.id }, customCss, rv: ROLES_VERSION });
  const hit = cssCache.get(key);
  if (hit) return { css: hit, hash: key, look: L };
  const css = [
    `/* Livery r${ROLES_VERSION} · ${L.theme.name} · ${platformId || 'generic'} */`,
    varsBlock(L),
    roleRules(),
    tweakRules(L),
    effectRules(L),
    layerRules(L),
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

export { THEMES, FONTS };
