import { render } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { THEMES } from "../../../shared/themes"
import { blobUrl, need, onBlob } from "../blobs"
import { send } from "../bridge"
import { setExtraBlur } from "../perf"
import type { PanelBg, Payload } from "../types"
import css from "./panel.css"

/**
 * The corner panel: Theme | Wallpaper. Always mounted (visibility:hidden while closed).
 * Open: scale(.6) translateY(12px) + opacity 0 -> 1 in 220 ms with a slight spring; close is the
 * reverse in 160 ms. Only transform and opacity animate; the backdrop blur is added after the open
 * animation and removed before the close starts. Opening and closing never re-render Preact and
 * never read layout.
 */
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21]
function Grain({ cls = "" }: { cls?: string }) {
  const cells = []
  for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) {
    const x = (i + 0.5) / 12 - 0.5, y = (j + 0.5) / 12 - 0.5, l = Math.max(0, Math.min(1, 1 - (x + y + 0.55)))
    if (Math.hypot(x, y) <= 0.5 && l > BAYER[(j % 8) * 8 + (i % 8)] / 64) cells.push(<rect x={4 + i * 56 / 12} y={4 + j * 56 / 12} width={56 / 12 - 0.8} height={56 / 12 - 0.8} rx=".6" fill={l > 0.78 ? "#f5d30a" : "#fff"} />)
  }
  return <svg class={cls} viewBox="0 0 64 64" aria-hidden="true"><g class="mark">{cells}</g></svg>
}

let host: HTMLDivElement | null = null
let root: ShadowRoot | null = null
let current: Payload | null = null
let api: { toggle(): void; refresh(): void; isOpen(): boolean; busy(): boolean } | null = null

export function panelStatus() { return { mounted: !!host?.isConnected, open: api?.isOpen() ?? false, animating: api?.busy() ?? false } }

export function mountPanel(p: Payload) {
  current = p
  if (!p.orb || !p.panel) { unmountPanel(); return }
  if (host?.isConnected) { api?.refresh(); return }
  host = document.createElement("div")
  host.id = "livery-panel-host"
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:transparent;outline:none;border:0;isolation:isolate"
  document.documentElement.appendChild(host)
  root = host.attachShadow({ mode: "closed" })
  try { const s = new CSSStyleSheet(); s.replaceSync(css); root.adoptedStyleSheets = [s] } catch { const s = document.createElement("style"); s.textContent = css; root.appendChild(s) }
  const mount = document.createElement("div")
  root.appendChild(mount)
  render(<Panel />, mount)
}

export function updatePanel(p: Payload) {
  current = p
  if (!p.orb || !p.panel) { unmountPanel(); return }
  if (!host?.isConnected) mountPanel(p)
  else api?.refresh()
}

export function unmountPanel() {
  if (root) { const m = root.lastElementChild; if (m) render(null, m) }
  host?.remove()
  host = null; root = null; api = null
  setExtraBlur(0)
}

export function togglePanel() { if (!api) return false; api.toggle(); return true }

const ROW = 40, HEAD = 26
type Row = { kind: "head"; label: string; y: number } | { kind: "bg"; bg: PanelBg; y: number }

function rowsOf(list: PanelBg[]): { rows: Row[]; height: number } {
  const rows: Row[] = []
  let y = 4
  for (const [group, label] of [["we", "Wallpaper Engine"], ["upload", "My images"], ["builtin", "Built-in"]] as const) {
    const items = list.filter((b) => b.group === group)
    if (!items.length) continue
    rows.push({ kind: "head", label, y }); y += HEAD
    for (const bg of items) { rows.push({ kind: "bg", bg, y }); y += ROW }
  }
  return { rows, height: y + 4 }
}

function Panel() {
  const [, rerender] = useState(0)
  const [tab, setTab] = useState<"theme" | "wallpaper">("theme")
  const [listOpen, setListOpen] = useState(false)
  const [scroll, setScroll] = useState(0)
  const place = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), orb = useRef<HTMLButtonElement>(null)
  const s = useRef({ open: false, animating: false, queued: null as boolean | null, stale: false })
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  const p = current!, st = p.panel!
  const [corner, setCorner] = useState(() => { try { return localStorage.getItem(`livery:orb:${p.platformId}`) || "br" } catch { return "br" } })
  const patch = (v: Record<string, unknown>) => send({ type: "patch", patch: v })
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches

  async function animate(opening: boolean) {
    const pl = place.current, pn = panel.current
    if (!pl || !pn) return
    if (s.current.animating) { s.current.queued = opening; return }
    if (opening === s.current.open) return
    s.current.animating = true
    const from = { transform: "scale(.6) translateY(12px)", opacity: 0 }, to = { transform: "none", opacity: 1 }
    const quick = document.hidden || reduced()
    try {
      if (opening) {
        pn.classList.remove("glass")
        pl.style.visibility = "visible"
        pl.inert = false
        s.current.open = true
        orb.current?.setAttribute("aria-expanded", "true")
        if (!quick) await pn.animate([from, to], { duration: 220, easing: "cubic-bezier(.2,.9,.3,1.2)" }).finished.catch(() => {})
        pn.classList.add("glass")
        setExtraBlur(1)
        pn.querySelector<HTMLButtonElement>("[role=tab][aria-selected=true]")?.focus({ preventScroll: true })
      } else {
        pn.classList.remove("glass")
        setExtraBlur(0)
        s.current.open = false
        orb.current?.setAttribute("aria-expanded", "false")
        if (!quick) await pn.animate([to, from], { duration: 160, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished.catch(() => {})
        pl.style.visibility = "hidden"
        pl.inert = true
        pn.getAnimations().forEach((a) => a.cancel())
        if (!document.hidden) orb.current?.focus({ preventScroll: true })
      }
    } finally {
      s.current.animating = false
      if (s.current.stale) { s.current.stale = false; rerender((n) => n + 1) }
      const q = s.current.queued
      s.current.queued = null
      if (q !== null && q !== s.current.open) void animate(q)
    }
  }

  api = {
    toggle: () => void animate(!s.current.open),
    refresh: () => { if (s.current.animating) s.current.stale = true; else rerender((n) => n + 1) },
    isOpen: () => s.current.open,
    busy: () => s.current.animating,
  }

  useEffect(() => {
    if (place.current) place.current.inert = true
    const key = (e: KeyboardEvent) => {
      if (!s.current.open) return
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); if (listOpen) setListOpen(false); else void animate(false) }
    }
    const vis = () => { if (document.hidden && s.current.open) void animate(false) }
    const fs = () => { if (orb.current) orb.current.hidden = !!document.fullscreenElement }
    document.addEventListener("keydown", key, true)
    document.addEventListener("visibilitychange", vis)
    document.addEventListener("fullscreenchange", fs)
    const off = onBlob((k) => { if (k.startsWith("thumb:") && !s.current.animating) rerender((n) => n + 1) })
    return () => { document.removeEventListener("keydown", key, true); document.removeEventListener("visibilitychange", vis); document.removeEventListener("fullscreenchange", fs); off(); Object.values(timers.current).forEach(clearTimeout) }
  }, [listOpen])

  const left = corner.includes("l"), top = corner.includes("t")
  const orbPos = { [left ? "left" : "right"]: "20px", [top ? "top" : "bottom"]: "20px" }
  const placePos = { [left ? "left" : "right"]: "16px", [top ? "top" : "bottom"]: "74px", transformOrigin: `${left ? "26px" : "calc(100% - 26px)"} ${top ? "-32px" : "calc(100% + 32px)"}` }
  // The panel itself scales from the orb.
  const origin = placePos.transformOrigin

  function drag(e: PointerEvent) {
    const b = e.currentTarget as HTMLButtonElement, start = { x: e.clientX, y: e.clientY }
    let moved = false
    b.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) moved = true }
    const up = (ev: PointerEvent) => {
      b.removeEventListener("pointermove", move); b.removeEventListener("pointerup", up)
      if (!moved) return
      const c = (ev.clientY < innerHeight / 2 ? "t" : "b") + (ev.clientX < innerWidth / 2 ? "l" : "r")
      setCorner(c)
      try { localStorage.setItem(`livery:orb:${p.platformId}`, c) } catch { /* storage blocked */ }
      b.onclick = (event) => { event.preventDefault(); event.stopImmediatePropagation(); b.onclick = null }
    }
    b.addEventListener("pointermove", move); b.addEventListener("pointerup", up)
  }

  const slide = (k: "opacity" | "blur" | "dim", n: number) => {
    clearTimeout(timers.current[k])
    timers.current[k] = setTimeout(() => patch({ [k]: n }), 120)
  }

  const active = st.backgrounds.find((b) => b.id === st.wallpaper)
  const playing = st.backdrop && !!active
  const { rows, height } = rowsOf(st.backgrounds)
  const first = rows.findIndex((r) => r.y + ROW >= scroll)
  const visibleRows = listOpen ? rows.slice(Math.max(0, first - 2), Math.max(0, first - 2) + 10) : []
  if (listOpen) need(visibleRows.map((r) => (r.kind === "bg" ? r.bg.thumb : undefined)))

  return <div class="wrap">
    <div ref={place} class="place" style={placePos} aria-hidden={!s.current.open}>
      <div ref={panel} class="panel" style={{ transformOrigin: origin }} role="dialog" aria-label="Livery">
        <div class="head"><Grain cls="logo" /><span class="title">Livery</span><button class="close" aria-label="Close" onClick={() => void animate(false)}>×</button></div>
        <div class="tabs" role="tablist">
          {(["theme", "wallpaper"] as const).map((t) => <button role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setListOpen(false) }}>{t === "theme" ? "Theme" : "Wallpaper"}</button>)}
        </div>
        {tab === "theme" && <div class="themes">
          {THEMES.map((t) => <button class="card" aria-pressed={t.id === st.themeId} aria-label={t.name} onClick={() => patch({ themeId: t.id })}>
            <div class="art" style={{ background: t.wall }}><i style={{ background: t.nav.tint === "auto" ? "rgba(60,50,90,.6)" : `rgba(${t.nav.tint},${t.nav.alpha})` }} /><b style={{ background: t.composer.tint === "auto" ? "rgba(255,255,255,.35)" : `rgba(${t.composer.tint},${Math.max(t.composer.alpha, 0.5)})`, border: t.composer.border === "none" ? "0" : t.composer.border.replace(/^\d+px/, "1px") }} /></div>
            <span>{t.name}</span>
          </button>)}
        </div>}
        {tab === "wallpaper" && <>
          <div class="row"><span class="label">Wallpaper backdrop</span><button class="switch" role="switch" aria-label="Wallpaper backdrop" aria-checked={st.backdrop} onClick={() => patch({ backdrop: !st.backdrop })} /></div>
          <div class="row"><span class="muted">Installed wallpapers</span>{playing && <span class="badge">Playing</span>}</div>
          <div class="select">
            <button aria-haspopup="listbox" aria-expanded={listOpen} onClick={() => { setListOpen(!listOpen); setScroll(0) }}>
              <span>{active ? `${active.label}${active.badge ? ` (${active.badge})` : ""}` : "Theme art"}</span><span aria-hidden="true" style={{ flex: "none" }}>▾</span>
            </button>
            {listOpen && <div class="list" role="listbox" aria-label="Installed wallpapers" onScroll={(e) => setScroll((e.currentTarget as HTMLDivElement).scrollTop)}>
              {!st.backgrounds.length && <p class="hint" style={{ padding: "12px" }}>No wallpapers yet. Subscribe in Steam Workshop or add images in Livery.</p>}
              <div class="spacer" style={{ height: `${height}px` }}>
                {visibleRows.map((r) => r.kind === "head"
                  ? <div class="group" style={{ top: `${r.y}px` }}>{r.label}</div>
                  : <button class="opt" role="option" style={{ top: `${r.y}px` }} aria-selected={r.bg.id === st.wallpaper} onClick={() => { setListOpen(false); patch({ wallpaper: r.bg.id, backdrop: true }) }}>
                    {r.bg.thumb && blobUrl(r.bg.thumb) ? <img src={blobUrl(r.bg.thumb)} alt="" /> : <span class="ph" />}
                    <span>{r.bg.label}</span>{r.bg.id === st.wallpaper && st.backdrop ? <span class="badge">Playing</span> : r.bg.badge && <em>{r.bg.badge}</em>}
                  </button>)}
              </div>
            </div>}
          </div>
          {([["opacity", "Opacity", 100, "%"], ["blur", "Blur", 40, " px"], ["dim", "Dim", 80, "%"]] as const).map(([k, label, max, unit]) => <label class="slider">
            <div class="row"><span>{label}</span><output>{st[k]}{unit}</output></div>
            <input key={`${k}:${st[k]}`} type="range" min="0" max={max} defaultValue={String(st[k])} aria-label={label} onInput={(e) => { const n = Number(e.currentTarget.value); (e.currentTarget.previousElementSibling!.lastElementChild as HTMLElement).textContent = `${n}${unit}`; slide(k, n) }} />
          </label>)}
        </>}
        <button class="open" onClick={() => send({ type: "open-studio" })}>Open Livery ↗</button>
      </div>
    </div>
    <button ref={orb} class="orb" style={orbPos} aria-label="Livery" aria-expanded="false" onPointerDown={drag} onClick={() => void animate(!s.current.open)}><Grain /></button>
  </div>
}
