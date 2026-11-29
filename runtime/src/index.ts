import { respond, send } from "./bridge"
import { blobBegin, blobChunk, blobEnd, blobMissing, hasBlob, revokeAll } from "./blobs"
import { applyWall, removeLayers, setFx, wallStatus } from "./layers"
import { mountPanel, panelPose, panelStatus, panelTab, togglePanel, unmountPanel, updatePanel } from "./panel/mount"
import { resetDegraded, startPerf, stopPerf } from "./perf"
import { rescan, startTakeover, stopTakeover, takeoverStatus, updateWall } from "./takeover"
import type { PanelState, Payload, WallPart } from "./types"

/**
 * livery-runtime: injected into every themed AI app (CDP or the Companion extension).
 * Exactly one runtime and one panel per page. Never throws into the host page.
 * The engine sends three parts, each with its own digest: the core (CSS, theme, adapter), the
 * wallpaper part and the panel part. A wallpaper switch sends only the wallpaper part.
 */
declare const __RUNTIME_VERSION__: string

type Digests = { c: string; w: string; p: string }

type Api = {
  version: string
  applyUpdate(p: Payload, d?: Digests): void
  applyWall(w: WallPart, d?: string): void
  applyPanel(p: PanelState | null, d?: string): void
  digest(): string | null
  destroy(): void
  hasBlob(k: string): boolean
  blobBegin(k: string, mime: string): void
  blobChunk(k: string, b64: string): void
  blobEnd(k: string): void
  blobMissing(k: string): void
  respond(id: string, data: unknown): void
  togglePanel(): boolean
  /** test hook: render one exact genie pose, 0 closed … 1 open */
  pose(p: number): void
  /** test hook: switch the panel tab */
  panelTab(t: "theme" | "wallpaper"): void
  rescan(): void
  status(): Record<string, unknown>
}

const W = window as unknown as { __LIVERY__?: Api; [k: string]: unknown }
let lastError = ""

const safe = <A extends unknown[], R>(fn: (...a: A) => R, fallback?: R) => (...a: A): R => {
  try { return fn(...a) } catch (e) { lastError = e instanceof Error ? `${e.message} ${e.stack?.split("\n")[1]?.trim() || ""}` : String(e); send({ type: "error", where: "runtime", message: lastError }); return fallback as R }
}

/** v1 left nodes and attributes under its old product name; a v2.0 runtime may still be loaded. */
function removeLegacy() {
  const old = ["prism", "deck"].join("")
  try { (W[`__${old.toUpperCase()}__`] as { destroy?: () => void } | undefined)?.destroy?.() } catch { /* ignore */ }
  for (const n of document.querySelectorAll(`[id^="${old}-"], [class^="${old}-"]`)) n.remove()
  const html = document.documentElement
  for (const a of [...html.attributes]) if (a.name.startsWith(`data-${old}`) || a.name.startsWith("data-prism-")) html.removeAttribute(a.name)
  for (const el of document.querySelectorAll("[data-livery-role], [data-livery-blur]")) { el.removeAttribute("data-livery-role"); el.removeAttribute("data-livery-blur") }
}

function boot() {
  if (W.__LIVERY__ && W.__LIVERY__.version === __RUNTIME_VERSION__) return
  try { W.__LIVERY__?.destroy() } catch { /* older runtime */ }
  // A v2.0 panel host from an older runtime must not survive next to ours.
  document.getElementById("livery-panel-host")?.remove()

  const dg: Digests = { c: "", w: "", p: "" }
  let payload: Payload | null = null
  let sheet: CSSStyleSheet | null = null
  let styleEl: HTMLStyleElement | null = null
  let started = false
  let hostDark: boolean | null = null

  /** The app's own light/dark mode, read before our CSS changes text colours. */
  function detectHost() {
    if (hostDark !== null || !document.body) return
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(getComputedStyle(document.body).color)
    hostDark = m ? (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255 > 0.55 : true
  }

  function applyCss(css: string) {
    try {
      sheet ||= new CSSStyleSheet()
      sheet.replaceSync(css)
      if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      return
    } catch { /* constructable sheets unavailable */ }
    if (!styleEl?.isConnected) {
      styleEl = document.createElement("style")
      styleEl.id = "livery-theme"
      ;(document.head || document.documentElement).appendChild(styleEl)
    }
    if (styleEl.textContent !== css) styleEl.textContent = css
  }

  function removeCss() {
    if (sheet) { try { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet) } catch { /* ignore */ } }
    styleEl?.remove()
    sheet = null; styleEl = null
  }

  const fx = () => setFx(!!payload?.theme.scanlines)
  function onFocus() { send({ type: "focus", focused: true }) }
  function onBlur() { send({ type: "focus", focused: false }) }

  function start() {
    if (started) return
    started = true
    addEventListener("focus", onFocus)
    addEventListener("blur", onBlur)
    addEventListener("livery:regions", fx)
    startPerf()
    send({ type: "hello", digest: api.digest(), url: location.href.slice(0, 200), screen: { w: screen.width, h: screen.height, dpr: devicePixelRatio || 1 }, focused: document.hasFocus() })
  }

  function apply(p: Payload) {
    payload = p
    if (!p.enabled) { teardown(); return }
    // Livery's own corner window over an app it cannot enter (Claude): the panel alone, nothing else on the page.
    if ((W as { __LIVERY_PANEL_ONLY__?: boolean }).__LIVERY_PANEL_ONLY__) { mountPanel(p); start(); return }
    detectHost()
    removeLegacy()
    const html = document.documentElement
    html.setAttribute("data-livery", "on")
    html.setAttribute("data-livery-platform", p.platformId)
    applyCss(p.css)
    applyWall(p.wall)
    startTakeover({
      adapter: p.adapter,
      theme: p.theme,
      wall: p.wall.wall,
      look: p.wall.look,
      hostDark: hostDark ?? true,
      onReport: (r) => send({ type: "surfaces", counts: r }),
      ensureStatic: () => { if (sheet && !document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet] },
    })
    fx()
    mountPanel(p)
    start()
  }

  function teardown() {
    stopTakeover()
    removeLayers()
    removeCss()
    unmountPanel()
    const html = document.documentElement
    html.removeAttribute("data-livery")
    html.removeAttribute("data-livery-platform")
  }

  const whenReady = (fn: () => void) => {
    if (document.body) fn()
    else document.addEventListener("DOMContentLoaded", fn, { once: true })
  }

  const api: Api = {
    version: __RUNTIME_VERSION__,
    applyUpdate: safe((p: Payload, d?: Digests) => {
      if (d) Object.assign(dg, d)
      whenReady(safe(() => { apply(p); send({ type: "applied", digest: api.digest() }) }))
    }),
    applyWall: safe((w: WallPart, d?: string) => {
      if (!payload) return
      if (d) dg.w = d
      payload = { ...payload, wall: w }
      whenReady(safe(() => { applyWall(w); updateWall(w.wall, w.look); send({ type: "applied", digest: api.digest() }) }))
    }),
    applyPanel: safe((panel: PanelState | null, d?: string) => {
      if (!payload) return
      if (d) dg.p = d
      payload = { ...payload, panel }
      whenReady(safe(() => { updatePanel(payload!); send({ type: "applied", digest: api.digest() }) }))
    }),
    digest: () => (dg.c ? `${dg.c}:${dg.w}:${dg.p}` : null),
    destroy: safe(() => {
      teardown()
      stopPerf()
      removeEventListener("focus", onFocus)
      removeEventListener("blur", onBlur)
      removeEventListener("livery:regions", fx)
      revokeAll()
      resetDegraded()
      dg.c = dg.w = dg.p = ""
      payload = null
      started = false
      if (W.__LIVERY__ === api) delete W.__LIVERY__
    }),
    hasBlob: safe(hasBlob, false),
    blobBegin: safe(blobBegin),
    blobChunk: safe(blobChunk),
    blobEnd: safe(blobEnd),
    blobMissing: safe(blobMissing),
    respond: safe(respond),
    togglePanel: safe(() => togglePanel(), false),
    pose: safe((v: number) => panelPose(v)),
    panelTab: safe((t: "theme" | "wallpaper") => panelTab(t)),
    rescan: safe(rescan),
    status: safe((): Record<string, unknown> => ({
      digest: api.digest(),
      platform: payload?.platformId,
      theme: payload?.theme.id,
      takeover: takeoverStatus(),
      wall: wallStatus(),
      panel: panelStatus(),
      runtimes: document.querySelectorAll("#livery-panel-host").length,
      error: lastError || null,
    }), {}),
  }
  W.__LIVERY__ = api
}

try { boot() } catch { /* never break the host */ }
