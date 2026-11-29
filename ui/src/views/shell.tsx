import { type ComponentType, type ReactNode, useState } from "react"
import { isTauri, invoke } from "@tauri-apps/api/core"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { Minus, Square, X } from "lucide-react"
import { AnimatePresence, motion } from "motion/react"
import { Wordmark } from "@/components/wordmark"
import { LookDither } from "@/components/look-dither"
import { useStore, type View } from "@/store"
import { cn } from "@/lib/utils"
import { HomeView } from "./home"
import { ThemesView } from "./themes"
import { WallpapersView } from "./wallpapers"
import { AppsView } from "./apps"
import { SettingsView } from "./settings"
import { ActivityEmpty, ActivityIcon, HeaderSlot, PageBoundary, RailBoundary, activityTime, groupActivity, useActivityClock } from "./common"

export const NAV: { id: View; label: string }[] = [
  { id: "home", label: "Home" },
  { id: "themes", label: "Themes" },
  { id: "wallpapers", label: "Wallpapers" },
  { id: "apps", label: "Apps" },
  { id: "settings", label: "Settings" },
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
  return <header data-tauri-drag-region className="relative flex h-12 shrink-0 items-center gap-3 pl-4 select-none">{children}<WindowButtons /></header>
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

/** Stagger for entries fading in: the first few on screen cascade, later ones come in together. */
const enterDelay = (i: number) => ({ ["--lv-delay" as string]: `${Math.min(i, 8) * 30}ms` })

/**
 * The right-hand column, as in the approved Swatchbook design: Activity. Entries are grouped under Today,
 * Yesterday, This week and Older; each group's header sticks while scrolling and is opaque (solid surface), so
 * nothing shows through it. New entries fade and slide in (180 ms, staggered; transform/opacity only).
 */
function ActivityRail() {
  const s = useStore()
  const now = useActivityClock()
  const groups = groupActivity(s.activity, now)
  // Position of each group's first entry in the whole list, for the stagger.
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((m, g) => m + g.items.length, 0))
  return (
    <aside aria-label="Activity" className="flex w-[250px] shrink-0 flex-col" data-testid="activity">
      <h2 className="shrink-0 px-1 pt-1 pb-2 text-[12.5px] font-semibold">Activity</h2>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-3" data-testid="activity-scroll">
        <RailBoundary resetKey={String(s.activity.length)}>
          {!groups.length && <ActivityEmpty className="rounded-[10px] bg-surface p-2.5 ring-1 ring-line ring-inset" />}
          {groups.map((g, gi) => (
            <section key={g.label} aria-label={g.label} className="flex flex-col gap-2 pb-3">
              <h3 className="sticky top-0 z-10 rounded-[8px] bg-surface px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-dim uppercase ring-1 ring-line ring-inset" data-testid="activity-group">{g.label}</h3>
              {g.items.map((a, i) => (
                <div key={a.id} style={enterDelay(starts[gi] + i)} className={cn("lv-enter flex gap-2.5 rounded-[10px] p-2.5 text-[12.5px] leading-snug ring-1 ring-inset", a.warn ? "bg-[var(--lv-warn-bg)] ring-[var(--lv-warn-line)]" : "bg-surface ring-line")} data-testid="activity-item">
                  <ActivityIcon a={a} boxed />
                  <span className={cn("flex-1", a.warn ? "text-warn" : "text-ink")}>{a.text}</span>
                  <span className="shrink-0 text-[11px] text-dim">{activityTime(a.at, now, g.label)}</span>
                </div>
              ))}
            </section>
          ))}
        </RailBoundary>
      </div>
    </aside>
  )
}

export function Shell() {
  const s = useStore()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <div className="relative isolate flex h-full flex-col overflow-hidden bg-canvas text-ink">
      <LookDither animate={s.motion} dark={s.dark} />
      <Titlebar>
        <Wordmark size={20} />
        <span className="sr-only" data-testid="themed-count">{`${s.themedCount} of ${s.supportedCount} apps themed`}</span>
        <nav aria-label="Pages" className="absolute left-1/2 flex -translate-x-1/2 gap-1 rounded-full bg-surface p-1 ring-1 ring-line">
          {NAV.map(({ id, label }) => {
            const on = s.view === id
            return (
              <button key={id} type="button" onClick={() => s.setView(id)} aria-current={on ? "page" : undefined}
                className={cn("rounded-full px-3.5 py-1 text-[12.5px]", on ? "bg-ink text-canvas" : "text-dim hover:text-ink")}>{label}</button>
            )
          })}
        </nav>
      </Titlebar>
      <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4">
        <main className="@container -mx-3 flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pt-px pb-3">
          <OfflineNotice />
          <div ref={setSlot} className="shrink-0 rounded-[14px] bg-surface px-5 pt-4 pb-3.5 ring-1 ring-line" />
          <HeaderSlot.Provider value={slot}>
            <Page className="flex flex-1 flex-col gap-4" />
          </HeaderSlot.Provider>
        </main>
        <ActivityRail />
      </div>
    </div>
  )
}
