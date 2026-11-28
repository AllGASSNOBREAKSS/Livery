import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import type { LogoId, NameId } from "@/brand"
import type { DitherPattern } from "@/components/ui/dither"
import { themeById, type FontId, type Theme } from "@/themes"

export type View = "studio" | "themes" | "tweaks" | "wallpapers" | "apps" | "panel" | "settings" | "lab"

export type AppId = "claude" | "chatgpt" | "codex" | "kimi" | "deepseek" | "ollama" | "antigravity" | "opencode"
export type AppState = { id: AppId; name: string; status: "styled" | "scanning" | "not-running" | "paused"; surfaces: number; via: string; theme: string }

const INITIAL_APPS: AppState[] = [
  { id: "claude", name: "Claude", status: "styled", surfaces: 38, via: "Glass window · claude.ai", theme: "global" },
  { id: "chatgpt", name: "ChatGPT", status: "styled", surfaces: 41, via: "Desktop · CDP 9333", theme: "global" },
  { id: "codex", name: "Codex", status: "styled", surfaces: 36, via: "Desktop · CDP 9333", theme: "global" },
  { id: "kimi", name: "Kimi", status: "styled", surfaces: 22, via: "Glass window · kimi.com", theme: "global" },
  { id: "deepseek", name: "DeepSeek", status: "not-running", surfaces: 0, via: "Desktop · dsh-app://", theme: "global" },
  { id: "ollama", name: "Ollama", status: "scanning", surfaces: 0, via: "WebView2 · 9229", theme: "global" },
  { id: "antigravity", name: "Antigravity", status: "styled", surfaces: 57, via: "Desktop · DevToolsActivePort", theme: "global" },
  { id: "opencode", name: "OpenCode", status: "paused", surfaces: 19, via: "Desktop · oc://", theme: "global" },
]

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
  const [themeId, setThemeId] = useState("clear")
  const [glass, setGlass] = useState(6)
  const [blur, setBlur] = useState(14)
  const [dim, setDim] = useState(18)
  const [edge, setEdge] = useState<Store["edge"]>("specular")
  const [smart, setSmart] = useState(true)
  const [backdrop, setBackdrop] = useState<DitherPattern>("veil")
  const [motion, setMotion] = useState(true)
  const [apps, setApps] = useState(INITIAL_APPS)
  const [wallpaper, setWallpaper] = useState("theme")
  const [uploads, setUploads] = useState<Upload[]>([])
  const [weImported, setWeImported] = useState(true)
  const [tweaks, setTweaks] = useState<Tweaks>(DEFAULT_TWEAKS)

  const theme = useMemo(() => themeById(themeId), [themeId])
  const setTheme = (id: string) => {
    const t = themeById(id)
    setThemeId(id); setGlass(Math.round(t.alpha * 100)); setBlur(t.blur)
    setTweaks((w) => ({ ...w, scanlines: !!t.effects?.includes("scanlines"), grain: !!t.effects?.includes("grain"), glow: !!t.effects?.includes("glow") }))
  }
  const value: Store = {
    view, setView, nameId, setNameId, logoId, setLogoId, themeId, theme, setTheme, glass, setGlass, blur, setBlur, dim, setDim, edge, setEdge,
    smart, setSmart, backdrop, setBackdrop, motion, setMotion, apps, setApps, wallpaper, setWallpaper,
    uploads, addUpload: (u) => setUploads((x) => [u, ...x]), weImported, setWeImported,
    tweaks, setTweak: (k, v) => setTweaks((w) => ({ ...w, [k]: v })), resetTweaks: () => setTweaks(DEFAULT_TWEAKS),
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error("useStore outside provider")
  return s
}
