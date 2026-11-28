import { blobUrl, need, onBlob } from "./blobs"
import type { Payload, RGB } from "./types"

/**
 * One wallpaper layer per document (#livery-wallpaper, z-index -1) and one static effects layer
 * (#livery-fx). Images are a single <img> with object-fit: cover, already downscaled and, when the
 * theme wants it, pre-blurred by the engine. There is never a CSS filter on a full-screen layer.
 * Video: one muted <video>, paused when hidden, after 60 s without focus, or when Motion is off.
 */
let root: HTMLDivElement | null = null
let media: HTMLImageElement | HTMLVideoElement | null = null
let shade: HTMLDivElement | null = null
let fx: HTMLDivElement | null = null
let current: Payload | null = null
let blurTimer = 0
let offBlob: (() => void) | null = null

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}) {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v)
  return e
}

function ensureRoot() {
  if (root?.isConnected) return root
  root = el("div", { id: "livery-wallpaper", "aria-hidden": "true" })
  shade = el("div", { class: "lv-shade" })
  root.appendChild(shade)
  const host = document.body || document.documentElement
  host.insertBefore(root, host.firstChild)
  return root
}

function ensureFx(p: Payload) {
  const want = p.effects.grain || p.effects.scanlines
  if (!want) { fx?.remove(); fx = null; return }
  if (!fx?.isConnected) {
    fx = el("div", { id: "livery-fx", "aria-hidden": "true" })
    ;(document.body || document.documentElement).appendChild(fx)
  }
  fx.replaceChildren()
  if (p.effects.grain) fx.appendChild(el("div", { class: "lv-grain" }))
  if (p.effects.scanlines) fx.appendChild(el("div", { class: "lv-scan" }))
}

function videoShouldPlay() {
  return !!current && current.motion && !(current.pauseHidden && document.hidden) && !videoBlurPaused
}

let videoBlurPaused = false

function syncVideo() {
  if (!(media instanceof HTMLVideoElement)) return
  if (videoShouldPlay()) media.play().catch(() => { /* autoplay blocked: stays on first frame */ })
  else media.pause()
}

function onVisibility() { syncVideo() }
function onBlurWin() {
  clearTimeout(blurTimer)
  blurTimer = setTimeout(() => { videoBlurPaused = true; syncVideo() }, 60000) as unknown as number
}
function onFocusWin() { clearTimeout(blurTimer); videoBlurPaused = false; syncVideo() }

function setMedia(p: Payload) {
  const w = p.wall
  const want = w.kind === "theme" || !w.key ? null : w
  const url = want ? blobUrl(want.key!) : undefined
  if (want && !url) need([want.key])
  const tag = want?.kind === "video" ? "VIDEO" : want ? "IMG" : null
  if (!url || !tag) {
    if (media) { media.remove(); media = null }
    root!.style.removeProperty("background")
    return
  }
  root!.style.background = "#000"
  if (media && media.tagName === tag && media.getAttribute("src") === url) { syncVideo(); return }
  media?.remove()
  if (tag === "VIDEO") {
    const v = el("video", { muted: "", loop: "", playsinline: "", preload: "auto", disablepictureinpicture: "" }) as HTMLVideoElement
    v.muted = true
    v.src = url
    media = v
  } else {
    const i = el("img", { alt: "", decoding: "async" }) as HTMLImageElement
    i.src = url
    media = i
  }
  root!.insertBefore(media, shade)
  syncVideo()
}

function lum([r, g, b]: RGB) {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
const contrast = (a: RGB, b: RGB) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

function parseRgb(s: string): RGB | null {
  const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(s)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** Measures the host's real text colour and raises the shade until it reaches 4.5:1. */
export function ensureContrast() {
  if (!root || !current) return
  const sample = document.querySelector("[data-livery-role='bubble-ai'] p, main p, [data-livery-role='app-bg'] p, body")
  const text = (sample && parseRgb(getComputedStyle(sample).color)) || current.textRgb
  const wall = current.wall.rgb
  const dim = current.dim
  const toward: RGB = lum(text) > 0.4 ? [0, 0, 0] : [255, 255, 255]
  const mix = (a: number): RGB => wall.map((v, i) => v * (1 - a) + toward[i] * a) as RGB
  let alpha = toward[0] === 0 ? dim : 0
  // Dim only darkens; on light text the base dim already counts toward contrast.
  while (alpha < 0.95 && contrast(text, mix(alpha)) < 4.5) alpha += 0.05
  root.style.setProperty("--lv-scrim-rgb", toward.join(","))
  root.style.setProperty("--lv-shade", alpha.toFixed(2))
}

export function applyLayers(p: Payload) {
  current = p
  ensureRoot()
  setMedia(p)
  ensureFx(p)
  ensureContrast()
  if (!offBlob) {
    offBlob = onBlob((key) => { if (current && key === current.wall.key) setMedia(current) })
    document.addEventListener("visibilitychange", onVisibility)
    addEventListener("blur", onBlurWin)
    addEventListener("focus", onFocusWin)
  }
}

/** Fullscreen video in the host hides our orb; the wallpaper is behind it anyway. */
export function removeLayers() {
  offBlob?.(); offBlob = null
  document.removeEventListener("visibilitychange", onVisibility)
  removeEventListener("blur", onBlurWin)
  removeEventListener("focus", onFocusWin)
  clearTimeout(blurTimer)
  if (media instanceof HTMLVideoElement) { media.pause(); media.removeAttribute("src"); media.load() }
  root?.remove(); fx?.remove()
  root = media = shade = fx = null
  current = null
}
