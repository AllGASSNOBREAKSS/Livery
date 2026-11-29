import { contrast, css, lum, mix, parse, toHslChannels } from "./color"
import type { Adapter, Look, Region, RGB, RuntimeTheme, Wall } from "./types"

/**
 * Takeover engine. Replaces v2.0's role tagging.
 *
 * 1. Tokens: every CSS custom property the app defines is classified by name (surface, menu, text,
 *    muted, border, accent) and re-declared with theme values in our dynamic sheet.
 * 2. Regions: nav (left column), content, header, composer, search. Adapter selectors first,
 *    geometry second. Never broad [class*=sidebar] matches.
 * 3. Sweep: visible elements with an opaque background (alpha > .15) or a gradient, larger than
 *    24×24, get data-livery-clear. Preserved: media, code/terminals/editors (readable backing),
 *    menus/popovers/dialogs (solid glass). Text whose own colour fails 4.5:1 gets data-livery-ink.
 * 4. Contrast: the wallpaper's 32×18 luma grid gives the backdrop under each region; each region
 *    gets the text palette that passes 4.5:1, raising the dim or the tint until it does.
 *
 * Work runs in idle slices of at most 8 ms. Never throws into the host.
 */
const P = 'html[data-livery="on"]'
const REG = "data-livery-region"
const CLEAR = "data-livery-clear"
const KEEP = "data-livery-keep"
const INK = "data-livery-ink"
const OURS = "#livery-wallpaper, #livery-fx, #livery-panel-host"
const MEDIA = "img, video, canvas, svg, picture, iframe, object, embed, [class*='avatar' i]"
const CODE = "pre, .xterm, .monaco-editor, .monaco-diff-editor, [class*='terminal' i][class*='xterm' i]"
const MENU = "[role=menu], [role=listbox], [role=dialog], [role=alertdialog], [role=tooltip], [data-radix-popper-content-wrapper] > *, .monaco-menu-container, .context-view .monaco-menu, .monaco-hover, .suggest-widget, [data-sonner-toast], [data-popover-content], [data-side][data-state=open][role]"
const SLICE_MS = 5
/** Aim above 4.5:1: the 32×18 grid is coarse, real pixels under a line of text can be brighter. */
const TARGET = 5.2

type Ctx = { adapter: Adapter; theme: RuntimeTheme; wall: Wall; look: Look; hostDark: boolean; onReport: (r: Record<string, number>) => void; ensureStatic?: () => void }
let ctx: Ctx | null = null
let sheet: CSSStyleSheet | null = null
let styleEl: HTMLStyleElement | null = null

const ric: (cb: (d: { timeRemaining(): number }) => void) => number =
  (globalThis as any).requestIdleCallback?.bind(globalThis) ?? ((cb: any) => setTimeout(() => cb({ timeRemaining: () => SLICE_MS }), 50) as unknown as number)
const cic: (h: number) => void = (globalThis as any).cancelIdleCallback?.bind(globalThis) ?? ((h: number) => clearTimeout(h))

// ---------------------------------------------------------------- tokens

type Cls = "surface" | "menu" | "text" | "muted" | "border" | "accent" | "onAccent"
type Fmt = "color" | "hsl" | "rgb" | "rgbc"
type Tok = { name: string; cls: Cls; fmt: Fmt }
let tokens: { bySel: Map<string, Tok[]>; text: Tok[] } = { bySel: new Map(), text: [] }

const SKIP_NAME = /scrollbar|shadow|code|syntax|terminal|editor|diff|hljs|shiki|chart|graph|avatar|error|warning|danger|success|destructive|caution|notice|info|selection|highlight|caret|cursor|ring-offset|gradient|minimap|debug|testing|merge|git|symbol|keybinding|badge|progress|charts|livery|lv-|tw-|radix|z-index|font|size|width|height|radius|spacing|duration|ease|opacity|max-|min-|gap|padding|margin|inset|offset|columns|basis|leading|line-height|tracking|weight|blur|scale|translate|rotate|delay|transition|animation|layout|grid|flex/i
const KW: [Cls, RegExp][] = [
  ["surface", /bg|background|surface|sidebar|panel|card|composer|input|main|elevated|canvas|sheet|backdrop|page|shell|base(?!line)/g],
  ["text", /fg|foreground|text|content|label(?!s)|icon/g],
  ["border", /border|divider|line|stroke|outline|ring|separator/g],
  ["accent", /accent|brand|link|button/g],
]
const MUTED = /muted|secondary|tertiary|quaternary|subtle|placeholder|disabled|weak|faint|soft|description|hint|-[2-9]00\b|-dim/
const MENUISH = /popover|menu|dropdown|tooltip|dialog|modal|toast|overlay|float|hover-?card|context|widget|quick-?input|notification/
const PRIMARY = /^--(color-)?primary(-color|-default|-base|-500)?$/

export function classify(name: string): Cls | null {
  const n = name.toLowerCase()
  if (SKIP_NAME.test(n)) return null
  if (PRIMARY.test(n)) return "accent"
  if (/^--(color-)?primary-(foreground|fg|text|content)$/.test(n) || /on-?(accent|primary|brand)/.test(n)) return "onAccent"
  // A name that starts with its role wins (--text-strong-base is text, not a "base" surface);
  // otherwise the last role keyword wins (--vscode-sideBar-foreground is text).
  const bare = n.replace(/^--(?:(?:color|colors|c|theme|ui|v\d+|token|tokens|sys|tw|app)-)*/, "")
  if (/^(text|fg|foreground|icon)(-|$)/.test(bare)) return MUTED.test(n) || /^icon/.test(bare) ? "muted" : "text"
  if (/^(border|divider|stroke|outline|separator)(-|$)/.test(bare)) return "border"
  let best: Cls | null = null, at = -1
  for (const [cls, re] of KW) { re.lastIndex = 0; let m: RegExpExecArray | null; while ((m = re.exec(n))) if (m.index >= at) { at = m.index; best = cls } }
  if (!best) return null
  if (best === "surface" && /button|accent|brand/.test(n)) return "accent"
  if (best === "text" && /button|accent|brand/.test(n) && !/link/.test(n)) return "onAccent"
  if (best === "surface" && MENUISH.test(n)) return "menu"
  if (best === "text" && MUTED.test(n)) return "muted"
  return best
}

function formatOf(raw: string): Fmt | null {
  const v = raw.trim()
  if (!v) return null
  if (/^-?[\d.]+(deg)?\s+[\d.]+%\s+[\d.]+%(\s*\/\s*[\d.]+%?)?$/.test(v)) return "hsl"
  if (/^\d{1,3}\s+\d{1,3}\s+\d{1,3}$/.test(v)) return "rgb"
  if (/^\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}$/.test(v)) return "rgbc"
  if (/^(#|rgb|hsl|hwb|lab|lch|oklab|oklch|color\(|color-mix|var\(|transparent$|white$|black$|[a-z]+$)/i.test(v)) {
    if (v.includes("var(")) return null
    const c = parse(v)
    return c ? "color" : null
  }
  return null
}

function resolveVar(raw: string, cs: CSSStyleDeclaration, depth = 0): string {
  const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(raw.trim())
  if (!m || depth > 6) return raw
  const v = cs.getPropertyValue(m[1]).trim() || (m[2] || "").trim()
  return v.includes("var(") ? resolveVar(v, cs, depth + 1) : v
}

/** Splits a selector list at top-level commas. */
function splitList(sel: string) {
  const out: string[] = []
  let depth = 0, start = 0
  for (let i = 0; i < sel.length; i++) {
    const ch = sel[i]
    if (ch === "(" || ch === "[") depth++
    else if (ch === ")" || ch === "]") depth--
    else if (ch === "," && depth === 0) { out.push(sel.slice(start, i).trim()); start = i + 1 }
  }
  out.push(sel.slice(start).trim())
  return out
}

/**
 * The usable part of a rule's selector list: Tailwind v4 declares its tokens on ":root, :host" and
 * some apps add "::backdrop"; those parts are dropped, the rest kept. Returns "" when nothing is left.
 */
function usableSelector(sel: string) {
  if (sel.length > 1200) return ""
  const parts = splitList(sel).filter((p) => p && !p.includes("::") && !p.includes(":host") && !p.includes("@") && p.length < 400)
  const ok = parts.filter((p) => { try { document.querySelector(p); return true } catch { return false } })
  return ok.join(", ")
}

/** Walks every readable stylesheet (and nested @media/@supports/@layer) for custom properties. */
export function collectTokens() {
  const bySel = new Map<string, Tok[]>()
  const text = new Map<string, Tok>()
  const html = document.documentElement
  const rootCs = getComputedStyle(html)
  const seen = new Set<string>()
  const add = (sel: string, style: CSSStyleDeclaration) => {
    let list: Tok[] | undefined
    for (let i = 0; i < style.length; i++) {
      const name = style[i]
      if (!name.startsWith("--")) continue
      const cls = classify(name)
      if (!cls) continue
      let raw = style.getPropertyValue(name).trim()
      if (raw.includes("var(")) raw = resolveVar(raw, rootCs)
      const fmt = formatOf(raw)
      if (!fmt) continue
      const key = `${sel}|${name}`
      if (seen.has(key)) continue
      seen.add(key)
      const tok = { name, cls, fmt }
      if (!list) { list = bySel.get(sel) || []; bySel.set(sel, list) }
      list.push(tok)
      if ((cls === "text" || cls === "muted") && !text.has(name)) text.set(name, tok)
    }
  }
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      if (r instanceof CSSStyleRule) {
        if (r.style.length && Array.from(r.style).some((n) => n.startsWith("--"))) { const sel = usableSelector(r.selectorText); if (sel) add(sel, r.style) }
        if (r.cssRules?.length) walk(r.cssRules)
      } else if ((r as CSSGroupingRule).cssRules) {
        if (r instanceof CSSMediaRule && !matchMedia(r.conditionText || r.media.mediaText).matches) continue
        walk((r as CSSGroupingRule).cssRules)
      }
    }
  }
  const sheets = [...Array.from(document.styleSheets), ...(document.adoptedStyleSheets || [])]
  for (const s of sheets) {
    if (s === sheet || (s.ownerNode as Element | null)?.id?.startsWith("livery")) continue
    try { walk(s.cssRules) } catch { /* cross-origin sheet */ }
  }
  for (const el of [html, document.body]) if (el?.style.length) add(el === html ? ":root" : "body", el.style)
  tokens = { bySel, text: [...text.values()] }
  return tokens
}

// ---------------------------------------------------------------- regions

let regionEls = new Map<Region, Element[]>()

function rect(el: Element) { return el.getBoundingClientRect() }
function visible(el: Element) { const r = rect(el); return r.width > 0 && r.height > 0 }

function firstMatch(sels: string[] | undefined, ok: (el: Element, r: DOMRect) => boolean) {
  for (const sel of sels || []) {
    let list: NodeListOf<Element>
    try { list = document.querySelectorAll(sel) } catch { continue }
    for (const el of list) { const r = rect(el); if (r.width && r.height && ok(el, r) && !el.closest(OURS)) return el }
  }
  return null
}

/** Outermost ancestor of the element at (x, y) that still satisfies `ok`. */
function outermostAt(x: number, y: number, ok: (r: DOMRect, el: Element) => boolean) {
  let hits: Element[] = []
  try { hits = document.elementsFromPoint(x, y) } catch { return null }
  const start = hits.find((e) => !e.closest(OURS) && e !== document.documentElement && e !== document.body)
  let best: Element | null = null
  for (let e: Element | null = start ?? null; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    if (ok(rect(e), e)) best = e
  }
  return best
}

function framed(el: Element) {
  const cs = getComputedStyle(el)
  return (parse(cs.backgroundColor)?.[3] ?? 0) > 0.02 || cs.borderTopWidth !== "0px" || cs.boxShadow !== "none" || cs.backgroundImage !== "none"
}

export function detectRegions() {
  const a = ctx?.adapter.regions || {}
  const W = innerWidth, H = innerHeight
  const out = new Map<Region, Element[]>()
  const editable = "textarea, [contenteditable]:not([contenteditable=false]), .ProseMirror, .monaco-editor textarea"

  const geo = (r: Region) => !ctx?.adapter.noGeometry?.includes(r)
  const navOk = (r: DOMRect, el: Element) => r.left <= 12 && r.width >= 120 && r.width <= 480 && r.height >= H * 0.55 && !el.querySelector("textarea, [contenteditable]:not([contenteditable=false])")
  const nav = firstMatch(a.nav, (el, r) => navOk(r, el)) ?? (geo("nav") ? [24, 72, 140].map((x) => outermostAt(x, H * 0.55, navOk)).find(Boolean) ?? null : null)
  if (nav) out.set("nav", [nav])
  const navRight = nav ? rect(nav).right : 0

  const contentOk = (r: DOMRect, el: Element) => r.left >= navRight - 12 && r.width >= (W - navRight) * 0.45 && r.width <= W - navRight + 16 && r.height >= H * 0.5 && el !== nav && !el.contains(nav)
  const content = firstMatch(a.content, (el, r) => contentOk(r, el)) ?? outermostAt(navRight + (W - navRight) / 2, H * 0.45, contentOk)
  if (content) out.set("content", [content])

  const headerOk = (r: DOMRect, el: Element) => r.top <= 2 && r.height >= 26 && r.height <= 96 && r.width >= W * 0.35 && !el.contains(nav) && !(content && el.contains(content))
  const header = firstMatch(a.header, (el, r) => headerOk(r, el)) ?? outermostAt(navRight + 60, 14, headerOk)
  if (header && header !== content) out.set("header", [header])

  // Composer: adapter, else climb from the bottom-most editable to its largest framed box.
  const compOk = (r: DOMRect) => r.width >= 200 && r.width < W * 0.96 && r.height < H * 0.6
  let composer = firstMatch(a.composer, (_el, r) => compOk(r))
  if (!composer) {
    const eds = Array.from(document.querySelectorAll(editable)).filter((e) => !e.closest(OURS) && !e.closest(MENU) && visible(e) && rect(e).top > H * 0.35 && rect(e).width >= 120)
    const ed = eds.sort((x, y) => rect(y).bottom - rect(x).bottom)[0]
    for (let e = ed?.parentElement ?? null, i = 0; e && i < 8 && e !== document.body; e = e.parentElement, i++) {
      if (nav && e.contains(nav)) break
      if (compOk(rect(e)) && framed(e)) composer = e
    }
  }
  if (composer) out.set("composer", [composer])

  // Search boxes: every visible search input outside the composer, framed up to 3 levels.
  const searches: Element[] = []
  const inputs = Array.from(document.querySelectorAll("input[type=search], [role=searchbox], input[placeholder]")).filter((i) =>
    !i.closest(OURS) && !(composer && composer.contains(i)) && visible(i) && (i.matches("input[type=search], [role=searchbox]") || /search|find|filter/i.test(i.getAttribute("placeholder") || "")))
  for (const sel of a.search || []) { try { for (const e of document.querySelectorAll(sel)) if (visible(e) && !inputs.includes(e)) inputs.push(e) } catch { /* bad selector */ } }
  for (const inp of inputs.slice(0, 6)) {
    let box: Element = inp
    for (let e = inp.parentElement, i = 0; e && i < 3; e = e.parentElement, i++) { const r = rect(e); if (r.height <= 64 && r.width <= W * 0.6 && framed(e)) box = e }
    searches.push(box)
  }
  if (searches.length) out.set("search", searches)

  // Apply marks; drop stale ones.
  const keep = new Set<Element>()
  for (const [region, els] of out) for (const el of els) { keep.add(el); if (el.getAttribute(REG) !== region) el.setAttribute(REG, region) }
  for (const el of document.querySelectorAll(`[${REG}]`)) if (!keep.has(el)) el.removeAttribute(REG)
  regionEls = out
  return out
}

export function regionRect(r: Region) { const el = regionEls.get(r)?.[0]; return el?.isConnected ? rect(el) : null }

// ---------------------------------------------------------------- contrast

type Palette = { text: RGB; muted: RGB; shadow: boolean; bg: RGB; worst?: RGB }
let gridData: Uint8Array | null = null
let gridKey = ""
let palettes = new Map<string, Palette>()
let dimFinal = 0
let navAlpha = 0, compAlpha = 0

function grid(wall: Wall): Uint8Array | null {
  const k = wall.grid || ""
  if (k === gridKey) return gridData
  gridKey = k
  gridData = null
  if (k) { try { const b = atob(k); gridData = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) gridData[i] = b.charCodeAt(i) } catch { gridData = null } }
  return gridData
}

/** Luma values (0..255, after wallpaper opacity) of the grid cells under a window rectangle. */
function cellsUnder(r: { left: number; top: number; right: number; bottom: number } | null): number[] {
  const c = ctx!
  const art = c.theme.wallLuma
  const op = c.look.backdrop && c.wall.kind !== "theme" ? c.look.opacity : 0
  const g = c.wall.kind === "theme" || !c.look.backdrop ? null : grid(c.wall)
  if (!g || g.length < 576) {
    if (!op) return [art]
    const base = c.wall.rgb[0] * 0.299 + c.wall.rgb[1] * 0.587 + c.wall.rgb[2] * 0.114
    return [base * op + art * (1 - op)]
  }
  const W = innerWidth, H = innerHeight
  // object-fit: cover mapping from window to image grid
  const ia = c.wall.aspect || 16 / 9, wa = W / H
  const sx = wa > ia ? 1 : wa / ia, sy = wa > ia ? ia / wa : 1
  const ox = (1 - sx) / 2, oy = (1 - sy) / 2
  const R = r || { left: 0, top: 0, right: W, bottom: H }
  const c0 = Math.max(0, Math.floor((ox + (R.left / W) * sx) * 32)), c1 = Math.min(31, Math.ceil((ox + (R.right / W) * sx) * 32) - 1)
  const r0 = Math.max(0, Math.floor((oy + (R.top / H) * sy) * 18)), r1 = Math.min(17, Math.ceil((oy + (R.bottom / H) * sy) * 18) - 1)
  const out: number[] = []
  for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) out.push(g[y * 32 + x] * op + art * (1 - op))
  return out.length ? out : [art]
}

function pct(v: number[], p: number) { const s = [...v].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))] }

/**
 * Picks the text palette for a backdrop range. `over` is the surface tint drawn on top (or null);
 * raise() returns the next stronger alpha/dim, or null when it cannot go higher.
 */
function choose(lumas: number[], glass: boolean, over: { rgb: RGB; alpha: number } | null, dim: number, prefer: RuntimeTheme["prefer"], light: RGB, dark: RGB, raise: "dim" | "alpha" | "none") {
  let a = over?.alpha ?? 0
  let d = dim
  const hi = glass ? lumas.reduce((x, y) => x + y, 0) / lumas.length : pct(lumas, 0.97)
  const lo = glass ? hi : pct(lumas, 0.03)
  const avg = lumas.reduce((x, y) => x + y, 0) / lumas.length
  const bgOf = (L: number): RGB => { const base = L * (1 - d); const g: RGB = [base, base, base]; return over ? mix(g, over.rgb, a) : g }
  const order: ("light" | "dark")[] = prefer === "dark" ? ["dark", "light"] : prefer === "light" ? ["light", "dark"] : (contrast(light, bgOf(avg)) >= contrast(dark, bgOf(avg)) ? ["light", "dark"] : ["dark", "light"])
  const ok = (which: "light" | "dark") => {
    const t = which === "light" ? light : dark
    const worst = bgOf(which === "light" ? hi : lo)
    const muted = mix(t, bgOf(avg), 0.22)
    return contrast(t, worst) >= TARGET && contrast(muted, worst) >= TARGET
  }
  for (let i = 0; i < 40; i++) {
    for (const which of order) if (ok(which)) return done(which)
    if (raise === "dim" && d < 0.92) d = Math.min(0.92, d + 0.04)
    else if (raise === "alpha" && over && a < 0.97) a = Math.min(0.97, a + 0.04)
    else break
  }
  // Last resort: whichever is better; the region tint/dim is already at its maximum.
  const which = contrast(light, bgOf(hi)) >= contrast(dark, bgOf(lo)) ? "light" : "dark"
  return done(which)
  function done(which: "light" | "dark") {
    const t = which === "light" ? light : dark
    const worst = bgOf(which === "light" ? hi : lo)
    let muted = mix(t, bgOf(avg), 0.22)
    if (contrast(muted, worst) < TARGET) muted = mix(t, bgOf(avg), 0.1)
    if (contrast(muted, worst) < TARGET) muted = t
    return { palette: { text: t, muted, shadow: which === "light" && !over, bg: bgOf(avg), worst } as Palette, alpha: a, dim: d }
  }
}

export function computeContrast() {
  if (!ctx) return
  const t = ctx.theme
  const content = regionRect("content")
  const all = cellsUnder(content)
  const c = choose(all, false, null, ctx.look.dim, t.prefer, t.light, t.dark, "dim")
  dimFinal = c.dim
  palettes = new Map()
  palettes.set("content", c.palette)
  // The header may raise the dim further (never lower it); when content uses light text that only helps it.
  const hdr = choose(cellsUnder(regionRect("header")), false, null, dimFinal, t.prefer, t.light, t.dark, c.palette.text[0] > 128 ? "dim" : "none")
  if (hdr.dim > dimFinal) { dimFinal = hdr.dim; palettes.set("content", choose(all, false, null, dimFinal, t.prefer, t.light, t.dark, "none").palette) }
  // Header labels are small and sit over the brightest part of most wallpapers: no muted tone there.
  palettes.set("header", { ...hdr.palette, muted: hdr.palette.text })
  const nav = choose(cellsUnder(regionRect("nav")), t.nav.glass, { rgb: t.nav.rgb, alpha: t.nav.alpha }, dimFinal, t.prefer, t.light, t.dark, "alpha")
  navAlpha = nav.alpha
  palettes.set("nav", nav.palette)
  const comp = choose(cellsUnder(regionRect("composer")), t.composer.glass, { rgb: t.composer.rgb, alpha: t.composer.alpha }, dimFinal, t.prefer, t.light, t.dark, "alpha")
  compAlpha = comp.alpha
  palettes.set("composer", comp.palette)
  palettes.set("search", choose(cellsUnder(regionRect("search")), false, { rgb: t.composer.rgb, alpha: Math.max(0.5, t.composer.alpha) }, dimFinal, t.prefer, t.light, t.dark, "alpha").palette)
  const menuBg = mix([0, 0, 0], t.menu, t.menuAlpha)
  const menuText = contrast(t.light, menuBg) >= contrast(t.dark, menuBg) ? t.light : t.dark
  palettes.set("menu", { text: menuText, muted: contrast(mix(menuText, menuBg, 0.25), menuBg) >= 4.5 ? mix(menuText, menuBg, 0.25) : menuText, shadow: false, bg: menuBg })
  writeSheet()
}

// ---------------------------------------------------------------- dynamic sheet

function valueFor(tok: Tok, cls: Cls, pal: Palette): string {
  const t = ctx!.theme
  const fmt = (c: RGB, alpha?: number) => tok.fmt === "hsl" ? toHslChannels(c) : tok.fmt === "rgb" ? c.map(Math.round).join(" ") : tok.fmt === "rgbc" ? c.map(Math.round).join(", ") : css(c, alpha)
  switch (cls) {
    case "surface": return tok.fmt === "color" ? "transparent" : fmt(t.menu)
    case "menu": return fmt(t.menu, t.menuAlpha)
    case "text": return tok.fmt === "color" ? "var(--lv-text)" : fmt(pal.text)
    case "muted": return tok.fmt === "color" ? "var(--lv-muted)" : fmt(pal.muted)
    case "border": return tok.fmt === "color" ? "var(--lv-line)" : fmt(mix(pal.bg, t.line, t.lineAlpha))
    case "accent": return fmt(t.accent)
    case "onAccent": return fmt(contrast([255, 255, 255], t.accent) >= contrast([0, 0, 0], t.accent) ? [255, 255, 255] : [0, 0, 0])
  }
}

function writeSheet() {
  if (!ctx) return
  const t = ctx.theme
  const content = palettes.get("content")!
  const lines: string[] = []
  const surf = (s: { glass: boolean; rgb: RGB; blur: number }, alpha: number) => [css(s.rgb, alpha), s.glass && s.blur ? `blur(${s.blur}px) saturate(140%)` : "none"]
  const [navBg, navFilter] = surf(t.nav, navAlpha)
  const [compBg, compFilter] = surf(t.composer, compAlpha)
  lines.push(`${P} { --lv-text: ${css(content.text)}; --lv-muted: ${css(content.muted)}; --lv-shadow: ${content.shadow ? "0 1px 2px rgba(0,0,0,.45)" : "none"}; --lv-dim: ${dimFinal.toFixed(3)}; --lv-wall-opacity: ${ctx.look.opacity}; --lv-nav-bg: ${navBg}; --lv-nav-filter: ${navFilter}; --lv-comp-bg: ${compBg}; --lv-comp-filter: ${compFilter}; --lv-search-bg: ${css(t.composer.rgb, Math.max(0.5, compAlpha))}; --lv-menu-text: ${css(palettes.get("menu")!.text)}; --lv-code-bg: ${ctx.hostDark ? "rgba(8,8,10,.74)" : "rgba(255,255,255,.9)"}; --lv-code-inline: color-mix(in srgb, var(--lv-text) 14%, transparent); --lv-sticky: ${css(content.bg, 0.55)}; color-scheme: ${content.text[0] > 128 ? "dark" : "light"}; }`)
  // App tokens at their own selectors: surfaces transparent, text via our region variables.
  for (const [sel, toks] of tokens.bySel) {
    const decl = toks.map((k) => `${k.name}: ${valueFor(k, k.cls, content)} !important`).join("; ")
    lines.push(`${P}:is(${sel}), ${P} :is(${sel}) { ${decl}; }`)
  }
  // Per-region text palettes (and channel-format text tokens, which cannot use var()).
  for (const r of ["nav", "header", "composer", "search", "menu"] as const) {
    const pal = palettes.get(r)
    if (!pal) continue
    const sel = r === "menu" ? `${P} [${KEEP}="menu"]` : `${P} [${REG}="${r}"]`
    const toks = tokens.text.map((k) => `${k.name}: ${valueFor(k, k.cls, pal)} !important`).join("; ")
    lines.push(`${sel} { --lv-text: ${css(pal.text)}; --lv-muted: ${css(pal.muted)}; --lv-shadow: none;${toks ? ` ${toks};` : ""} }`)
  }
  const text = lines.join("\n")
  try {
    sheet ||= new CSSStyleSheet()
    sheet.replaceSync(text)
    if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
    return
  } catch { /* constructable sheets unavailable */ }
  if (!styleEl?.isConnected) { styleEl = document.createElement("style"); styleEl.id = "livery-dynamic"; (document.head || document.documentElement).appendChild(styleEl) }
  styleEl.textContent = text
}

/**
 * Some apps (OpenCode) assign document.adoptedStyleSheets wholesale, which drops ours. That change
 * cannot be observed, so both sheets are re-checked whenever the page changes, gains focus or shows.
 */
export function ensureSheets() {
  if (!ctx) return
  try {
    ctx.ensureStatic?.()
    if (sheet && !document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
  } catch { /* ignore */ }
}

// ---------------------------------------------------------------- sweep

let stack: { el: Element; bg: RGB; region: string; local?: boolean }[] = []
let idle = 0
let sweepStarted = 0
let stats = { clear: 0, ink: 0, keep: 0 }
const preserveSel = () => (ctx?.adapter.preserve || []).filter(Boolean).join(",")

function regionBg(region: string): RGB {
  const p = palettes.get(region) || palettes.get("content")
  return p?.worst ?? p?.bg ?? [0, 0, 0]
}

/** Code keeps a backing that suits its own text colour: dark text gets a light backing. */
function codeKind(el: Element) {
  const fg = parse(getComputedStyle(el).color)
  return fg && (fg[0] * 0.299 + fg[1] * 0.587 + fg[2] * 0.114) < 110 ? "code-light" : "code"
}

function hasOwnText(el: Element) {
  for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim()) return true
  return false
}

function visit(el: Element, bg: RGB, region: string, pres: string, local = false) {
  if (el.matches(MEDIA) || el.matches(OURS)) return
  if ((pres && el.matches(pres)) || el.matches(CODE)) { const k = codeKind(el); if (el.getAttribute(KEEP) !== k) el.setAttribute(KEEP, k); stats.keep++; return }
  if (el.matches(MENU)) { if (el.getAttribute(KEEP) !== "menu") el.setAttribute(KEEP, "menu"); stats.keep++; return }
  const cs = getComputedStyle(el)
  if (cs.display === "none") return
  const own = el.getAttribute(REG)
  // Gradient text (background-clip: text) is text, not a surface: clearing it would erase the words.
  if ((cs.backgroundClip === "text" || (cs as any).webkitBackgroundClip === "text") && el.textContent?.trim()) {
    if (el.getAttribute(INK) !== "clip") el.setAttribute(INK, "clip")
    stats.ink++
    return
  }
  if (own) { region = own; bg = regionBg(own) }
  else if (cs.visibility !== "hidden") {
    const c = parse(cs.backgroundColor)
    const img = cs.backgroundImage
    const gradient = img !== "none" && !img.includes("url(")
    const blurred = cs.backdropFilter && cs.backdropFilter !== "none"
    if ((c && c[3] > 0.15) || gradient || blurred) {
      const r = rect(el)
      const small = r.width <= 48 && r.height <= 48
      const strip = r.width * r.height > innerWidth * innerHeight * 0.008
      if ((r.width > 24 && r.height > 24 && !small) || strip) {
        const sticky = cs.position === "sticky" || (cs.position === "fixed" && r.height < innerHeight * 0.5)
        const want = sticky ? "sticky" : ""
        if (el.getAttribute(CLEAR) !== want) el.setAttribute(CLEAR, want)
        stats.clear++
      } else if (c && c[3] > 0.5) { bg = [c[0], c[1], c[2]]; local = true }
    }
  }
  if (region !== "composer" && region !== "search" && hasOwnText(el) && !el.closest("pre, code")) {
    const fg = parse(cs.color)
    const grey = fg ? Math.max(fg[0], fg[1], fg[2]) - Math.min(fg[0], fg[1], fg[2]) < 28 : false
    if (fg && fg[3] > 0.3 && contrast(fg, bg) < (grey && !local ? 7 : TARGET)) {
      // Inside a small control that keeps its own fill (a badge, a white icon button), the text must
      // contrast with that fill, not with the region.
      const want = local ? (lum(bg) > 0.3 ? "dark" : "light") : fg[3] < 0.85 ? "muted" : ""
      if (el.getAttribute(INK) !== want) el.setAttribute(INK, want)
      stats.ink++
    }
  }
  for (let ch = el.lastElementChild; ch; ch = ch.previousElementSibling) stack.push({ el: ch, bg, region, local })
}

let lastInput = 0
const markInput = () => { lastInput = performance.now() }
for (const ev of ["wheel", "scroll", "keydown", "pointermove", "touchmove"]) addEventListener(ev, markInput, { passive: true, capture: true })
/** 5 ms of work per 16 ms, and none at all while the user is scrolling or typing. */
const tick = (fn: () => void) => setTimeout(fn, performance.now() - lastInput < 180 ? 120 : 16) as unknown as number
function step() {
  idle = 0
  const t0 = performance.now()
  const pres = preserveSel()
  while (stack.length) {
    const job = stack.pop()!
    try { if (job.el.isConnected) visit(job.el, job.bg, job.region, pres, job.local) } catch { /* never throw into the host */ }
    if (performance.now() - t0 > SLICE_MS) break
  }
  if (stack.length) idle = tick(step)
  else report()
}

function contextOf(el: Element): { bg: RGB; region: string } {
  const r = el.closest(`[${REG}]`)?.getAttribute(REG) || "content"
  return { bg: regionBg(r), region: r }
}

/** Queues subtrees for the sweep. With no roots, the whole body. */
export function sweep(roots?: Element[]) {
  if (!ctx || !document.body) return
  if (!roots) { stack = []; stats = { clear: 0, ink: 0, keep: 0 }; sweepStarted = performance.now(); roots = [document.body] }
  for (const r of roots) {
    if (!r.isConnected || r.closest(OURS)) continue
    if (r !== document.body && (r.closest(MENU) || r.closest(CODE))) { const menu = r.closest(MENU); const host = (menu || r.closest(CODE))!; if (!host.hasAttribute(KEEP)) host.setAttribute(KEEP, menu ? "menu" : codeKind(host)); continue }
    const c = r === document.body ? { bg: regionBg("content"), region: "content" } : contextOf(r)
    stack.push({ el: r, ...c })
  }
  if (!idle && stack.length) idle = tick(step)
}

function report() {
  if (!ctx) return
  const r: Record<string, number> = { ...stats, sweepMs: Math.round(performance.now() - sweepStarted) }
  for (const reg of ["nav", "content", "header", "composer", "search"] as Region[]) r[reg] = regionEls.get(reg)?.length || 0
  r.tokens = [...tokens.bySel.values()].reduce((n, l) => n + l.length, 0)
  r.blur = (ctx.theme.nav.glass && regionEls.has("nav") ? 1 : 0) + (ctx.theme.composer.glass && regionEls.has("composer") ? 1 : 0)
  ctx.onReport(r)
}

// ---------------------------------------------------------------- lifecycle

let mo: MutationObserver | null = null
let themeMo: MutationObserver | null = null
let queue: Element[] = []
let debounce = 0
let tokenTimer = 0
let resizeTimer = 0
let pendingFull = false

function full() {
  if (!ctx) return
  // Tokens and text colours need no layout: a hidden window is themed the moment it is shown.
  // Region detection and the sweep read layout, so they wait until the window is visible.
  if (document.hidden) { pendingFull = true; computeContrast(); return }
  pendingFull = false
  try { detectRegions() } catch { /* ignore */ }
  computeContrast()
  sweep()
  window.dispatchEvent(new CustomEvent("livery:regions"))
}

function onMutations(muts: MutationRecord[]) {
  ensureSheets()
  let sheetsChanged = false
  for (const m of muts) {
    if (m.type === "attributes") { if (m.target.nodeType === 1) queue.push(m.target as Element); continue }
    for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue
      const el = n as Element
      if (el.id?.startsWith("livery")) continue
      if (el.tagName === "STYLE" || el.tagName === "LINK") { sheetsChanged = true; continue }
      queue.push(el)
    }
  }
  if (sheetsChanged) { clearTimeout(tokenTimer); tokenTimer = setTimeout(() => { collectTokens(); writeSheet() }, 400) as unknown as number }
  if (!queue.length) return
  if (queue.length > 600) queue = queue.slice(-600)
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    const roots = queue.filter((n) => n.isConnected)
    queue = []
    // A large new subtree can change the layout: re-detect regions first.
    const big = roots.some((r) => { const b = rect(r); return b.width * b.height > innerWidth * innerHeight * 0.3 })
    if (big) full()
    else sweep(roots)
  }, 500) as unknown as number
}

function onAppTheme() {
  clearTimeout(tokenTimer)
  tokenTimer = setTimeout(() => { collectTokens(); full() }, 250) as unknown as number
}

function onVisibility() { ensureSheets(); if (!document.hidden && pendingFull) full() }
function onFocus() { ensureSheets() }
function onResize() { clearTimeout(resizeTimer); resizeTimer = setTimeout(full, 400) as unknown as number }

export function startTakeover(next: Ctx) {
  const first = !ctx
  const themeChanged = !ctx || ctx.theme.id !== next.theme.id || JSON.stringify(ctx.adapter) !== JSON.stringify(next.adapter)
  ctx = next
  if (first) {
    collectTokens()
    mo = new MutationObserver(onMutations)
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-current", "data-state", "aria-expanded"] })
    if (document.head) mo.observe(document.head, { childList: true })
    themeMo = new MutationObserver(onAppTheme)
    themeMo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-mode", "data-color-mode", "style"] })
    themeMo.observe(document.body, { attributes: true, attributeFilter: ["class", "data-theme", "data-mode"] })
    document.addEventListener("visibilitychange", onVisibility)
    addEventListener("resize", onResize, { passive: true })
    addEventListener("focus", onFocus)
    // Apps often mount their conversation after the shell; look again once it settles.
    setTimeout(() => ctx && full(), 1200)
  }
  if (themeChanged) full()
  else { computeContrast() }
}

/** Wallpaper or look changed: only the contrast sheet is recomputed; the sweep re-runs if a palette flipped. */
export function updateWall(wall: Wall, look: Look) {
  if (!ctx) return
  const before = [...palettes.values()].map((p) => p.text.join()).join("|")
  ctx = { ...ctx, wall, look }
  computeContrast()
  const after = [...palettes.values()].map((p) => p.text.join()).join("|")
  if (before !== after) sweep()
}

export function stopTakeover() {
  mo?.disconnect(); themeMo?.disconnect(); mo = themeMo = null
  clearTimeout(debounce); clearTimeout(tokenTimer); clearTimeout(resizeTimer)
  if (idle) { clearTimeout(idle); idle = 0 }
  stack = []; queue = []
  document.removeEventListener("visibilitychange", onVisibility)
  removeEventListener("resize", onResize)
  removeEventListener("focus", onFocus)
  for (const el of document.querySelectorAll(`[${REG}], [${CLEAR}], [${KEEP}], [${INK}]`)) { el.removeAttribute(REG); el.removeAttribute(CLEAR); el.removeAttribute(KEEP); el.removeAttribute(INK) }
  if (sheet) { try { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet) } catch { /* ignore */ } }
  styleEl?.remove()
  sheet = null; styleEl = null; ctx = null
  regionEls = new Map(); palettes = new Map(); tokens = { bySel: new Map(), text: [] }
}

export function rescan() { full() }
export function blurCount() { return ctx ? (ctx.theme.nav.glass && regionEls.has("nav") ? 1 : 0) + (ctx.theme.composer.glass && regionEls.has("composer") ? 1 : 0) : 0 }
export function takeoverStatus() { return { ...stats, marked: { clear: document.querySelectorAll(`[${CLEAR}]`).length, ink: document.querySelectorAll(`[${INK}]`).length, keep: document.querySelectorAll(`[${KEEP}]`).length }, regions: Object.fromEntries([...regionEls].map(([k, v]) => [k, v.length])), tokens: [...tokens.bySel.values()].reduce((n, l) => n + l.length, 0), dim: dimFinal, palettes: Object.fromEntries([...palettes].map(([k, p]) => [k, p.text.map(Math.round).join(",")])) } }
