import { useEffect, useState } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { AppWindow, Blocks, Command as CommandIcon, Image, LayoutDashboard, Minus, Palette, PanelBottomOpen, Settings, SlidersHorizontal, Square, Sparkles, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { Dither } from "@/components/ui/dither"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command"
import ScrambleHover from "@/components/fancy/text/scramble-hover"
import { Logo, NAMES } from "@/brand"
import { StoreProvider, useStore, type View } from "@/store"
import { THEMES } from "@/themes"
import { TweaksView } from "@/views/tweaks"
import { cn } from "@/lib/utils"
import { StudioView } from "@/views/studio"
import { ThemesView } from "@/views/themes"
import { WallpapersView } from "@/views/wallpapers"
import { AppsView } from "@/views/apps"
import { PanelView } from "@/views/panel"
import { SettingsView } from "@/views/settings"
import { Welcome } from "@/components/welcome"
import { LabView } from "@/views/lab"

const NAV: { id: View; label: string; icon: typeof LayoutDashboard; key: string }[] = [
  { id: "studio", label: "Studio", icon: LayoutDashboard, key: "1" },
  { id: "themes", label: "Themes", icon: Palette, key: "2" },
  { id: "tweaks", label: "Tweaks", icon: SlidersHorizontal, key: "3" },
  { id: "wallpapers", label: "Wallpapers", icon: Image, key: "4" },
  { id: "apps", label: "Apps", icon: AppWindow, key: "5" },
  { id: "panel", label: "Corner panel", icon: PanelBottomOpen, key: "6" },
  { id: "settings", label: "Settings", icon: Settings, key: "7" },
  { id: "lab", label: "Brand lab", icon: Blocks, key: "8" },
]

function Shell() {
  const s = useStore()
  const [cmd, setCmd] = useState(false)
  const name = NAMES.find((n) => n.id === s.nameId)!.name

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setCmd((o) => !o) }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "b") { e.preventDefault(); s.setView("lab") }
      if (e.ctrlKey && e.key.toLowerCase() === "q" && isTauri()) { e.preventDefault(); void invoke("quit_app") }
      if (e.altKey && /^[1-8]$/.test(e.key)) { e.preventDefault(); s.setView(NAV[Number(e.key) - 1].id) }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [s])

  return (
    <div className="relative isolate flex h-full min-h-[720px] flex-col overflow-hidden bg-black">
      {/* Backdrop: Magic UI Dither in grey + yellow. One canvas, capped at 30 fps, paused when hidden. */}
      <Dither pattern={s.backdrop} colors={["#0b0b0b", "#3a3a3a", "#9a9a9a", "#F5D30A"]} dotSize={2} intensity={0.55} speed={s.motion ? 0.6 : 0} fps={30} className="-z-10 opacity-70" />
      <div className="pointer-events-none absolute inset-0 -z-10" style={{ background: `rgba(0,0,0,${s.dim / 100})` }} />

      {/* Title bar */}
      <header data-tauri-drag-region className="flex h-11 shrink-0 items-center gap-3 px-4 select-none">
        <Logo id={s.logoId} size={20} animated={s.motion} />
        <span className="text-[13px] font-semibold tracking-tight">{name}</span>
        <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] text-white/60">v2.0 · tray</span>
        <button onClick={() => setCmd(true)} className="glass-flat mx-auto flex h-7 w-[360px] max-w-[40vw] items-center gap-2 rounded-lg px-3 text-[12px] text-white/50 hover:text-white/80">
          <CommandIcon className="size-3.5" /> Search themes, apps, settings
          <KbdGroup className="ml-auto"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></KbdGroup>
        </button>
        <div className="flex items-center gap-1 text-white/60">
          <button onClick={() => isTauri() && getCurrentWindow().minimize()} aria-label="Minimize" className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Minus className="size-4" /></button>
          <button onClick={() => isTauri() && getCurrentWindow().toggleMaximize()} aria-label="Maximize" className="grid size-8 place-items-center rounded-md hover:bg-white/10"><Square className="size-3.5" /></button>
          <button onClick={() => isTauri() && invoke("hide_window")} aria-label="Close to tray" className="grid size-8 place-items-center rounded-md hover:bg-red-500/80 hover:text-white"><X className="size-4" /></button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        {/* Sidebar */}
        <nav className="glass flex w-[212px] shrink-0 flex-col gap-1 rounded-2xl p-2.5">
          {NAV.filter(n => import.meta.env.DEV || n.id !== "lab").map((n) => {
            const active = s.view === n.id
            return (
              <button key={n.id} onClick={() => s.setView(n.id)}
                className={cn("group relative flex h-10 items-center gap-3 rounded-xl px-3 text-[13px] transition-colors",
                  active ? "text-black" : "text-white/70 hover:bg-white/8 hover:text-white")}>
                {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-xl bg-white shadow-[0_8px_24px_rgba(255,255,255,.15)]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <n.icon className={cn("relative size-4", active ? "text-black" : "text-white/60")} />
                <ScrambleHover text={n.label} scrambleSpeed={30} maxIterations={6} useOriginalCharsOnly className="relative font-medium" />
                <span className={cn("relative ml-auto font-mono text-[10px]", active ? "text-black/50" : "text-white/30")}>Alt {n.key}</span>
              </button>
            )
          })}
          <div className="mt-auto flex flex-col gap-3 rounded-xl border border-white/10 p-3">
            <div className="flex items-center gap-2 text-[12px]">
              <Sparkles className="size-3.5 text-[#F5D30A]" />
              <span className="font-medium">Smart Mode</span>
              <span className={cn("ml-auto size-2 rounded-full", s.smart ? "bg-[#F5D30A] shadow-[0_0_10px_#F5D30A]" : "bg-white/20")} />
            </div>
            <p className="text-[11px] leading-relaxed text-white/50">Closing the window keeps the engine running in the tray.</p>
          </div>
        </nav>

        {/* Main */}
        <main className="glass min-w-0 flex-1 overflow-y-auto rounded-2xl">
          {!s.online && <div role="status" className="m-4 rounded-xl border border-yellow-500/30 p-4 text-sm">{s.error || "Connecting to the engine…"}<button className="ml-4 underline" onClick={s.retry}>Retry</button></div>}
          <AnimatePresence mode="wait">
            <motion.div key={s.view} initial={{ opacity: 0, y: 14, scale: 0.985, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }} exit={{ opacity: 0, y: -10, scale: 0.99, filter: "blur(6px)" }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}>
              {s.view === "studio" && <StudioView />}
              {s.view === "themes" && <ThemesView />}
              {s.view === "tweaks" && <TweaksView />}
              {s.view === "wallpapers" && <WallpapersView />}
              {s.view === "apps" && <AppsView />}
              {s.view === "panel" && <PanelView />}
              {s.view === "settings" && <SettingsView />}
              {s.view === "lab" && <LabView />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <CommandDialog open={cmd} onOpenChange={setCmd}>
        <CommandInput placeholder="Type a theme, app or setting…" />
        <CommandList>
          <CommandEmpty>Nothing found.</CommandEmpty>
          <CommandGroup heading="Go to">
            {NAV.map((n) => (
              <CommandItem key={n.id} onSelect={() => { s.setView(n.id); setCmd(false) }}>
                <n.icon /> {n.label}<CommandShortcut>Alt {n.key}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandGroup heading="Apply theme">
            {THEMES.map((t) => (
              <CommandItem key={t.id} onSelect={() => { s.setTheme(t.id); setCmd(false) }}>
                <span className="size-3 rounded-full border border-white/30" style={{ background: t.wall }} /> {t.name}<CommandShortcut>{t.cat}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
      <Welcome />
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
