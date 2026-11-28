import { createContext, useContext, useMemo, useState, useEffect, useRef, useCallback, type ReactNode } from "react"
import { toast } from "sonner"
import { api, discover, mediaUrl, subscribe } from "@/lib/engine"
import { invoke, isTauri } from "@tauri-apps/api/core"
import type { LogoId, NameId } from "@/brand"
import type { DitherPattern } from "@/components/ui/dither"
import { themeById, type FontId, type Theme } from "@/themes"

export type View = "studio" | "themes" | "tweaks" | "wallpapers" | "apps" | "panel" | "settings" | "lab"

export type AppId = string
export type AppState = { id: AppId; name: string; status: "styled" | "scanning" | "not-running" | "paused" | "native-only" | "needs-relaunch" | "installed" | "not-installed" | "running"; surfaces: number; via: string; theme: string; enabled?: boolean; roles?: Record<string, number>; installed?: boolean; running?: boolean }

export type Tweaks = {
  sidebar: "show" | "auto" | "hidden"
  chatWidth: "narrow" | "normal" | "wide" | "full"
  density: "comfortable" | "compact"
  composer: "docked" | "floating"
  taskPanel: boolean
  font: "theme" | FontId
  fontSize: number
  lineHeight: number
  accent: "theme" | string
  bubble: "accent" | "glass" | "outline" | "none"
  radius: "theme" | number
  grain: boolean
  scanlines: boolean
  vignette: boolean
  glow: boolean
  hideUpgrade: boolean
  hideDisclaimer: boolean
  hideModelPicker: boolean
  zen: boolean
  autoDayNight: boolean
  cursorTrail: boolean
}

export const DEFAULT_TWEAKS: Tweaks = {
  sidebar: "show", chatWidth: "normal", density: "comfortable", composer: "docked", taskPanel: true,
  font: "theme", fontSize: 14, lineHeight: 1.55, accent: "theme", bubble: "glass", radius: "theme",
  grain: false, scanlines: false, vignette: true, glow: false,
  hideUpgrade: true, hideDisclaimer: false, hideModelPicker: false, zen: false, autoDayNight: false, cursorTrail: false,
}

export type Upload = { id: string; name: string; url: string; w: number; h: number; video?: boolean }

type Store = {
  online: boolean; error: string; retry: () => void; refresh: () => Promise<void>
  we: any; perf: any; settings: Record<string, any>; orb: boolean; patch: (p: Record<string, any>) => void
  view: View; setView: (v: View) => void
  nameId: NameId; setNameId: (n: NameId) => void
  logoId: LogoId; setLogoId: (l: LogoId) => void
  themeId: string; theme: Theme; setTheme: (id: string) => void
  glass: number; setGlass: (n: number) => void
  blur: number; setBlur: (n: number) => void
  dim: number; setDim: (n: number) => void
  edge: "specular" | "hairline" | "glow" | "none"; setEdge: (e: Store["edge"]) => void
  smart: boolean; setSmart: (b: boolean) => void
  backdrop: DitherPattern; setBackdrop: (p: DitherPattern) => void
  motion: boolean; setMotion: (b: boolean) => void
  apps: AppState[]; setApps: (a: AppState[]) => void
  /** "theme" | "dither:<pattern>" | "img:<url>" */
  wallpaper: string; setWallpaper: (w: string) => void
  uploads: Upload[]; addUpload: (u: Upload) => void
  weImported: boolean; setWeImported: (b: boolean) => void
  tweaks: Tweaks; setTweak: <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => void; resetTweaks: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>("studio")
  const [nameId, setNameId] = useState<NameId>("livery")
  const [logoId, setLogoId] = useState<LogoId>("grain")
  const [cfg, setCfg] = useState<any>({themeId:"clear", glass:6, blur:14, dim:18, edge:"specular", smart:true, motion:true, orb:true, wallpaper:"theme", tweaks:DEFAULT_TWEAKS, settings:{}})
  const [backdrop, setBackdrop] = useState<DitherPattern>("veil")
  const [apps, updateApps] = useState<AppState[]>([])
  const [uploads, updateUploads] = useState<Upload[]>([])
  const [we, setWe] = useState<any>({items:[], stats:{}, scanning:true})
  const [perf, setPerf] = useState<any>(null)
  const [online, setOnline] = useState(false)
  const [error, setError] = useState("")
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
      const state = await api('/api/state')
      setOnline(true); setError("")
      if (requestedRevision === revision.current && !saving.current && !Object.keys(pending.current).length) setCfg(state.config)
      updateApps(state.apps)
      setWe(state.we)
      updateUploads(state.uploads.map((u: any) => ({id:u.id, name:u.name, url:mediaUrl(`thumb:vault:${u.id}`), w:u.width, h:u.height, video:u.kind==='video'})))
      let shell = null
      if (isTauri()) shell = await invoke('perf_snapshot').catch(() => null)
      setPerf({...state.perf, shell})
    } catch (e) { setOnline(false); setError(String((e as Error).message)) }
    finally { refreshing.current = false }
  }, [])
  const flush = useCallback(async () => {
    if (saving.current || !Object.keys(pending.current).length) return
    const body = pending.current; pending.current = {}; saving.current = true
    try { await api('/api/config', 'PATCH', body) }
    catch (e) { toast.error(`Could not save: ${(e as Error).message}`) }
    finally { saving.current = false; if (Object.keys(pending.current).length) timer.current = setTimeout(flush, 150); else void refresh() }
  }, [refresh])
  const patch = useCallback((p: Record<string, any>) => {
    revision.current++
    const merge = (a: any, b: any) => ({...a,...b,...(b.tweaks ? {tweaks:{...a.tweaks,...b.tweaks}} : {}),...(b.settings ? {settings:{...a.settings,...b.settings}} : {}),...(b.perApp ? {perApp:Object.fromEntries([...new Set([...Object.keys(a.perApp || {}),...Object.keys(b.perApp)])].map(id=>[id,{...a.perApp?.[id],...b.perApp[id]}]))} : {})})
    setCfg((c: any) => merge(c,p)); pending.current = merge(pending.current,p)
    clearTimeout(timer.current); timer.current = setTimeout(flush,150)
  }, [flush])
  useEffect(() => {
    let disposed = false, off: (() => void) | undefined, tick: ReturnType<typeof setTimeout>
    void subscribe(() => void refresh(), (m) => toast(m)).then((fn) => { if(disposed) fn(); else off=fn }).catch((e)=>setError(e.message))
    const poll = async () => { if (!document.hidden) await refresh(); if(!disposed) tick=setTimeout(poll,5000) }
    tick=setTimeout(poll,5000)
    return () => { disposed=true; off?.(); clearTimeout(tick); clearTimeout(timer.current) }
  }, [refresh])
  const theme = useMemo(() => themeById(cfg.themeId), [cfg.themeId])
  const setTheme = (id: string) => {
    const t=themeById(id)
    patch({themeId:id, glass:Math.round(t.alpha*100), blur:t.blur, tweaks:{scanlines:!!t.effects?.includes('scanlines'), grain:!!t.effects?.includes('grain'), glow:!!t.effects?.includes('glow')}})
  }
  const value: Store = {
    online, error, retry: () => { void discover().then(refresh) }, refresh, we, perf, settings:cfg.settings, orb:cfg.orb, patch,
    view, setView, nameId, setNameId, logoId, setLogoId, themeId:cfg.themeId, theme, setTheme,
    glass:cfg.glass, setGlass:(glass)=>patch({glass}), blur:cfg.blur, setBlur:(blur)=>patch({blur}), dim:cfg.dim, setDim:(dim)=>patch({dim}), edge:cfg.edge, setEdge:(edge)=>patch({edge}),
    smart:cfg.smart, setSmart:(smart)=>patch({smart}), backdrop, setBackdrop, motion:cfg.motion, setMotion:(motion)=>patch({motion}),
    apps, setApps: (next) => {
      for (const a of next) { const old=apps.find(x=>x.id===a.id); if (!old) continue
        if (a.theme!==old.theme) patch({perApp:{[a.id]:{themeId:a.theme==='global'?null:a.theme}}})
        else if(a.status!==old.status) patch({perApp:{[a.id]:{enabled:a.status!=='paused'}}})
      }
    },
    wallpaper:cfg.wallpaper, setWallpaper:(wallpaper)=>patch({wallpaper}),
    uploads, addUpload:()=>void refresh(), weImported:!!we.scannedAtMs, setWeImported:()=>{},
    tweaks:cfg.tweaks, setTweak:(k,v)=>patch({tweaks:{[k]:v}}), resetTweaks:()=>patch({tweaks:DEFAULT_TWEAKS}),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error("useStore outside provider")
  return s
}
