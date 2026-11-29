import { createContext, useContext, useMemo, useState, useEffect, useRef, useCallback, type ReactNode } from "react"
import { toast } from "sonner"
import { adoptMediaKey, api, discover, mediaUrl, subscribe } from "@/lib/engine"
import { invoke, isTauri } from "@tauri-apps/api/core"
import type { LogoId, NameId } from "@/brand"
import { themeById, type Theme } from "@/themes"
import { applyLookToDocument, readDark, saveDark } from "@/lib/looks"

export type View = "home" | "themes" | "wallpapers" | "apps" | "settings"

/** Apps Livery supports. Anything else the engine reports is ignored. */
export const SUPPORTED_APPS = ["antigravity", "claude", "chatgpt", "codex", "opencode", "deepseek", "cursor", "grok"] as const

export type AppId = string
export type AppStatus = "styled" | "scanning" | "not-running" | "paused" | "native-only" | "needs-relaunch" | "installed" | "not-installed" | "running"
export type AppState = { id: AppId; name: string; status: AppStatus; theme: string; enabled?: boolean; installed?: boolean; running?: boolean }

export type Upload = { id: string; name: string; url: string; w: number; h: number; video?: boolean }

/** One pickable background. `id` is the config `wallpaper` value. */
export type Background = { id: string; label: string; thumb?: string; badge?: string; group: "we" | "upload" | "builtin"; still?: boolean }

export type Settings = {
  startWithWindows?: boolean; keepRunning?: boolean; autoUpdate?: boolean; pauseHidden?: boolean; batterySaver?: boolean
  watchWorkshop?: boolean; weAutoDiscover?: boolean; weCustomPaths?: string[]; firstRunDone?: boolean
  /** Studio's look. Always "swatch" now; kept so the corner panel matches. */
  look?: string
  /** ISO date the Terms of use were accepted */
  termsAccepted?: string
  /** anonymous usage stats (install ID, version, daily active ping) */
  telemetry?: boolean
  /** Wallpaper Engine was connected once; Studio never asks again */
  weConnected?: boolean
  /** Studio's dark mode (the local copy in `livery:dark` wins, so the window never flashes) */
  dark?: boolean
  /** Connect supported apps to Livery when they open (default on) */
  autoAttach?: boolean
  /** Also reconnect apps that are already open when Livery starts (default on) */
  autoAttachRunning?: boolean
}

/**
 * Local copy of the first-run and privacy choices. The engine may not know these keys yet (an older engine
 * drops them), so Studio keeps them here too and treats either copy as the truth.
 */
type LocalPrefs = Pick<Settings, "firstRunDone" | "termsAccepted" | "telemetry" | "weConnected">
const PREFS_KEY = "livery:prefs"
function readPrefs(): LocalPrefs {
  try { const v = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}"); return v && typeof v === "object" ? v : {} } catch { return {} }
}
function savePrefs(p: LocalPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)) } catch { /* storage blocked: the engine copy still holds it */ }
}

/** Activity survives restarts: the newest ACTIVITY_CAP entries are kept in localStorage. */
export const ACTIVITY_KEY = "livery:activity"
export const ACTIVITY_CAP = 300
function readActivity(): Activity[] {
  try {
    const v = JSON.parse(localStorage.getItem(ACTIVITY_KEY) || "[]")
    return Array.isArray(v) ? v.filter((a) => a && typeof a.text === "string" && typeof a.at === "number").slice(0, ACTIVITY_CAP) : []
  } catch { return [] }
}

/** Engine config, version 4. */
export type Config = {
  version?: number; enabled: boolean; themeId: string; backdrop: boolean; wallpaper: string
  opacity: number; blur: number; dim: number
  perApp: Record<string, { enabled?: boolean; themeId?: string | null }>
  motion: boolean; orb: boolean; settings: Settings
}

const DEFAULT_CONFIG: Config = {
  version: 4, enabled: true, themeId: "smoke", backdrop: true, wallpaper: "theme", opacity: 100, blur: 0, dim: 18,
  perApp: {}, motion: true, orb: true, settings: {},
}

/** Same rule the engine uses, for state snapshots that do not carry a ready-made list. */
export function badgeFor(w: number, h: number, kind?: string) {
  if (kind === "still") return "still image"
  if (w && (w < 1920 || h < 1080)) return "small"
  if (w >= 7680) return "8K"
  if (w >= 3840) return "4K"
  if (kind === "scene") return "scene"
  if (kind === "video") return "video"
  return w >= 2560 ? "QHD" : w ? `${h}p` : ""
}

function backgroundsFrom(state: any): Background[] {
  if (Array.isArray(state.backgrounds)) return state.backgrounds
  const out: Background[] = []
  for (const w of state.we?.items || []) {
    if (w.ok === false) continue
    out.push({ id: `we:${w.id}`, label: w.title, thumb: w.hasThumb === false ? undefined : `thumb:we:${w.id}`, badge: badgeFor(w.width || 0, w.height || 0, w.kind), group: "we", still: w.kind === "still" })
  }
  for (const u of state.uploads || []) out.push({ id: `vault:${u.id}`, label: u.name || u.id, thumb: `thumb:vault:${u.id}`, badge: badgeFor(u.width || 0, u.height || 0, u.kind), group: "upload" })
  for (const b of state.builtin || []) out.push({ id: `builtin:${b.id}`, label: b.name, thumb: `thumb:builtin:${b.id}`, group: "builtin" })
  return out
}

/** One line in the activity feed. `app` is an app id, or "we" for wallpaper news. */
export type Activity = { id: number; app: string; text: string; at: number; warn?: boolean }

const ATTENTION: AppStatus[] = ["needs-relaunch", "native-only"]

/** Activity line for an app whose desktop build refuses themes: what to do instead. */
function nativeOnlyNote(a: Pick<AppState, "id" | "name">) {
  if (a.id === "claude") return "Claude follows your Livery theme and wallpaper in its Code tab (through Claude's own theme support). Restart Claude once after installing Livery."
  return `${a.name} blocks themes in this version. Update ${a.name}, then press Look for apps on the Apps page.`
}

/** What changed for an app between two snapshots, in plain words, or null when nothing worth saying did. */
function describeChange(prev: AppState | undefined, next: AppState, themeName: string): Omit<Activity, "id" | "at"> | null {
  if (!prev || prev.status === next.status) return null
  if (next.status === "styled") return { app: next.id, text: `${themeName} applied` }
  if (next.status === "scanning") return { app: next.id, text: `Applying ${themeName}` }
  if (next.status === "needs-relaunch") return { app: next.id, text: `${next.name} needs a restart to be themed. Restart it from Apps.`, warn: true }
  if (next.status === "native-only") return { app: next.id, text: nativeOnlyNote(next), warn: true }
  if (prev.status === "styled" && (next.status === "not-running" || next.status === "installed")) return { app: next.id, text: `${next.name} closed` }
  if (next.status === "paused") return { app: next.id, text: `Turned off for ${next.name}` }
  return null
}

/** Longest wait between a change in Studio and the engine hearing about it (sliders included). */
const WRITE_MS = 90

function mergeConfig(a: any, b: any) {
  return {
    ...a, ...b,
    ...(b.settings ? { settings: { ...a.settings, ...b.settings } } : {}),
    ...(b.perApp ? { perApp: Object.fromEntries([...new Set([...Object.keys(a.perApp || {}), ...Object.keys(b.perApp)])].map((id) => [id, { ...a.perApp?.[id], ...b.perApp[id] }])) } : {}),
  }
}

/** Leaf paths of a config patch: `settings` and `perApp.<id>` merge key by key, everything else is a value. */
function flatten(p: Record<string, any>): [string[], unknown][] {
  const out: [string[], unknown][] = []
  for (const [k, v] of Object.entries(p)) {
    if (k === "settings" && v && typeof v === "object") for (const [sk, sv] of Object.entries(v)) out.push([[k, sk], sv])
    else if (k === "perApp" && v && typeof v === "object") for (const [id, o] of Object.entries(v as Record<string, any>)) for (const [ok, ov] of Object.entries(o || {})) out.push([[k, id, ok], ov])
    else out.push([[k], v])
  }
  return out
}

function setPath<T extends Record<string, any>>(obj: T, path: string[], value: unknown): T {
  if (path.length === 1) return { ...obj, [path[0]]: value }
  const [head, ...rest] = path
  return { ...obj, [head]: setPath({ ...(obj[head] || {}) }, rest, value) }
}

function hasPath(obj: any, path: string[]) {
  let o = obj
  for (const k of path) { if (!o || typeof o !== "object" || !Object.hasOwn(o, k)) return false; o = o[k] }
  return true
}

function sameJson(a: unknown, b: unknown) {
  try { return JSON.stringify(a) === JSON.stringify(b) } catch { return false }
}

type Store = {
  online: boolean; error: string; retry: () => void; refresh: () => Promise<void>
  config: Config; patch: (p: Record<string, any>) => void
  we: any; perf: any; settings: Settings
  view: View; setView: (v: View) => void
  nameId: NameId; logoId: LogoId
  themeId: string; theme: Theme; setTheme: (id: string) => void
  motion: boolean
  apps: AppState[]; setAppTheme: (id: string, themeId: string) => void; setAppEnabled: (id: string, on: boolean) => void
  backgrounds: Background[]; uploads: Upload[]
  /** Picks a background and turns the wallpaper backdrop on. */
  pickBackground: (id: string) => void
  /** Changes, newest first; kept across restarts (localStorage, capped). */
  activity: Activity[]
  pushActivity: (items: Omit<Activity, "id" | "at">[]) => void
  /** First run: the Welcome dialog was seen / the Terms of use were accepted (engine or local copy). */
  firstRunDone: boolean; termsAccepted: string
  acceptTerms: () => void
  /** Anonymous usage stats, on unless turned off in Settings → Privacy. */
  telemetry: boolean; setTelemetry: (on: boolean) => void
  /** Wallpaper Engine was connected (once is enough). */
  weConnected: boolean; markWeConnected: () => void
  /** Engine version, when known. */
  version: string
  /** Studio's dark mode. */
  dark: boolean; setDark: (on: boolean) => void
  /** Apps that are themed right now, out of the supported ones. */
  themedCount: number; supportedCount: number
  /** Effective theme id for an app (its own, or the global one). */
  themeFor: (a: AppState) => string
  /** The app's own theme choice, or "global". */
  appThemeId: (a: AppState) => string
  /** Name of what is behind the apps right now. */
  wallpaperName: string
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>("home")
  const [cfg, setCfg] = useState<Config>(DEFAULT_CONFIG)
  const [apps, updateApps] = useState<AppState[]>([])
  const [backgrounds, setBackgrounds] = useState<Background[]>([])
  const [uploads, updateUploads] = useState<Upload[]>([])
  const [we, setWe] = useState<any>({ items: [], stats: {}, scanning: true })
  const [perf, setPerf] = useState<any>(null)
  const [online, setOnline] = useState(false)
  const [error, setError] = useState("")
  const [activity, setActivity] = useState<Activity[]>(readActivity)
  const [prefs, setPrefs] = useState<LocalPrefs>(readPrefs)
  const [version, setVersion] = useState("")
  const [localDark, setLocalDark] = useState<boolean | null>(readDark)
  const prevApps = useRef<Map<string, AppState> | null>(null)
  const activitySeq = useRef(activity.reduce((m, a) => Math.max(m, a.id || 0), 0))
  const lookSynced = useRef(false)
  const themeNameRef = useRef("")
  const pushActivity = useCallback((items: Omit<Activity, "id" | "at">[]) => {
    if (!items.length) return
    const now = Date.now()
    setActivity((a) => [...items.map((x) => ({ ...x, id: ++activitySeq.current, at: now })), ...a].slice(0, ACTIVITY_CAP))
  }, [])
  useEffect(() => { try { localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity)) } catch { /* storage blocked */ } }, [activity])
  const updatePrefs = useCallback((p: LocalPrefs) => setPrefs((old) => { const next = { ...old, ...p }; savePrefs(next); return next }), [])
  // ---- config sync ------------------------------------------------------------------------------
  // Every user action changes `cfg` in the same frame (optimistic). The write goes to the engine at most
  // every WRITE_MS. Until the engine acknowledges it, the optimistic value is laid over anything the engine
  // reports, so an echo of an older state (our own write in flight, or a poll that started before it) never
  // makes a control jump back. Changes made elsewhere (the corner panel, the tray) arrive as SSE `config`
  // events and show at once for every key Studio is not writing right now.
  const pending = useRef<Record<string, any>>({})
  const optimistic = useRef(new Map<string, { path: string[]; value: unknown; seq: number }>())
  const seq = useRef(0)
  const writeGen = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const saving = useRef(false)
  const refreshing = useRef(false)
  const refreshAgain = useRef(false)
  const remember = useCallback((p: Record<string, any>) => {
    const n = ++seq.current
    for (const [path, value] of flatten(p)) optimistic.current.set(path.join("."), { path, value, seq: n })
  }, [])
  /** The engine's config with every unconfirmed local change laid over it. */
  const applyServer = useCallback((server: any) => {
    let next: Config = { ...DEFAULT_CONFIG, ...server, settings: { ...server?.settings }, perApp: { ...server?.perApp } }
    for (const { path, value } of optimistic.current.values()) next = setPath(next, path, value)
    setCfg((c) => (sameJson(c, next) ? c : next))
  }, [])
  const refresh = useCallback(async () => {
    if (refreshing.current) { refreshAgain.current = true; return }
    refreshing.current = true
    try {
      do {
        refreshAgain.current = false
        const gen = writeGen.current
        const state = await api("/api/state")
        setOnline(true); setError("")
        adoptMediaKey(state.mediaKey)
        if (gen === writeGen.current) applyServer(state.config)
        const nextApps: AppState[] = (state.apps || []).filter((a: AppState) => (SUPPORTED_APPS as readonly string[]).includes(a.id))
        updateApps((prev) => (sameJson(prev, nextApps) ? prev : nextApps))
        const global = state.config?.themeId
        if (prevApps.current) {
          const changes = nextApps.map((a) => describeChange(prevApps.current!.get(a.id), a, themeById(a.theme && a.theme !== "global" ? a.theme : global).name)).filter(Boolean) as Omit<Activity, "id" | "at">[]
          pushActivity(changes)
        } else {
          // First snapshot: say what needs the user, so the feed is useful from the start.
          pushActivity(nextApps.filter((a) => ATTENTION.includes(a.status)).map((a) => describeChange({ ...a, status: "installed" }, a, "")!).filter(Boolean))
        }
        prevApps.current = new Map(nextApps.map((a) => [a.id, a]))
        if (typeof state.version === "string") setVersion(state.version)
        // Swatchbook is the only look: tell the engine once, so the corner panel matches Studio.
        if (!lookSynced.current) {
          lookSynced.current = true
          if (state.config?.settings?.look !== "swatch") void api("/api/config", "PATCH", { settings: { look: "swatch" } }).catch(() => {})
        }
        const nextWe = state.we || { items: [], stats: {} }
        setWe((prev: any) => (sameJson(prev, nextWe) ? prev : nextWe))
        const nextBgs = backgroundsFrom(state)
        // Same list, same array: the wallpaper grid (hundreds of tiles) does not re-render on every poll.
        setBackgrounds((prev) => (sameJson(prev, nextBgs) ? prev : nextBgs))
        const nextUploads: Upload[] = (state.uploads || []).map((u: any) => ({ id: u.id, name: u.name, url: mediaUrl(`thumb:vault:${u.id}`), w: u.width, h: u.height, video: u.kind === "video" }))
        updateUploads((prev) => (sameJson(prev, nextUploads) ? prev : nextUploads))
        let shell = null
        if (isTauri()) shell = await invoke("perf_snapshot").catch(() => null)
        setPerf({ ...state.perf, shell })
      } while (refreshAgain.current)
    } catch (e) { setOnline(false); setError(String((e as Error).message)) }
    finally { refreshing.current = false }
  }, [pushActivity, applyServer])
  // Config only: cheap, used for every SSE `config` event so corner-panel changes show within a frame or two.
  const pulling = useRef(false)
  const pullAgain = useRef(false)
  const pullConfig = useCallback(async () => {
    if (pulling.current) { pullAgain.current = true; return }
    pulling.current = true
    try {
      do {
        pullAgain.current = false
        const gen = writeGen.current
        const c = await api("/api/config")
        setOnline(true); setError("")
        // An acknowledgement landed while this was in flight: it carried a config at least as new.
        if (gen === writeGen.current) applyServer(c)
      } while (pullAgain.current)
    } catch { /* the poll and the SSE reconnect report being offline */ }
    finally { pulling.current = false }
  }, [applyServer])
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const flush = useCallback(async () => {
    timer.current = undefined
    if (saving.current || !Object.keys(pending.current).length) return
    const body = pending.current, sentSeq = seq.current
    pending.current = {}; saving.current = true
    let ack: any = null
    try { ack = await api("/api/config", "PATCH", body) }
    catch (e) { toast.error(`Could not save: ${(e as Error).message}`) }
    finally {
      saving.current = false
      // Everything up to this write is now the engine's to report (or was refused: show the engine's value).
      for (const [k, o] of optimistic.current) if (o.seq <= sentSeq && !hasPath(pending.current, o.path)) optimistic.current.delete(k)
      writeGen.current++
      if (ack && typeof ack === "object" && "themeId" in ack) applyServer(ack)
      else void pullConfig()
      if (Object.keys(pending.current).length) void flushRef.current()
      else void refresh()
    }
  }, [refresh, pullConfig, applyServer])
  useEffect(() => { flushRef.current = flush }, [flush])
  /** Network writes are throttled to one every WRITE_MS, so a dragged slider stays live in the corner panel too. */
  const queueWrite = useCallback(() => {
    if (timer.current === undefined) timer.current = setTimeout(() => void flushRef.current(), WRITE_MS)
  }, [])
  const patch = useCallback((p: Record<string, any>) => {
    remember(p)
    setCfg((c) => mergeConfig(c, p)); pending.current = mergeConfig(pending.current, p)
    queueWrite()
  }, [remember, queueWrite])
  useEffect(() => {
    let disposed = false, off: (() => void) | undefined, tick: ReturnType<typeof setTimeout>
    let stateTimer: ReturnType<typeof setTimeout> | undefined
    const soon = () => { clearTimeout(stateTimer); stateTimer = setTimeout(() => void refresh(), 120) }
    void subscribe({
      config: () => { void pullConfig(); soon() },
      state: soon,
      notice: (m) => { toast(m); pushActivity([{ app: "livery", text: m }]) },
    }).then((fn) => { if (disposed) fn(); else off = fn }).catch((e) => setError(e.message))
    const poll = async () => { if (!document.hidden) await refresh(); if (!disposed) tick = setTimeout(poll, 5000) }
    tick = setTimeout(poll, 5000)
    // Back from the tray or another window: catch up at once.
    const wake = () => { if (!document.hidden) void refresh() }
    document.addEventListener("visibilitychange", wake)
    return () => { disposed = true; off?.(); clearTimeout(tick); clearTimeout(stateTimer); clearTimeout(timer.current); document.removeEventListener("visibilitychange", wake) }
  }, [refresh, pullConfig, pushActivity])
  const theme = useMemo(() => themeById(cfg.themeId), [cfg.themeId])
  const setTheme = (id: string) => {
    const t = themeById(id)
    // The engine resets opacity/blur/dim to the theme's defaults; mirror that locally so the sliders do not jump.
    remember({ themeId: id, opacity: t.opacity, blur: t.blur, dim: t.dim })
    setCfg((c) => ({ ...c, themeId: id, opacity: t.opacity, blur: t.blur, dim: t.dim }))
    if (themeNameRef.current !== t.name) pushActivity([{ app: "livery", text: `${t.name} picked for every app` }])
    themeNameRef.current = t.name
    const { opacity: _o, blur: _b, dim: _d, ...rest } = pending.current
    pending.current = { ...rest, themeId: id }
    queueWrite()
  }
  // Studio's own per-app choice wins over the last app snapshot, so a pick shows before the engine reports it.
  const appThemeId = (a: AppState) => {
    const own = cfg.perApp?.[a.id]
    if (own && Object.hasOwn(own, "themeId")) return own.themeId || "global"
    return a.theme || "global"
  }
  const themeFor = (a: AppState) => { const id = appThemeId(a); return id !== "global" ? id : cfg.themeId }
  const bg = backgrounds.find((b) => b.id === cfg.wallpaper)
  const wallpaperName = cfg.backdrop && bg ? bg.label : `${theme.name} art`
  const st = cfg.settings || {}
  const termsAccepted = (typeof st.termsAccepted === "string" && st.termsAccepted) || prefs.termsAccepted || ""
  const acceptTerms = () => {
    const at = new Date().toISOString()
    updatePrefs({ firstRunDone: true, termsAccepted: at, telemetry: true })
    // Separate from the batched patch: an engine that rejects the new keys must not block other saves.
    // The local copy above already keeps the dialog from showing again.
    setCfg((c) => mergeConfig(c, { settings: { firstRunDone: true, termsAccepted: at, telemetry: true } }))
    void api("/api/config", "PATCH", { settings: { firstRunDone: true, termsAccepted: at, telemetry: true } })
      .catch(() => api("/api/config", "PATCH", { settings: { firstRunDone: true } }))
      .catch(() => {})
      .finally(() => void refresh())
  }
  // The local copy wins (it is what paints the first frame); a fresh profile adopts the engine's copy.
  const engineDark = cfg.settings?.dark
  const dark = localDark ?? (typeof engineDark === "boolean" ? engineDark : false)
  useEffect(() => {
    applyLookToDocument(dark)
    if (localDark === null && typeof engineDark === "boolean") saveDark(engineDark)
  }, [dark, localDark, engineDark])
  const setDark = (on: boolean) => { saveDark(on); setLocalDark(on); applyLookToDocument(on); patch({ settings: { dark: on } }) }
  const value: Store = {
    online, error, retry: () => { void discover().then(refresh) }, refresh,
    config: cfg, patch, we, perf, settings: cfg.settings || {},
    view, setView, nameId: "livery", logoId: "grain",
    themeId: cfg.themeId, theme, setTheme, motion: cfg.motion,
    apps,
    setAppTheme: (id, themeId) => patch({ perApp: { [id]: { themeId: themeId === "global" ? null : themeId } } }),
    setAppEnabled: (id, on) => patch({ perApp: { [id]: { enabled: on } } }),
    backgrounds, uploads,
    pickBackground: (id) => {
      const b = backgrounds.find((x) => x.id === id)
      if (b && (id !== cfg.wallpaper || !cfg.backdrop)) pushActivity([{ app: b.group === "we" ? "we" : "wall", text: `Wallpaper set to ${b.label}` }])
      patch({ wallpaper: id, backdrop: true })
    },
    activity, pushActivity,
    firstRunDone: !!st.firstRunDone || !!prefs.firstRunDone, termsAccepted, acceptTerms,
    telemetry: typeof st.telemetry === "boolean" ? st.telemetry : prefs.telemetry !== false,
    setTelemetry: (on) => { updatePrefs({ telemetry: on }); patch({ settings: { telemetry: on } }) },
    weConnected: !!st.weConnected || !!prefs.weConnected,
    markWeConnected: () => { updatePrefs({ weConnected: true }); patch({ settings: { weConnected: true } }) },
    version, dark, setDark,
    themedCount: apps.filter((a) => a.status === "styled").length, supportedCount: SUPPORTED_APPS.length,
    themeFor, appThemeId, wallpaperName,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error("useStore outside provider")
  return s
}
