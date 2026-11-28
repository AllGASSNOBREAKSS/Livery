import { respond, send } from "./bridge"
import { blobBegin, blobChunk, blobEnd, blobMissing, ensureFonts, hasBlob, onBlob, removeFonts, revokeAll } from "./blobs"
import { applyLayers, ensureContrast, removeLayers } from "./layers"
import { mountPanel, togglePanel, unmountPanel, panelStatus } from "./panel/mount"
import { resetDegraded, startPerf, stopPerf } from "./perf"
import { rescan, startSmart, stopSmart } from "./smart"
import type { Payload } from "./types"

/**
 * livery-runtime: injected into every themed AI app (CDP or the Companion extension).
 * Never throws into the host page; every entry point is wrapped.
 */
declare const __RUNTIME_VERSION__: string

type Api = {
  version: string
  applyUpdate(p: Payload, digest?: string): void
  digest(): string | null
  destroy(): void
  hasBlob(k: string): boolean
  blobBegin(k: string, mime: string): void
  blobChunk(k: string, b64: string): void
  blobEnd(k: string): void
  blobMissing(k: string): void
  respond(id: string, data: unknown): void
  togglePanel(): boolean
  rescan(): void
  status(): Record<string, unknown>
}

const W = window as unknown as { __LIVERY__?: Api; [k: string]: unknown }
let lastError = ''

const safe = <A extends unknown[], R>(fn: (...a: A) => R, fallback?: R) => (...a: A): R => {
  try { return fn(...a) } catch (e) { lastError = e instanceof Error ? e.message : String(e); return fallback as R }
}

function removeLegacy() {
  // Compatibility shim: v1 left nodes and attributes under its old product name.
  const old = ["prism", "deck"].join("")
  try {
    const g = W[`__${old.toUpperCase()}__`] as { destroy?: () => void } | undefined
    g?.destroy?.()
  } catch { /* ignore */ }
  for (const n of document.querySelectorAll(`[id^="${old}-"]`)) n.remove()
  let html = document.documentElement
  for (const a of [...html.attributes]) if (a.name.startsWith(`data-${old}`) || a.name.startsWith("data-prism-")) html.removeAttribute(a.name)
}

function boot() {
  if (W.__LIVERY__ && W.__LIVERY__.version === __RUNTIME_VERSION__) return
  try { W.__LIVERY__?.destroy() } catch { /* older runtime */ }

  let digest: string | null = null
  let payload: Payload | null = null
  let sheet: CSSStyleSheet | null = null
  let styleEl: HTMLStyleElement | null = null
  let started = false
  let hostTheme: "light" | "dark" | null = null
  let settleTimer = 0

  let html = document.documentElement

  function detectHostTheme() {
    if (hostTheme) return
    const b = document.body
    if (!b) return
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(getComputedStyle(b).color)
    if (!m) return
    const l = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255
    hostTheme = l > 0.55 ? "dark" : "light"
    html.setAttribute("data-livery-host-theme", hostTheme)
  }

  function applyCss(css: string) {
    try {
      if (!sheet) sheet = new CSSStyleSheet()
      sheet.replaceSync(css)
      if (!document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]
      return
    } catch { /* constructable sheets unavailable */ }
    if (!styleEl?.isConnected) {
      styleEl = document.createElement("style")
      styleEl.id = "livery-theme"
      ;(document.head || html).appendChild(styleEl)
    }
    if (styleEl.textContent !== css) styleEl.textContent = css
  }

  function removeCss() {
    if (sheet) { try { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet) } catch { /* ignore */ } }
    styleEl?.remove()
    sheet = null; styleEl = null
  }

  function onFocus() { send({ type: "focus", focused: true }) }
  function onBlur() { send({ type: "focus", focused: false }) }

  function start() {
    if (started) return
    started = true
    addEventListener("focus", onFocus)
    addEventListener("blur", onBlur)
    startPerf()
    // Apps often mount the conversation after their initial shell. Inspect the settled layout
    // once, instead of relying on a large subtree arriving fully sized in a mutation event.
    settleTimer = setTimeout(rescan, 900) as unknown as number
    send({ type: "hello", digest, url: location.href.slice(0, 200), screen: { w: screen.width, h: screen.height, dpr: devicePixelRatio || 1 }, hostTheme, focused: document.hasFocus() })
  }

  function apply(p: Payload) {
    html = document.documentElement
    payload = p
    if (!p.enabled) { teardown(); return }
    detectHostTheme()
    removeLegacy()
    html.setAttribute("data-livery", "on")
    html.setAttribute("data-livery-platform", p.platformId)
    applyCss(p.css)
    applyLayers(p)
    void ensureFonts(p.fonts)
    startSmart({
      hints: p.hints,
      smart: p.smart,
      blur: p.blur > 0,
      platform: p.platformId,
      onReport: (counts, blur) => { send({ type: "surfaces", counts, blur }); ensureContrast() },
    })
    mountPanel(p)
    start()
  }

  function teardown() {
    stopSmart()
    removeLayers()
    removeCss()
    removeFonts()
    unmountPanel()
    html.removeAttribute("data-livery")
    html.removeAttribute("data-livery-platform")
    html.removeAttribute("data-livery-host-theme")
  }

  onBlob((key) => { if (payload && payload.fonts.some((f) => f.key === key)) void ensureFonts(payload.fonts) })

  const whenReady = (fn: () => void) => {
    if (document.body) fn()
    else document.addEventListener("DOMContentLoaded", fn, { once: true })
  }

  const api: Api = {
    version: __RUNTIME_VERSION__,
    applyUpdate: safe((p: Payload, d?: string) => {
      digest = d ?? digest
      whenReady(safe(() => { apply(p); send({ type: "applied", digest }) }))
    }),
    digest: () => digest,
    destroy: safe(() => {
      teardown()
      stopPerf()
      clearTimeout(settleTimer)
      removeEventListener("focus", onFocus)
      removeEventListener("blur", onBlur)
      revokeAll()
      resetDegraded()
      digest = null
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
    rescan: safe(rescan),
    status: safe((): Record<string, unknown> => ({
      digest,
      platform: payload?.platformId,
      roles: document.querySelectorAll("[data-livery-role]").length,
      blur: document.querySelectorAll("[data-livery-blur='1']").length,
      panel: panelStatus(),
      error: lastError || null,
    }), {}),
  }
  W.__LIVERY__ = api
}

try { boot() } catch { /* never break the host */ }

