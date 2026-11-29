// Livery's corner panel for apps Livery cannot enter (Claude Desktop): this page runs in Livery's own small,
// transparent window that the shell keeps on the app's bottom-right corner. The runtime runs here in panel-only
// mode and talks to the engine over the same local API the Companion extension uses.
import { invoke } from "@tauri-apps/api/core"

type Info = { port: number; token: string }
type Runtime = {
  applyUpdate(p: unknown): void
  blobBegin(k: string, mime: string | null): void
  blobChunk(k: string, b64: string): void
  blobEnd(k: string): void
  blobMissing(k: string): void
  respond(id: string, data: unknown): void
  status(): { panel?: { mounted: boolean; open: boolean; orb: number[] | null; panel: number[] | null } }
}

const PLATFORM = "claude"
const W = window as unknown as { __LIVERY__?: Runtime; __LIVERY_BRIDGE__?: (json: string) => void; __LIVERY_PANEL_ONLY__?: boolean }
W.__LIVERY_PANEL_ONLY__ = true

let info: Info | null = null
let key = ""
let shown = false

const note = (m: unknown) => void invoke("overlay_log", { msg: String((m as Error)?.message ?? m) }).catch(() => undefined)
addEventListener("error", (e) => note(e.message))
addEventListener("unhandledrejection", (e) => note(e.reason))

const base = () => `http://127.0.0.1:${info!.port}`

async function connect() {
  info = await invoke<Info>("get_engine")
  const r = await fetch(`${base()}/api/extension/key`, { headers: { Authorization: `Bearer ${info.token}` } })
  if (!r.ok) throw new Error(`engine ${r.status}`)
  key = (await r.json()).key
}

async function call(path: string, method = "GET", body?: unknown) {
  if (!key) await connect()
  let r = await fetch(base() + path, { method, headers: { "X-Livery-Ext": key, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.status === 401) { await connect(); r = await fetch(base() + path, { method, headers: { "X-Livery-Ext": key, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }) }
  if (!r.ok) throw new Error(`engine ${r.status}`)
  return r
}

function b64(bytes: Uint8Array) {
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

async function feed(keys: string[]) {
  const api = W.__LIVERY__
  if (!api) return
  for (const k of keys.slice(0, 64)) {
    try {
      const r = await call(`/api/ext/media?key=${encodeURIComponent(k)}`)
      const bytes = new Uint8Array(await r.arrayBuffer())
      api.blobBegin(k, r.headers.get("content-type"))
      for (let at = 0; at < bytes.length; at += 256 * 1024) api.blobChunk(k, b64(bytes.subarray(at, at + 256 * 1024)))
      api.blobEnd(k)
    } catch {
      api.blobMissing(k)
    }
  }
}

W.__LIVERY_BRIDGE__ = (json: string) => {
  let msg: { type?: string; id?: string; keys?: string[] }
  try { msg = JSON.parse(json) } catch { return }
  void (async () => {
    try {
      if (msg.type === "need") { await feed(msg.keys || []); return }
      const r = await (await call(`/api/ext/message?platform=${PLATFORM}`, "POST", { msg })).json()
      if (msg.id) W.__LIVERY__?.respond(msg.id, r.response ?? r)
      if (msg.type === "patch") void refresh()
    } catch { /* the engine may be restarting */ }
  })()
}

let refreshing = false
let again = false
async function refresh() {
  if (refreshing) { again = true; return }
  refreshing = true
  try {
    const r = await (await call(`/api/ext/payload?platform=${PLATFORM}`)).json()
    if (r?.payload) { W.__LIVERY__?.applyUpdate(r.payload); shown = true }
    else if (shown) { W.__LIVERY__?.applyUpdate({ enabled: false }); shown = false }
  } catch (e) { note(`payload: ${(e as Error)?.message ?? e}`) }
  refreshing = false
  if (again) { again = false; void refresh() }
}

/** Any engine event (a theme, wallpaper or setting change anywhere) refreshes the panel. */
async function events() {
  for (;;) {
    try {
      if (!key) await connect()
      const r = await fetch(`${base()}/api/ext/events`, { headers: { "X-Livery-Ext": key } })
      if (!r.ok || !r.body) throw new Error("events")
      const reader = r.body.getReader()
      for (;;) { const { done } = await reader.read(); if (done) break; void refresh() }
    } catch { key = "" }
    await new Promise((res) => setTimeout(res, 2000))
  }
}

/** Tells the shell where the orb and panel are, so every other click goes through to the app below. */
let last = ""
let lastAt = 0
function report() {
  const p = W.__LIVERY__?.status()?.panel
  const state = { visible: shown && !!p?.mounted, open: !!p?.open, orb: p?.orb ?? null, panel: p?.panel ?? null }
  const s = JSON.stringify(state)
  // on change at once, and every 2 s anyway, so a lost message can never leave the orb hidden
  if (s === last && Date.now() - lastAt < 2000) return
  last = s
  lastAt = Date.now()
  void invoke("overlay_hit", { state }).catch(() => undefined)
}

async function start() {
  // The shell loads the runtime into this page (the page's own policy only runs Livery's bundled scripts).
  await invoke("overlay_ready").catch((e) => note(`runtime: ${e}`))
  for (let i = 0; i < 100 && !W.__LIVERY__; i++) await new Promise((r) => setTimeout(r, 50))
  if (!W.__LIVERY__) note("runtime did not start")
  await refresh()
  void events()
  setInterval(report, 100)
}

void start()
