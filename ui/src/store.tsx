import { createContext, useContext, useMemo, useState, useEffect, useRef, useCallback, type ReactNode } from "react"
import { toast } from "sonner"
import { api, discover, mediaUrl, subscribe } from "@/lib/engine"
import { invoke, isTauri } from "@tauri-apps/api/core"
import type { LogoId, NameId } from "@/brand"
import { themeById, type Theme } from "@/themes"
import { DEFAULT_LOOK, applyLookToDocument, isLook, readSavedLook, saveLook, type LookId } from "@/lib/looks"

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
  /** Studio's own look */
  look?: LookId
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

/** What changed for an app between two snapshots, in plain words, or null when nothing worth saying did. */
function describeChange(prev: AppState | undefined, next: AppState, themeName: string): Omit<Activity, "id" | "at"> | null {
  if (!prev || prev.status === next.status) return null
  if (next.status === "styled") return { app: next.id, text: `${themeName} applied` }
  if (next.status === "scanning") return { app: next.id, text: `Applying ${themeName}` }
  if (next.status === "needs-relaunch") return { app: next.id, text: `${next.name} needs a restart to be themed. Restart it from Apps.`, warn: true }
  if (next.status === "native-only") return { app: next.id, text: `${next.name} blocks themes. Open it from the Apps page.`, warn: true }
  if (prev.status === "styled" && (next.status === "not-running" || next.status === "installed")) return { app: next.id, text: `${next.name} closed` }
  if (next.status === "paused") return { app: next.id, text: `Turned off for ${next.name}` }
  return null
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
  /** Studio's own look. Saved in this Studio and sent to the engine as settings.look. */
  look: LookId; setLook: (id: LookId) => void
  /** Recent changes, newest first. */
  activity: Activity[]
  /** Apps that are themed right now, out of the supported ones. */
  themedCount: number; supportedCount: number
  /** Effective theme id for an app (its own, or the global one). */
  themeFor: (a: AppState) => string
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
  const [look, setLookState] = useState<LookId>(() => readSavedLook() ?? DEFAULT_LOOK)
  const [activity, setActivity] = useState<Activity[]>([])
  const prevApps = useRef<Map<string, AppState> | null>(null)
  const activitySeq = useRef(0)
  const lookSynced = useRef(false)
  const themeNameRef = useRef("")
  const pushActivity = useCallback((items: Omit<Activity, "id" | "at">[]) => {
    if (!items.length) return
    const now = Date.now()
    setActivity((a) => [...items.map((x) => ({ ...x, id: ++activitySeq.current, at: now })), ...a].slice(0, 30))
  }, [])
  const pending = useRef<Record<string, any>>({})
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const saving = useRef(false)
  const refreshing = useRef(false)
  const revision = useRef(0)
  const refresh = useCallback(async () => {
    if (refreshing.current) return
    refreshing.current = true
    const requestedRevision = revision.current
    try {
      const state = await api("/api/state")
      setOnline(true); setError("")
      if (requestedRevision === revision.current && !saving.current && !Object.keys(pending.current).length) setCfg({ ...DEFAULT_CONFIG, ...state.config, settings: { ...state.config?.settings } })
      const nextApps: AppState[] = (state.apps || []).filter((a: AppState) => (SUPPORTED_APPS as readonly string[]).includes(a.id))
      updateApps(nextApps)
      const global = state.config?.themeId
      if (prevApps.current) {
        const changes = nextApps.map((a) => describeChange(prevApps.current!.get(a.id), a, themeById(a.theme && a.theme !== "global" ? a.theme : global).name)).filter(Boolean) as Omit<Activity, "id" | "at">[]
        pushActivity(changes)
      } else {
        // First snapshot: say what needs the user, so the feed is useful from the start.
        pushActivity(nextApps.filter((a) => ATTENTION.includes(a.status)).map((a) => describeChange({ ...a, status: "installed" }, a, "")!).filter(Boolean))
      }
      prevApps.current = new Map(nextApps.map((a) => [a.id, a]))
      // Studio's look: this Studio's saved choice wins; otherwise adopt the engine's.
      const engineLook = state.config?.settings?.look
      if (!lookSynced.current) {
        lookSynced.current = true
        const saved = readSavedLook()
        if (!saved && isLook(engineLook)) setLookState(engineLook)
        else if (saved && engineLook !== saved) void api("/api/config", "PATCH", { settings: { look: saved } }).catch(() => {})
      }
      setWe(state.we || { items: [], stats: {} })
      setBackgrounds(backgroundsFrom(state))
      updateUploads((state.uploads || []).map((u: any) => ({ id: u.id, name: u.name, url: mediaUrl(`thumb:vault:${u.id}`), w: u.width, h: u.height, video: u.kind === "video" })))
      let shell = null
      if (isTauri()) shell = await invoke("perf_snapshot").catch(() => null)
      setPerf({ ...state.perf, shell })
    } catch (e) { setOnline(false); setError(String((e as Error).message)) }
    finally { refreshing.current = false }
  }, [pushActivity])
  const flushRef = useRef<() => Promise<void>>(async () => {})
  const flush = useCallback(async () => {
    if (saving.current || !Object.keys(pending.current).length) return
    const body = pending.current; pending.current = {}; saving.current = true
    try { await api("/api/config", "PATCH", body) }
    catch (e) { toast.error(`Could not save: ${(e as Error).message}`) }
    finally { saving.current = false; if (Object.keys(pending.current).length) timer.current = setTimeout(() => void flushRef.current(), 150); else void refresh() }
  }, [refresh])
  useEffect(() => { flushRef.current = flush }, [flush])
  const patch = useCallback((p: Record<string, any>) => {
    revision.current++
    const merge = (a: any, b: any) => ({
      ...a, ...b,
      ...(b.settings ? { settings: { ...a.settings, ...b.settings } } : {}),
      ...(b.perApp ? { perApp: Object.fromEntries([...new Set([...Object.keys(a.perApp || {}), ...Object.keys(b.perApp)])].map((id) => [id, { ...a.perApp?.[id], ...b.perApp[id] }])) } : {}),
    })
    setCfg((c) => merge(c, p)); pending.current = merge(pending.current, p)
    clearTimeout(timer.current); timer.current = setTimeout(flush, 150)
  }, [flush])
  useEffect(() => {
    let disposed = false, off: (() => void) | undefined, tick: ReturnType<typeof setTimeout>
    void subscribe(() => void refresh(), (m) => { toast(m); pushActivity([{ app: "livery", text: m }]) }).then((fn) => { if (disposed) fn(); else off = fn }).catch((e) => setError(e.message))
    const poll = async () => { if (!document.hidden) await refresh(); if (!disposed) tick = setTimeout(poll, 5000) }
    tick = setTimeout(poll, 5000)
    return () => { disposed = true; off?.(); clearTimeout(tick); clearTimeout(timer.current) }
  }, [refresh, pushActivity])
  useEffect(() => { applyLookToDocument(look) }, [look])
  const setLook = useCallback((id: LookId) => {
    setLookState(id); saveLook(id)
    // Separate from the batched config patch, so an engine that rejects `look` never blocks other saves.
    void api("/api/config", "PATCH", { settings: { look: id } }).catch(() => {})
  }, [])
  const theme = useMemo(() => themeById(cfg.themeId), [cfg.themeId])
  const setTheme = (id: string) => {
    const t = themeById(id)
    // The engine resets opacity/blur/dim to the theme's defaults; mirror that locally so the sliders do not jump.
    revision.current++
    setCfg((c) => ({ ...c, themeId: id, opacity: t.opacity, blur: t.blur, dim: t.dim }))
    if (themeNameRef.current !== t.name) pushActivity([{ app: "livery", text: `${t.name} picked for every app` }])
    themeNameRef.current = t.name
    const { opacity: _o, blur: _b, dim: _d, ...rest } = pending.current
    pending.current = { ...rest, themeId: id }
    clearTimeout(timer.current); timer.current = setTimeout(flush, 150)
  }
  const themeFor = (a: AppState) => (a.theme && a.theme !== "global" ? a.theme : cfg.themeId)
  const bg = backgrounds.find((b) => b.id === cfg.wallpaper)
  const wallpaperName = cfg.backdrop && bg ? bg.label : `${theme.name} art`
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
    look, setLook, activity,
    themedCount: apps.filter((a) => a.status === "styled").length, supportedCount: SUPPORTED_APPS.length,
    themeFor, wallpaperName,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error("useStore outside provider")
  return s
}
