import { blobUrl, need, onBlob, revoke } from "./blobs"
import { regionRect } from "./takeover"
import type { WallPart } from "./types"

/**
 * One wallpaper layer per window (#livery-wallpaper: fixed, inset 0, behind everything) and one
 * static scanline layer (#livery-fx) limited to the content region.
 * Switching wallpapers preloads the new media (img.decode / video canplay), then cross-fades it in
 * over 250 ms (opacity only); the old layer is removed and its blob URL revoked after the fade.
 * Video is muted and looped, and paused while the window is hidden or minimized.
 */
let root: HTMLDivElement | null = null
let shade: HTMLDivElement | null = null
let fx: HTMLDivElement | null = null
let fill: HTMLImageElement | null = null
let media: HTMLImageElement | HTMLVideoElement | null = null
let mediaKey = ""
let pendingKey = ""
let part: WallPart | null = null
let offBlob: (() => void) | null = null
let seq = 0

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
  if (media) root.insertBefore(media, shade)
  const host = document.body || document.documentElement
  host.insertBefore(root, host.firstChild)
  return root
}

function shouldPlay() { return !!part && part.motion && !(part.pauseHidden && document.hidden) }

function syncVideo() {
  if (!(media instanceof HTMLVideoElement)) return
  if (shouldPlay()) media.play().catch(() => { /* autoplay blocked: first frame stays */ })
  else media.pause()
}

function applyFilter(m: HTMLElement) {
  // Images arrive pre-blurred from the engine; only video uses a (GPU) blur, and only when asked.
  const blur = part?.look.blur || 0
  if (m instanceof HTMLVideoElement && blur > 0) { m.style.filter = `blur(${blur}px)`; m.style.transform = "scale(1.04)" }
  else { m.style.removeProperty("filter"); m.style.removeProperty("transform") }
}

function ready(m: HTMLImageElement | HTMLVideoElement) {
  return new Promise<void>((resolve) => {
    const done = () => { clearTimeout(t); resolve() }
    const t = setTimeout(resolve, 5000)
    if (m instanceof HTMLVideoElement) {
      if (m.readyState >= 3) return done()
      m.addEventListener("canplay", done, { once: true })
      m.addEventListener("error", done, { once: true })
    } else m.decode().then(done, done)
  })
}

function fadeOut(old: HTMLElement | null, key: string) {
  if (!old) return
  const a = old.animate([{ opacity: getComputedStyle(old).opacity }, { opacity: 0 }], { duration: 250, easing: "linear", fill: "forwards" })
  a.finished.catch(() => {}).then(() => {
    if (old instanceof HTMLVideoElement) { old.pause(); old.removeAttribute("src"); old.load() }
    old.remove()
    // Thumbnails are shared with the corner panel; only full wallpapers are freed.
    if (key && !key.startsWith("thumb:") && key !== mediaKey && key !== pendingKey) revoke(key)
  })
}

/** Preloads `url`, then cross-fades it in over the current layer (opacity only, 250 ms). */
async function swapTo(key: string, url: string, video: boolean) {
  const p = part
  if (!p || !root) return
  const my = ++seq
  const next = video
    ? Object.assign(el("video", { class: "lv-media", muted: "", loop: "", playsinline: "", preload: "auto", disablepictureinpicture: "" }) as HTMLVideoElement, { muted: true, src: url })
    : Object.assign(el("img", { class: "lv-media", alt: "", decoding: "async" }) as HTMLImageElement, { src: url })
  applyFilter(next)
  // A wallpaper whose shape is far from the window's (square scenes, portrait art) is shown whole,
  // over a blurred, still copy of itself, instead of being cropped into a zoomed-in slice.
  const aspect = p.wall.aspect || 0, win = innerWidth / Math.max(1, innerHeight)
  const mismatch = aspect > 0 && Math.abs(aspect - win) / win > 0.28
  next.style.objectFit = mismatch ? "contain" : "cover"
  const fillUrl = mismatch ? (p.wall.thumb && blobUrl(p.wall.thumb)) || (!video ? url : "") : ""
  root.insertBefore(next, shade)
  await ready(next)
  if (my !== seq || !root) { next.remove(); return }
  if (fillUrl) {
    if (!fill?.isConnected) { fill = el("img", { class: "lv-fill", alt: "", decoding: "async" }) as HTMLImageElement; root.insertBefore(fill, root.firstChild) }
    if (fill.src !== fillUrl) fill.src = fillUrl
  } else { fill?.remove(); fill = null }
  const old = media, oldKey = mediaKey
  media = next; mediaKey = key
  next.classList.add("lv-on")
  next.animate([{ opacity: 0 }, { opacity: String(p.look.opacity) }], { duration: 250, easing: "linear" })
  syncVideo()
  fadeOut(old, oldKey)
}

async function setMedia() {
  const p = part
  if (!p || !root) return
  const w = p.wall
  const key = p.look.backdrop && w.kind !== "theme" && w.key ? w.key : ""
  if (!key) {
    pendingKey = ""
    seq++
    const old = media, oldKey = mediaKey
    media = null; mediaKey = ""
    fadeOut(old, oldKey)
    return
  }
  if (key === mediaKey && media) { applyFilter(media); syncVideo(); return }
  pendingKey = key
  const url = blobUrl(key)
  if (url) { pendingKey = ""; await swapTo(key, url, w.kind === "video"); return }
  need([key])
  // Zero-wait switch: fade to the thumbnail the panel already has; the full file follows.
  const thumb = w.thumb && blobUrl(w.thumb)
  if (w.thumb && !thumb) need([w.thumb])
  if (thumb && mediaKey !== w.thumb) await swapTo(w.thumb!, thumb, false)
}

function onVisibility() { syncVideo() }

export function applyWall(p: WallPart) {
  part = p
  ensureRoot()
  if (!offBlob) {
    offBlob = onBlob((key) => { if (key === pendingKey || (pendingKey && key === part?.wall.thumb)) void setMedia() })
    document.addEventListener("visibilitychange", onVisibility)
  }
  void setMedia()
}

/** Scanlines for retro themes, on the content region only. */
export function setFx(on: boolean) {
  const r = on ? regionRect("content") : null
  if (!r) { fx?.remove(); fx = null; return }
  if (!fx?.isConnected) { fx = el("div", { id: "livery-fx", "aria-hidden": "true" }); (document.body || document.documentElement).appendChild(fx) }
  Object.assign(fx.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
}

export function removeLayers() {
  offBlob?.(); offBlob = null
  document.removeEventListener("visibilitychange", onVisibility)
  if (media instanceof HTMLVideoElement) { media.pause(); media.removeAttribute("src"); media.load() }
  root?.remove(); fx?.remove()
  root = shade = fx = media = fill = null
  mediaKey = pendingKey = ""
  part = null
  seq++
}

export function wallStatus() { return { key: mediaKey, pending: pendingKey, playing: media instanceof HTMLVideoElement ? !media.paused : null } }
