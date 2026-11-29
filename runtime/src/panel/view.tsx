import { render } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { THEMES } from "../../../shared/themes"
import { blobUrl, need, onBlob } from "../blobs"
import { send } from "../bridge"
import { setExtraBlur } from "../perf"
import type { PanelBg, PanelState, Payload } from "../types"
import { Genie, STRIPS, type Geometry } from "./genie"
import { Mark, type MarkId } from "./marks"
import css from "./panel.css"

/**
 * The corner panel (v2.2): header with mark, "Livery", the app chip and close; a status line; Theme |
 * Wallpaper tabs; footer "Open Livery". States: ready, working (applying), needs you (one action).
 * It follows Studio's App look (skin). Opening and closing use the 40-strip genie in ./genie.ts.
 */
type Skin = { font: string; glass: string; solid: string; edge: string; shadow: string; text: string; muted: string; line: string; accent: string; onAccent: string; onText: string; radius: number; rowRadius: number; mark: MarkId; ink: string }

const SKINS: Record<string, Skin> = {
  paddock: { font: '"Archivo Variable", "Segoe UI Variable Text", "Segoe UI", system-ui', glass: "rgba(28,29,34,.74)", solid: "#262a3c", edge: "inset 0 1px 0 rgba(255,255,255,.12), inset 0 0 0 1px rgba(255,255,255,.07)", shadow: "0 18px 50px rgba(0,0,0,.38), 0 2px 8px rgba(0,0,0,.25)", text: "#F2F2EF", muted: "rgba(242,242,239,.6)", line: "rgba(255,255,255,.08)", accent: "#F5C400", onAccent: "#16171B", onText: "#16171B", radius: 20, rowRadius: 7, mark: "disc", ink: "#F2F2EF" },
  cockpit: { font: '"IBM Plex Sans", "Segoe UI", system-ui', glass: "rgba(30,33,28,.76)", solid: "#272b38", edge: "inset 0 1px 0 rgba(255,255,255,.1), inset 0 0 0 1px rgba(255,255,255,.06)", shadow: "0 18px 50px rgba(0,0,0,.38), 0 2px 8px rgba(0,0,0,.25)", text: "#E9ECE3", muted: "rgba(233,236,227,.58)", line: "rgba(255,255,255,.07)", accent: "#FFB800", onAccent: "#181A17", onText: "#181A17", radius: 14, rowRadius: 4, mark: "bezel", ink: "#E9ECE3" },
  swatch: { font: '"Instrument Sans Variable", "Segoe UI", system-ui', glass: "rgba(255,255,255,.76)", solid: "#dcdfeb", edge: "inset 0 1px 0 rgba(255,255,255,.95), inset 0 0 0 1px rgba(18,19,22,.06)", shadow: "0 18px 50px rgba(0,0,0,.38), 0 2px 8px rgba(0,0,0,.25)", text: "#121316", muted: "rgba(18,19,22,.58)", line: "rgba(18,19,22,.07)", accent: "#F2C200", onAccent: "#121316", onText: "#FFFFFF", radius: 22, rowRadius: 9, mark: "stripe", ink: "#121316" },
}
const KIND: Record<string, string> = { glass: "Glass", static: "Static", retro: "Retro", gaming: "Gaming", anime: "Anime", comic: "Comic" }
const GROUP: Record<string, string> = { we: "Wallpaper Engine", upload: "My images", builtin: "Built-in" }
const W = 320, EDGE = 16, ORB = 46

let host: HTMLDivElement | null = null
let root: ShadowRoot | null = null
let current: Payload | null = null
let api: { toggle(): void; refresh(): void; isOpen(): boolean; busy(): boolean; pose(p: number): void; frames(): number[]; tab(t: "theme" | "wallpaper"): void ; rects: () => { orb: number[] | null; panel: number[] | null }} | null = null
let working = false
const loaded = new Set<string>()
/** Livery's own fonts reach the page as blobs (host CSPs block font URLs) and become FontFaces. */
async function loadFont(key: string, family: string) {
  if (loaded.has(key)) return
  const url = blobUrl(key)
  if (!url) return
  loaded.add(key)
  try { const f = new FontFace(family, `url(${url})`, { display: "swap" }); await f.load(); document.fonts.add(f) } catch { /* fallback fonts */ }
}
onBlob((k) => { if (k === "font:coolvetica") void loadFont(k, "Coolvetica") })
let workTimer = 0

function patch(v: Record<string, unknown>) {
  working = true
  clearTimeout(workTimer)
  workTimer = setTimeout(() => { working = false; api?.refresh() }, 4000) as unknown as number
  send({ type: "patch", patch: v })
  api?.refresh()
}

const box = (el?: Element | null) => { const r = el?.getBoundingClientRect(); return r && r.width ? [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] : null }
/** Where the orb and the open panel are (CSS px), for a host window that passes other clicks through. */
export function panelStatus() { const r = api?.rects(); return { mounted: !!host?.isConnected, open: api?.isOpen() ?? false, animating: api?.busy() ?? false, frames: api?.frames() ?? [], orb: r?.orb ?? null, panel: r?.panel ?? null } }
/** Test hook: render one exact genie pose (0 closed … 1 open). */
export function panelPose(p: number) { api?.pose(p) }
/** Test hook: switch the panel tab. */
export function panelTab(t: "theme" | "wallpaper") { api?.tab(t) }

export function mountPanel(p: Payload) {
  current = p
  if (!p.orb || !p.panel) { unmountPanel(); return }
  if (host?.isConnected) { working = false; api?.refresh(); return }
  host = document.createElement("div")
  host.id = "livery-panel-host"
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;background:transparent;outline:none;border:0"
  document.documentElement.appendChild(host)
  root = host.attachShadow({ mode: "closed" })
  try { const s = new CSSStyleSheet(); s.replaceSync(css); root.adoptedStyleSheets = [s] } catch { const s = document.createElement("style"); s.textContent = css; root.appendChild(s) }
  const mount = document.createElement("div")
  root.appendChild(mount)
  render(<Panel />, mount)
}

export function updatePanel(p: Payload) {
  current = p
  working = false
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

type Model = { st: PanelState; tab: "theme" | "wallpaper"; sk: Skin; appId: string; working: boolean }

function Slider({ label, k, value, max, unit, sk, ghost }: { label: string; k: "opacity" | "blur" | "dim"; value: number; max: number; unit: string; sk: Skin; ghost?: boolean }) {
  const [v, setV] = useState(value)
  const timer = useRef(0)
  useEffect(() => setV(value), [value])
  const pct = (v / max) * 100
  return <label class="slider" style={{ color: sk.text }}>
    <span class="row"><span>{label}</span><span style={{ color: sk.muted }} class="num">{v}{unit}</span></span>
    <span class="track"><span class="rail" style={{ background: sk.line }} /><span class="fill" style={{ width: `${pct}%`, background: sk.accent }} /><span class="knob" style={{ left: `${pct}%` }} />
      {!ghost && <input type="range" min="0" max={max} value={v} aria-label={label} onInput={(e) => { const n = Number(e.currentTarget.value); setV(n); clearTimeout(timer.current); timer.current = setTimeout(() => patch({ [k]: n }), 120) as unknown as number }} />}
    </span>
  </label>
}

function Thumb({ bg, size }: { bg?: PanelBg; size: string }) {
  const src = bg?.thumb ? blobUrl(bg.thumb) : undefined
  return src ? <img class={size} src={src} alt="" /> : <span class={`${size} ph`} />
}

const COLS = 4, CELL = 44, HEAD = 26
/**
 * Every wallpaper (Wallpaper Engine, my images, built-in) as a grid. Only the rows near the visible
 * part of the scroll area are rendered and only their thumbnails are requested, so ~300 items stay
 * light. The grid starts below the sliders, so rows are measured from that offset.
 */
function WallGrid({ st, sk, ghost }: { st: PanelState; sk: Skin; ghost?: boolean }) {
  const [scroll, setScroll] = useState(0)
  const groups = (["we", "upload", "builtin"] as const).map((g) => ({ g, items: st.backgrounds.filter((b) => b.group === g) })).filter((x) => x.items.length)
  type Line = { y: number; head?: string; items?: PanelBg[] }
  const lines: Line[] = []
  let y = 0
  for (const { g, items } of groups) {
    lines.push({ y, head: `${GROUP[g]} · ${items.length}` }); y += HEAD
    for (let i = 0; i < items.length; i += COLS) { lines.push({ y, items: items.slice(i, i + COLS) }); y += CELL }
  }
  const from = ghost ? 0 : scroll - 120, to = ghost ? 160 : scroll + 300
  const shown = lines.filter((l) => l.y + CELL >= from && l.y <= to)
  if (!ghost) need(shown.flatMap((l) => (l.items || []).map((b) => b.thumb)))
  if (!lines.length) return <p class="hint" style={{ color: sk.muted }}>No wallpapers yet. Subscribe in Steam Workshop or add images in Livery.</p>
  return <div class="gbox" onScroll={ghost ? undefined : (e) => setScroll((e.currentTarget as HTMLDivElement).scrollTop)}><div class="wgrid" style={{ height: `${y}px` }}>
    {shown.map((l) => l.head
      ? <div class="ghead" style={{ top: `${l.y}px`, color: sk.muted }}>{l.head}</div>
      : <div class="grow" style={{ top: `${l.y}px` }}>{l.items!.map((b) => {
        const on = b.id === st.wallpaper
        const style = { outline: on ? `2px solid ${sk.accent}` : "none" }
        return ghost
          ? <span class="gthumb" style={style}><Thumb bg={b} size="gimg" /></span>
          : <button class="gthumb" aria-label={b.label} title={b.badge ? `${b.label} · ${b.badge}` : b.label} aria-pressed={on} onClick={() => patch({ wallpaper: b.id, backdrop: true })} style={style}><Thumb bg={b} size="gimg" /></button>
      })}</div>)}
  </div></div>
}

/** Panel body. `ghost` renders a static copy for the genie strips: no focusables, no ids, opaque backing. */
function Body({ m, ghost = false, close, setTab }: { m: Model; ghost?: boolean; close?: () => void; setTab?: (t: Model["tab"]) => void }) {
  const { st, sk } = m
  const theme = THEMES.find((t) => t.id === st.themeId) || THEMES[0]
  const att = st.attention
  const status = m.working ? { dot: sk.accent, text: `Applying ${theme.name}…`, pulse: true } : att ? { dot: "#ff8a3d", text: "Needs your attention", pulse: false } : { dot: "#3ddc84", text: `${theme.name} is on`, pulse: false }
  const active = st.backgrounds.find((b) => b.id === st.wallpaper)
  const logo = blobUrl(`logo:${m.appId}`)
  const tabs = ["theme", "wallpaper"] as const
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
    e.preventDefault()
    const next = m.tab === "theme" ? "wallpaper" : "theme"
    setTab?.(next)
    requestAnimationFrame(() => (root?.querySelector(`.real [data-tab="${next}"]`) as HTMLElement | null)?.focus())
  }
  const onRowKey = (e: KeyboardEvent) => {
    const rows = [...(root?.querySelectorAll<HTMLElement>(".real .trow") || [])]
    const i = rows.indexOf(e.currentTarget as HTMLElement)
    const j = e.key === "ArrowDown" ? (i + 1) % rows.length : e.key === "ArrowUp" ? (i - 1 + rows.length) % rows.length : e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : -1
    if (j < 0) return
    e.preventDefault()
    rows.forEach((r, k) => r.setAttribute("tabindex", k === j ? "0" : "-1"))
    rows[j].focus()
  }
  const El = (ghost ? "div" : "button") as "button"
  return <div class="shell lv-blur" style={{ fontFamily: sk.font, color: sk.text, borderRadius: `${sk.radius}px`, background: ghost ? sk.solid : sk.glass, boxShadow: `${sk.edge}, ${sk.shadow}` }}>
    <div class="head">
      <span class="glow" style={{ ["--glow" as string]: sk.accent }}><Mark id={sk.mark} size={22} ink={sk.ink} /></span>
      <span class="title">Livery</span>
      <span class="chip" style={{ background: sk.line }}>
        {logo ? <img src={logo} alt="" width={13} height={13} /> : null}
        <span>{st.appName}</span>
        <span class={status.pulse ? "dot pulse" : "dot"} style={{ background: status.dot }} />
      </span>
      {ghost ? <span class="close" style={{ color: sk.muted }}>×</span> : <button class="close" aria-label="Close panel" onClick={close} style={{ color: sk.muted }}>×</button>}
    </div>
    <div class="status" style={{ color: sk.muted }} role={ghost ? undefined : "status"}>{status.text}</div>
    {m.working && <div class="bar" style={{ background: sk.line }}><div class="indet" style={{ background: sk.accent }} /></div>}
    {att && !m.working && <div class="notice">
      <span class="warn">!</span>
      <span class="ntext"><span>{att.text}</span>
        {ghost ? <span class="nbtn" style={{ background: sk.accent, color: sk.onAccent }}>{att.label}</span> : <button class="nbtn" style={{ background: sk.accent, color: sk.onAccent }} onClick={() => send({ type: att.action })}>{att.label}</button>}
      </span>
    </div>}
    <div class="tabs" style={{ background: sk.line }} role={ghost ? undefined : "tablist"}>
      {tabs.map((t) => ghost
        ? <div class="tab" style={m.tab === t ? { background: sk.accent, color: sk.onAccent } : { color: sk.muted }}>{t === "theme" ? "Theme" : "Wallpaper"}</div>
        : <button class="tab" role="tab" data-tab={t} aria-selected={m.tab === t} tabIndex={m.tab === t ? 0 : -1} onClick={() => setTab?.(t)} onKeyDown={onTabKey} style={m.tab === t ? { background: sk.accent, color: sk.onAccent } : { color: sk.muted }}>{t === "theme" ? "Theme" : "Wallpaper"}</button>)}
    </div>
    <div class={m.working ? "body dim" : "body"} role={ghost ? undefined : "tabpanel"}>
      {m.tab === "theme" && <div class="trows" role={ghost ? undefined : "listbox"} aria-label={ghost ? undefined : "Themes"}>
        {THEMES.map((t) => {
          const on = t.id === st.themeId
          return <El class="trow" role={ghost ? undefined : "option"} aria-selected={ghost ? undefined : on} tabIndex={ghost ? undefined : on ? 0 : -1} onKeyDown={ghost ? undefined : onRowKey} onClick={ghost ? undefined : () => patch({ themeId: t.id })} style={{ borderRadius: `${sk.rowRadius}px`, background: on ? sk.line : "transparent", color: sk.text }}>
            <span class="sw" style={{ background: blobUrl(`theme:${t.id}`) ? `center/cover url(${blobUrl(`theme:${t.id}`)})` : t.wall }} />
            <span class="tname">{t.name}</span>
            <span class="kind" style={{ color: sk.muted }}>{KIND[t.kind] || t.kind}</span>
            <span class="check" style={{ color: sk.accent }}>{on ? "✓" : ""}</span>
          </El>
        })}
      </div>}
      {m.tab === "wallpaper" && <div class="wall">
        <div class="row"><span>Wallpaper backdrop</span>
          {ghost ? <span class="switch" style={{ background: st.backdrop ? sk.accent : sk.line }}><span class="k" style={{ left: st.backdrop ? "18px" : "2px" }} /></span>
            : <button class="switch" role="switch" aria-checked={st.backdrop} aria-label="Wallpaper backdrop" onClick={() => patch({ backdrop: !st.backdrop })} style={{ background: st.backdrop ? sk.accent : sk.line }}><span class="k" style={{ left: st.backdrop ? "18px" : "2px" }} /></button>}
        </div>
        <div class="current" style={{ background: sk.line }}>
          <Thumb bg={active} size="cthumb" />
          <span class="cinfo"><span class="cname">{active ? active.label : `${theme.name} art`}</span><span class="cmeta" style={{ color: sk.muted }}>{active ? `${GROUP[active.group]}${active.badge ? ` · ${active.badge}` : ""}` : "Theme"}</span></span>
          {st.backdrop && active && <span class="playing">Playing</span>}
        </div>
        <WallGrid st={st} sk={sk} ghost={ghost} />
        <Slider sk={sk} ghost={ghost} label="Opacity" k="opacity" value={st.opacity} max={100} unit="%" />
        <Slider sk={sk} ghost={ghost} label="Blur" k="blur" value={st.blur} max={40} unit=" px" />
        <Slider sk={sk} ghost={ghost} label="Dim" k="dim" value={st.dim} max={80} unit="%" />
      </div>}
    </div>
    <div class="foot">
      <El class="open" onClick={ghost ? undefined : () => send({ type: "open-studio" })} style={{ background: sk.text, color: sk.onText }}>Open Livery ↗</El>
    </div>
  </div>
}

function Panel() {
  const [, rerender] = useState(0)
  const [tab, setTab] = useState<"theme" | "wallpaper">("theme")
  const real = useRef<HTMLDivElement>(null), wrap = useRef<HTMLDivElement>(null), orb = useRef<HTMLButtonElement>(null)
  const strips = useRef<HTMLDivElement[]>([])
  const genie = useRef<Genie | null>(null)
  const ghostKey = useRef("")
  const p = current!, st = p.panel!
  const sk: Skin = { ...SKINS.swatch, font: '"Coolvetica", "Instrument Sans Variable", "Segoe UI", system-ui', glass: (globalThis as { __LIVERY_PANEL_ONLY__?: boolean }).__LIVERY_PANEL_ONLY__ ? "rgba(38,39,44,.97)" : "rgba(38,39,44,.72)", solid: "#2c2d32", edge: "inset 0 1px 0 rgba(255,255,255,.14), inset 0 0 0 1px rgba(255,255,255,.07)", text: "#F3F3F5", muted: "rgba(243,243,245,.62)", line: "rgba(255,255,255,.09)", onText: "#16171B", ink: "#F3F3F5" }
  const left = false
  const orbLift = useRef(0)
  const [, setLift] = useState(0)
  const model: Model = { st, tab, sk, appId: p.platformId, working }

  const geom = (): Geometry => {
    const w = Math.max(240, Math.min(W, innerWidth - 2 * EDGE))
    const h = Math.round(Math.max(220, Math.min(540, innerHeight - 96 - orbLift.current)))
    const x = Math.round(innerWidth - EDGE - w), y = Math.round(Math.max(8, innerHeight - 70 - orbLift.current - h))
    const tx = innerWidth - 18 - ORB / 2, ty = innerHeight - 18 - orbLift.current - ORB / 2
    return { x, y, w, h, tx, ty }
  }
  const settle = (open: boolean) => {
    setExtraBlur(open ? 1 : 0)
    orb.current?.setAttribute("aria-expanded", String(open))
    if (real.current) real.current.inert = !open
    if (open) (real.current?.querySelector<HTMLElement>("[role=tab][aria-selected=true]"))?.focus({ preventScroll: true })
    else if (!document.hidden) orb.current?.focus({ preventScroll: true })
  }
  const reduced = () => current?.wall.motion === false

  /** The ghost is re-rendered when the panel content changes, never on click. */
  const renderGhost = () => {
    const key = JSON.stringify([st, tab, sk.mark, working, left, innerHeight])
    if (key === ghostKey.current) return
    ghostKey.current = key
    for (const s of strips.current) { const holder = s.firstElementChild as HTMLElement | null; if (holder) render(<Body m={model} ghost />, holder) }
    const idle = (globalThis as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200))
    idle(() => genie.current?.warm())
  }

  api = {
    toggle: () => genie.current?.toggle(),
    refresh: () => rerender((n) => n + 1),
    isOpen: () => genie.current?.open ?? false,
    busy: () => genie.current?.animating() ?? false,
    pose: (v) => genie.current?.pose(v),
    frames: () => genie.current?.lastFrames() ?? [],
    tab: (t) => setTab(t),
    rects: () => ({ orb: orb.current?.hidden ? null : box(orb.current), panel: genie.current?.open || genie.current?.animating() ? box(wrap.current) : null }),
  }

  useEffect(() => {
    genie.current = new Genie(real.current!, wrap.current!, strips.current, geom, settle, reduced)
    genie.current.layout()
    if (real.current) real.current.inert = true
    let kb = false
    const onKey = (e: KeyboardEvent) => {
      kb = true
      if (e.key === "Escape" && genie.current?.open) { e.preventDefault(); e.stopImmediatePropagation(); genie.current.run(0) }
    }
    const onPointer = () => { kb = false }
    const onFocus = (e: FocusEvent) => { const t = e.target as HTMLElement; if (kb && t?.setAttribute) { t.setAttribute("data-focus-visible", ""); t.addEventListener("blur", () => t.removeAttribute("data-focus-visible"), { once: true }) } }
    const vis = () => { if (document.hidden && genie.current?.open) genie.current.run(0) }
    const fs = () => { if (orb.current) orb.current.hidden = !!document.fullscreenElement }
    const resize = () => { avoid(); genie.current?.layout(); ghostKey.current = ""; renderGhost() }
    const regions = () => setTimeout(avoid, 300)
    addEventListener("livery:regions", regions)
    setTimeout(avoid, 1200)
    document.addEventListener("keydown", onKey, true)
    root?.addEventListener("pointerdown", onPointer, true)
    root?.addEventListener("focusin", onFocus as EventListener)
    document.addEventListener("visibilitychange", vis)
    document.addEventListener("fullscreenchange", fs)
    addEventListener("resize", resize, { passive: true })
    const off = onBlob((k) => { if ((k.startsWith("thumb:") || k.startsWith("logo:") || k.startsWith("theme:")) && !genie.current?.animating()) { ghostKey.current = ""; rerender((n) => n + 1) } })
    return () => { document.removeEventListener("keydown", onKey, true); document.removeEventListener("visibilitychange", vis); document.removeEventListener("fullscreenchange", fs); removeEventListener("resize", resize); off(); genie.current?.destroy() }
  }, [])

  useEffect(() => {
    need(["font:coolvetica", ...THEMES.map((t) => `theme:${t.id}`), `logo:${p.platformId}`, ...st.backgrounds.slice(0, 12).map((b) => b.thumb), st.backgrounds.find((b) => b.id === st.wallpaper)?.thumb])
    genie.current?.layout()
    renderGhost()
  })

  function avoid() {
    if (genie.current?.open || genie.current?.animating()) return
    const hostEl = host
    let lift = 0
    for (let i = 0; i < 12; i++) {
      const cx = innerWidth - 18 - ORB / 2, cy = innerHeight - 18 - lift - ORB / 2
      const pts = [[cx, cy], [cx - ORB / 2 + 4, cy], [cx, cy - ORB / 2 + 4], [cx, cy + ORB / 2 - 4]]
      const hit = pts.some(([x, y]) => {
        if (hostEl) hostEl.style.display = "none"
        const el = document.elementFromPoint(x, y)
        if (hostEl) hostEl.style.display = ""
        return !!el?.closest("button, a, input, textarea, select, [role=button], [contenteditable]:not([contenteditable=false])")
      })
      if (!hit) break
      lift += 28
    }
    if (lift !== orbLift.current) { orbLift.current = lift; setLift(lift); genie.current?.layout(); ghostKey.current = "" }
  }

  function drag(e: PointerEvent) {
    const b = e.currentTarget as HTMLButtonElement, start = { x: e.clientX, y: e.clientY }
    let moved = false
    b.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => { if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) moved = true }
    const up = (ev: PointerEvent) => {
      b.removeEventListener("pointermove", move); b.removeEventListener("pointerup", up)
      if (!moved) return
      b.onclick = (event) => { event.preventDefault(); event.stopImmediatePropagation(); b.onclick = null }
    }
    b.addEventListener("pointermove", move); b.addEventListener("pointerup", up)
  }

  const g = geom(), sh = g.h / STRIPS
  const pip = working ? sk.accent : st.attention ? "#ff8a3d" : ""
  return <div class={st && current?.wall.motion === false ? "wrap still" : "wrap"}>
    <div ref={wrap} class="strips" aria-hidden="true">
      {Array.from({ length: STRIPS }, (_, i) => <div class="strip" ref={(el) => { if (el) strips.current[i] = el }} style={{ left: `${g.x}px`, top: `${g.y + i * sh}px`, width: `${g.w}px`, height: `${sh}px` }}><div class="holder" style={{ top: `${-i * sh}px`, width: `${g.w}px`, height: `${g.h}px` }} /></div>)}
    </div>
    <div ref={real} class="real" data-blur="off" style={{ left: `${g.x}px`, top: `${g.y}px`, width: `${g.w}px`, height: `${g.h}px` }}>
      <Body m={model} close={() => genie.current?.run(0)} setTab={setTab} />
    </div>
    <button ref={orb} class="orb" style={{ right: "18px", bottom: `${18 + orbLift.current}px` }} aria-label="Livery" aria-expanded="false" onPointerDown={drag} onClick={() => genie.current?.toggle()}>
      <span class="halo" style={{ ["--glow" as string]: sk.accent }} />
      <span class="glow" style={{ ["--glow" as string]: sk.accent }}><Mark id={sk.mark} size={26} ink="#F4F4F2" /></span>
      {pip && <span class={working ? "pip pulse" : "pip"} style={{ background: pip }} />}
    </button>
  </div>
}
