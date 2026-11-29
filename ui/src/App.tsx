import { useEffect, type ComponentType } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { AppWindow, Home, Image, Minus, Palette, Settings, Square, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { Dither } from "@/components/ui/dither"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import ScrambleHover from "@/components/fancy/text/scramble-hover"
import { Logo, NAMES } from "@/brand"
import { StoreProvider, useStore, type View } from "@/store"
import { cn } from "@/lib/utils"
import { HomeView } from "@/views/home"
import { ThemesView } from "@/views/themes"
import { WallpapersView } from "@/views/wallpapers"
import { AppsView } from "@/views/apps"
import { SettingsView } from "@/views/settings"
import { PageBoundary } from "@/views/common"
import { Welcome } from "@/components/welcome"

const NAV: { id: View; label: string; icon: typeof Home }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "themes", label: "Themes", icon: Palette },
  { id: "wallpapers", label: "Wallpapers", icon: Image },
  { id: "apps", label: "Apps", icon: AppWindow },
  { id: "settings", label: "Settings", icon: Settings },
]

const PAGES: Record<View, ComponentType> = { home: HomeView, themes: ThemesView, wallpapers: WallpapersView, apps: AppsView, settings: SettingsView }

function Shell() {
  const s = useStore()
  const name = NAMES.find((n) => n.id === s.nameId)!.name
  const Page = PAGES[s.view]

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key.toLowerCase() === "q" && isTauri()) { e.preventDefault(); void invoke("quit_app") }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return (
    <div className="relative isolate flex h-full min-h-[720px] flex-col overflow-hidden bg-black">
      {/* Backdrop: Magic UI Dither in grey + yellow. One canvas, capped at 30 fps, paused when hidden. */}
      <Dither pattern="veil" colors={["#0b0b0b", "#3a3a3a", "#9a9a9a", "#F5D30A"]} dotSize={2} intensity={0.55} speed={s.motion ? 0.6 : 0} fps={30} className="-z-10 opacity-70" />
      <div className="pointer-events-none absolute inset-0 -z-10 bg-black/20" />

      {/* Title bar */}
      <header data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-3 px-4 select-none">
        <Logo id={s.logoId} size={20} animated={s.motion} />
        <span className="text-[13px] font-semibold tracking-tight">{name}</span>
        <div className="ml-auto flex items-center gap-1 text-white/60">
          <button onClick={() => isTauri() && getCurrentWindow().minimize()} aria-label="Minimize" className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Minus className="size-4" /></button>
          <button onClick={() => isTauri() && getCurrentWindow().toggleMaximize()} aria-label="Maximize" className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Square className="size-3.5" /></button>
          <button onClick={() => isTauri() && invoke("hide_window")} aria-label="Close to tray" className="grid size-8 place-items-center rounded-md hover:bg-red-500/80 hover:text-white"><X className="size-4" /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        {/* Sidebar */}
        <nav aria-label="Pages" className="glass flex w-[200px] shrink-0 flex-col gap-1 rounded-2xl p-2.5">
          {NAV.map((n) => {
            const active = s.view === n.id
            return (
              <button key={n.id} onClick={() => s.setView(n.id)} aria-current={active ? "page" : undefined}
                className={cn("group relative flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] transition-colors",
                  active ? "text-black" : "text-white/70 hover:bg-white/8 hover:text-white")}>
                {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-white shadow-[0_8px_24px_rgba(255,255,255,.15)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <n.icon className={cn("relative size-4", active ? "text-black" : "text-white/60")} />
                <ScrambleHover text={n.label} scrambleSpeed={30} maxIterations={6} useOriginalCharsOnly className="relative font-medium" />
              </button>
            )
          })}
          <p className="mt-auto rounded-xl border border-white/10 p-3 text-[11px] leading-relaxed text-white/50">Closing this window keeps Livery running in the tray.</p>
        </nav>

        {/* Main */}
        <main className="glass min-w-0 flex-1 overflow-y-auto rounded-2xl">
          {!s.online && <div role="status" className="m-4 rounded-xl border border-yellow-500/30 p-4 text-sm">{s.error || "Connecting to the engine…"}<button className="ml-4 underline" onClick={s.retry}>Retry</button></div>}
          <AnimatePresence mode="wait">
            <motion.div key={s.view} initial={{ opacity: 0, y: 14, scale: 0.985, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, scale: 0.99, filter: "blur(6px)" }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
              <PageBoundary key={s.view}><Page /></PageBoundary>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <PageBoundary><Welcome /></PageBoundary>
      <Toaster position="bottom-right" theme="dark" />
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <TooltipProvider delayDuration={200}>
        <Shell />
      </TooltipProvider>
    </StoreProvider>
  )
}
