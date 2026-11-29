import { useState, type ComponentType, type ReactNode } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { AppWindow, Home, Image as ImageIcon, Minus, Palette, Settings, Square, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { Wordmark } from "@/components/wordmark"
import { LookDither } from "@/components/look-dither"
import { BrandLogo } from "@/logos"
import { LOOKS, type Look } from "@/lib/looks"
import { useStore, type View } from "@/store"
import { themeById } from "@/themes"
import { cn } from "@/lib/utils"
import { HomeView } from "./home"
import { ThemesView } from "./themes"
import { WallpapersView } from "./wallpapers"
import { AppsView } from "./apps"
import { SettingsView } from "./settings"
import { ActivityEmpty, ActivityIcon, HeaderSlot, PageBoundary, RailBoundary, StatusDot, ago, appDetail, useActivityClock } from "./common"
import { Crossfade } from "./preview"
import { thumbSources } from "@/lib/thumbs"

export const NAV: { id: View; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "themes", label: "Themes", icon: Palette },
  { id: "wallpapers", label: "Wallpapers", icon: ImageIcon },
  { id: "apps", label: "Apps", icon: AppWindow },
  { id: "settings", label: "Settings", icon: Settings },
]

const PAGES: Record<View, ComponentType> = { home: HomeView, themes: ThemesView, wallpapers: WallpapersView, apps: AppsView, settings: SettingsView }

/** Page content with a short fade, keyed by page so each page gets its own error boundary. */
function Page({ className }: { className?: string }) {
  const s = useStore()
  const P = PAGES[s.view]
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={s.view} className={className} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18, ease: "easeOut" }}>
        <PageBoundary key={s.view}><P /></PageBoundary>
      </motion.div>
    </AnimatePresence>
  )
}

/** Gives the page header a home inside the shell. */
function useSlot() {
  const [el, setEl] = useState<HTMLElement | null>(null)
  return [el, setEl] as const
}

function WindowButtons() {
  const btn = "grid h-full w-11 place-items-center text-dim hover:bg-raised hover:text-ink"
  return (
    <div className="ml-auto flex h-full shrink-0">
      <button type="button" onClick={() => isTauri() && getCurrentWindow().minimize()} aria-label="Minimize" className={btn}><Minus className="size-3.5" /></button>
      <button type="button" onClick={() => isTauri() && getCurrentWindow().toggleMaximize()} aria-label="Maximize" className={btn}><Square className="size-3" /></button>
      <button type="button" onClick={() => isTauri() && invoke("hide_window")} aria-label="Close to tray" className={cn(btn, "hover:bg-[#C42B1C] hover:text-white")}><X className="size-3.5" /></button>
    </div>
  )
}

function Titlebar({ children }: { children: ReactNode }) {
  return <header data-tauri-drag-region className="relative flex h-11 shrink-0 items-center gap-3 pl-4 select-none">{children}<WindowButtons /></header>
}

function OfflineNotice() {
  const s = useStore()
  if (s.online) return null
  return (
    <div role="status" className="flex items-center gap-4 rounded-[var(--lv-radius)] bg-surface p-4 text-[13px] ring-1 ring-warn">
      <span className="flex-1">{s.error ? `Livery's engine isn't answering (${s.error}). Retry, or restart Livery from the tray.` : "Connecting to the engine…"}</span>
      <button type="button" className="h-8 rounded-[6px] bg-raised px-3 font-medium ring-1 ring-line" onClick={s.retry}>Retry</button>
    </div>
  )
}

const railKey = (apps: { id: string; status: string; name: unknown }[]) => apps.map((a) => `${a.id}:${a.status}:${typeof a.name}`).join("|")

function themedLine(n: number, of: number) { return `${n} of ${of} apps themed` }

// ---------------------------------------------------------------- Paddock
function PaddockNav() {
  const s = useStore()
  return (
    <nav aria-label="Pages" className="flex flex-col py-2">
      {NAV.map(({ id, label, icon: I }) => {
        const on = s.view === id
        return (
          <button key={id} type="button" onClick={() => s.setView(id)} aria-current={on ? "page" : undefined}
            className={cn("relative flex h-9 items-center gap-3 px-4 text-left text-[13px] hover:text-ink", on ? "bg-raised text-ink" : "text-dim")}>
            {on && <span aria-hidden className="absolute left-0 h-5 w-[3px] bg-hot" />}<I className="size-4" />{label}
          </button>
        )
      })}
    </nav>
  )
}

function ActivityRows({ limit }: { limit?: number }) {
  const s = useStore()
  const now = useActivityClock()
  const items = limit ? s.activity.slice(0, limit) : s.activity
  if (!items.length) return <ActivityEmpty className="border-t border-line px-4 py-3" />
  return (
    <ul className="flex flex-col">
      {items.map((a) => (
        <li key={a.id} className={cn("flex gap-2.5 border-t border-line px-4 py-2.5 text-[12.5px] leading-snug", a.warn && "bg-[color-mix(in_srgb,var(--lv-warn)_8%,transparent)]")}>
          <ActivityIcon a={a} />
          <span className={cn("flex-1", a.warn ? "text-warn" : "text-ink")}>{a.text}</span>
          <span className="text-[11px] text-dim">{ago(a.at, now)}</span>
        </li>
      ))}
    </ul>
  )
}

function CurrentWallpaperCard() {
  const s = useStore()
  const c = s.config
  const bg = s.backgrounds.find((b) => b.id === c.wallpaper)
  const on = c.backdrop && !!bg && c.wallpaper !== "theme"
  const source = !on ? "Theme art" : bg!.group === "we" ? "Wallpaper Engine" : bg!.group === "upload" ? "My images" : "Built-in"
  const playing = on && c.motion && bg!.group === "we" && !bg!.still
  return (
    <div className="mt-auto flex items-center gap-3 border-t border-line p-4">
      <span className="relative h-10 w-16 shrink-0 overflow-hidden rounded-[5px] bg-black">
        <Crossfade id={`theme:${s.theme.id}`} background={s.theme.wall} />
        <Crossfade id={on ? `wall:${bg!.id}:${thumbSources(bg!).src}` : "wall:none"} src={on ? thumbSources(bg!).src : null} fallback={on ? thumbSources(bg!).fallback : undefined} />
      </span>
      <div className="flex min-w-0 flex-col text-[12.5px]"><span className="truncate">{s.wallpaperName}</span><span className="text-[11px] text-dim">{source}{on ? (playing ? " · playing" : " · on") : ""}</span></div>
    </div>
  )
}

function PaddockShell({ look }: { look: Look }) {
  const s = useStore()
  const [slot, setSlot] = useSlot()
  return (
    <div className="relative isolate flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <LookDither look="paddock" animate={s.motion} />
      <Titlebar><Wordmark look={look} size={20} motion={s.motion} /><span className="text-[12px] text-dim" data-testid="themed-count">{themedLine(s.themedCount, s.supportedCount)}</span></Titlebar>
      <div ref={setSlot} className="flex min-h-[78px] shrink-0 items-end px-6 pt-2 pb-4" />
      <div className="flex min-h-0 flex-1 gap-px border-t border-line bg-line">
        <aside className="flex w-[212px] shrink-0 flex-col overflow-y-auto bg-surface">
          <PaddockNav />
          <div className="mt-4 px-4 pb-1.5 text-[11px] text-dim">Apps</div>
          <RailBoundary resetKey={railKey(s.apps)}>
          <ul aria-label="App status" className="flex flex-col">
            {s.apps.map((a) => (
              <li key={a.id} className="flex h-8 items-center gap-2.5 border-t border-line px-4 text-[12.5px]" title={appDetail(a, themeById(s.themeFor(a)).name, s.config.backdrop)}>
                <BrandLogo id={a.id} size={14} dim={a.status !== "styled"} /><span className="flex-1 truncate">{a.name}</span><StatusDot status={a.status} />
              </li>
            ))}
            {!s.apps.length && <li className="border-t border-line px-4 py-2 text-[12px] text-dim">No apps found yet</li>}
          </ul>
          </RailBoundary>
        </aside>
        <main className="@container flex min-w-0 flex-1 flex-col overflow-y-auto bg-canvas">
          <div className="px-4 pt-4 empty:hidden"><OfflineNotice /></div>
          <HeaderSlot.Provider value={slot}>
            <Page className={cn("flex min-h-full flex-col", s.view !== "themes" && "gap-4 p-4")} />
          </HeaderSlot.Provider>
        </main>
        <aside aria-label="Activity" className="flex w-[260px] shrink-0 flex-col overflow-y-auto bg-surface xl:w-[300px]">
          <h2 className="flex h-[30px] shrink-0 items-center px-4 text-[11px] font-normal text-dim">Activity</h2>
          <ActivityRows />
          <CurrentWallpaperCard />
        </aside>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Cockpit
function CockpitChips() {
  const s = useStore()
  const cpu = s.perf?.engine?.cpu
  const c = s.config
  const wall = c.backdrop ? `${s.wallpaperName.toUpperCase()}${c.motion ? " ▶" : ""}` : "OFF"
  const chips: [string, string, string][] = [
    ["THEMED", `${s.themedCount}/${s.supportedCount}`, "text-ok"],
    ["WALLPAPER", wall, "text-hot"],
    ["ENGINE", typeof cpu === "number" ? `${cpu.toFixed(1)}% CPU` : "— CPU", "text-ink"],
  ]
  return (
    <div className="ml-6 flex min-w-0 gap-2 font-mono" data-testid="themed-count" aria-label={themedLine(s.themedCount, s.supportedCount)}>
      {chips.map(([k, v, cls]) => (
        <span key={k} className="flex h-7 min-w-0 items-center gap-2 rounded-[4px] bg-surface px-2.5 text-[11px] ring-1 ring-line ring-inset">
          <span className="text-dim">{k}</span><span className={cn("max-w-[180px] truncate", cls)}>{v}</span>
        </span>
      ))}
    </div>
  )
}

function CockpitShell({ look }: { look: Look }) {
  const s = useStore()
  const [slot, setSlot] = useSlot()
  const panel = "rounded-[8px] bg-surface ring-1 ring-line ring-inset"
  return (
    <div className="relative isolate flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <LookDither look="cockpit" animate={s.motion} />
      <Titlebar><Wordmark look={look} size={17} motion={s.motion} /><CockpitChips /></Titlebar>
      <div className="flex min-h-0 flex-1 gap-2.5 p-2.5 pt-1">
        <nav aria-label="Pages" className={cn("flex w-[172px] shrink-0 flex-col gap-0.5 p-1.5", panel)}>
          {NAV.map(({ id, label, icon: I }) => {
            const on = s.view === id
            return (
              <button key={id} type="button" onClick={() => s.setView(id)} aria-current={on ? "page" : undefined}
                className={cn("flex h-9 items-center gap-2.5 rounded-[5px] px-2.5 text-left text-[13px] hover:text-ink", on ? "bg-raised text-ink ring-1 ring-line ring-inset" : "text-dim")}>
                <I className="size-4" />{label}{on && <span aria-hidden className="ml-auto size-1.5 rounded-full bg-hot" />}
              </button>
            )
          })}
        </nav>
        <main className="@container flex min-w-0 flex-1 flex-col gap-2.5 overflow-y-auto p-px">
          <OfflineNotice />
          <div ref={setSlot} className={cn("shrink-0 px-4 py-3", panel)} />
          <HeaderSlot.Provider value={slot}>
            <Page className="flex flex-1 flex-col gap-2.5" />
          </HeaderSlot.Provider>
        </main>
        <aside aria-label="Apps status" className={cn("flex w-[286px] shrink-0 flex-col overflow-y-auto", panel)}>
          <div className="flex h-10 shrink-0 items-center justify-between px-3.5 text-[12.5px] font-semibold">Apps<span className="font-mono text-[11px] font-normal text-dim">LIVE</span></div>
          <RailBoundary resetKey={railKey(s.apps)}>
          <ul className="flex flex-col">
            {s.apps.map((a) => {
              const warn = a.status === "needs-relaunch" || a.status === "native-only"
              return (
                <li key={a.id} className="flex items-center gap-2.5 border-t border-line px-3.5 py-2">
                  <BrandLogo id={a.id} size={15} dim={a.status !== "styled"} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5"><span className="text-[12.5px]">{a.name}</span><span className={cn("text-[11px] leading-snug", warn ? "text-warn" : "truncate text-dim")}>{appDetail(a, themeById(s.themeFor(a)).name, s.config.backdrop)}</span></span>
                  <StatusDot status={a.status} />
                </li>
              )
            })}
            {!s.apps.length && <li className="border-t border-line px-3.5 py-2 text-[12px] text-dim">No apps found yet</li>}
          </ul>
          </RailBoundary>
        </aside>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Swatchbook
function SwatchShell({ look }: { look: Look }) {
  const s = useStore()
  const [slot, setSlot] = useSlot()
  const now = useActivityClock()
  return (
    <div className="relative isolate flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <LookDither look="swatch" animate={s.motion} />
      <Titlebar>
        <Wordmark look={look} size={18} motion={s.motion} />
        <span className="sr-only" data-testid="themed-count">{themedLine(s.themedCount, s.supportedCount)}</span>
        <nav aria-label="Pages" className="absolute left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-surface p-1 ring-1 ring-line">
          {NAV.map(({ id, label }) => {
            const on = s.view === id
            return (
              <button key={id} type="button" onClick={() => s.setView(id)} aria-current={on ? "page" : undefined}
                className={cn("rounded-full px-3.5 py-1 text-[12.5px]", on ? "bg-ink text-white" : "text-dim hover:text-ink")}>{label}</button>
            )
          })}
        </nav>
      </Titlebar>
      <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4">
        <main className="@container flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-px">
          <OfflineNotice />
          <div ref={setSlot} className="shrink-0 rounded-[14px] bg-surface px-4 pt-4 pb-3 ring-1 ring-line" />
          <HeaderSlot.Provider value={slot}>
            <Page className="flex flex-1 flex-col gap-4" />
          </HeaderSlot.Provider>
        </main>
        <aside aria-label="Activity" className="flex w-[250px] shrink-0 flex-col gap-2 overflow-y-auto pt-1">
          <h2 className="px-1 text-[12.5px] font-semibold">Activity</h2>
          {!s.activity.length && <ActivityEmpty className="rounded-[10px] bg-surface p-2.5 ring-1 ring-line" />}
          {s.activity.slice(0, 8).map((a) => (
            <div key={a.id} className={cn("flex gap-2.5 rounded-[10px] p-2.5 text-[12.5px] leading-snug ring-1", a.warn ? "bg-[#FFF3E8] ring-[#F7C8A3]" : "bg-surface ring-line")}>
              <ActivityIcon a={a} boxed />
              <span className={cn("flex-1", a.warn ? "text-warn" : "text-ink")}>{a.text}</span><span className="text-[11px] text-dim">{ago(a.at, now)}</span>
            </div>
          ))}
        </aside>
      </div>
    </div>
  )
}

export function Shell() {
  const s = useStore()
  const look = LOOKS[s.look]
  if (s.look === "cockpit") return <CockpitShell look={look} />
  if (s.look === "swatch") return <SwatchShell look={look} />
  return <PaddockShell look={look} />
}
