import { Component, Fragment, createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ImageIcon } from "lucide-react"
import type { Activity, AppState, AppStatus } from "@/store"
import { LOOK } from "@/lib/looks"
import { BrandLogo } from "@/logos"
import { Mark } from "@/components/marks"
import { cn } from "@/lib/utils"

/** Where the current page's header goes (a slot in the shell). */
export const HeaderSlot = createContext<HTMLElement | null>(null)

/** Page header: a title, one plain sentence saying what the page is for, and the page's main action. */
export function PageHeader({ title, children, right }: { title: string; children?: ReactNode; right?: ReactNode }) {
  const slot = useContext(HeaderSlot)
  const node = (
    <div className="flex w-full items-end justify-between gap-6">
      <div className="flex min-w-0 flex-col">
        <h1 className="leading-[0.95]" data-testid="page-title" style={{ ...LOOK.display, fontSize: 26 }}>{title}</h1>
        {children && <p className="mt-1.5 max-w-[640px] text-[13px] text-dim" data-testid="page-intro">{children}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  )
  return slot ? createPortal(node, slot) : node
}

/** What "Always launch with Livery" (settings.autoAttach) does, in Settings → Apps and on the Apps page. */
export const AUTO_ATTACH_DESC = "When an app you use opens, Livery connects to it automatically — keep this on and you never need to restart apps from here."

/** A section heading with a one-line explanation under it. */
export function SectionHead({ title, desc, action, as: H = "h2" }: { title: string; desc?: ReactNode; action?: ReactNode; as?: "h2" | "h3" }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <H className="text-[15px] font-semibold">{title}</H>
        {desc && <p className="text-[12.5px] leading-snug text-dim">{desc}</p>}
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}

/** Opaque, matte surface with a plain 1 px line (no glow). `desc` is the section's one-line explanation. */
export function Panel({ title, desc, action, children, className, flush = false }: { title?: string; desc?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-[var(--lv-radius)] bg-surface ring-1 ring-line", !flush && "p-5", className)}>
      {(title || action) && <SectionHead title={title || ""} desc={desc} action={action} />}
      {children}
    </section>
  )
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] text-dim">{label}</span>
      <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
      {sub && <span className="text-[11px] text-dim">{sub}</span>}
    </div>
  )
}

/** themed · working · attention · off */
export type DotState = "themed" | "working" | "attention" | "off"

export function dotFor(status: AppStatus): DotState {
  if (status === "styled") return "themed"
  if (status === "scanning") return "working"
  if (status === "needs-relaunch" || status === "native-only") return "attention"
  return "off"
}

export function StatusDot({ status }: { status: AppStatus }) {
  const d = dotFor(status)
  const bg = d === "themed" ? "var(--lv-ok)" : d === "working" ? "var(--lv-accent)" : d === "attention" ? "var(--lv-warn)" : "var(--lv-muted)"
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-full", d === "working" && "lv-pulse")} style={{ background: bg, opacity: d === "off" ? 0.5 : 1 }} />
}

/** One line under an app's name: what Livery is doing with it. */
export function appDetail(a: AppState, themeName: string, wallpaperOn: boolean) {
  switch (a.status) {
    case "styled": return `${themeName}${wallpaperOn ? " · wallpaper on" : ""}`
    case "scanning": return `Applying ${themeName}`
    case "needs-relaunch": return "Needs a restart"
    case "native-only": return a.id === "claude" ? "Use Claude in your browser (Livery Companion)" : "Can't be themed in the app"
    case "paused": return "Off"
    case "not-installed": return "Not installed"
    case "running": return "Open"
    default: return "Not running"
  }
}

/** Re-renders every 30 s so relative times stay fresh. */
export function useActivityClock() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  return now
}

export function ago(at: number, now: number) {
  const s = Math.max(0, Math.round((Math.max(now, Date.now()) - at) / 1000))
  if (s < 10) return "now"
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m`
  return `${Math.floor(s / 3600)}h`
}

export function ActivityIcon({ a, boxed = false }: { a: Activity; boxed?: boolean }) {
  const look = LOOK
  const inner = a.app === "we" || a.app === "wall"
    ? <ImageIcon className="size-3.5 shrink-0" />
    : a.app === "livery"
      ? <Mark id={look.mark} size={14} ink={boxed ? "#F2F2EF" : "currentColor"} hot={look.tok.accent} />
      : <BrandLogo id={a.app} size={boxed ? 12 : 14} />
  if (!boxed) return <span className="lv-glow-icon mt-0.5 grid shrink-0 place-items-center text-dim">{inner}</span>
  return <span className="lv-glow-icon mt-px grid size-[18px] shrink-0 place-items-center rounded-[5px] bg-[#121316] text-white ring-1 ring-white/10">{inner}</span>
}

export function ActivityEmpty({ className }: { className?: string }) {
  return <p className={cn("text-[12.5px] leading-snug text-dim", className)}>Nothing yet. Theme changes and app news show up here.</p>
}

export type ActivityGroup = { label: "Today" | "Yesterday" | "This week" | "Older"; items: Activity[] }

/** Splits activity (newest first) into Today, Yesterday, This week (the last 7 days) and Older. */
export function groupActivity(items: Activity[], now = Date.now()): ActivityGroup[] {
  const day = new Date(now); day.setHours(0, 0, 0, 0)
  const today = day.getTime(), yesterday = today - 86400000, week = today - 6 * 86400000
  const groups: ActivityGroup[] = [{ label: "Today", items: [] }, { label: "Yesterday", items: [] }, { label: "This week", items: [] }, { label: "Older", items: [] }]
  for (const a of items) groups[a.at >= today ? 0 : a.at >= yesterday ? 1 : a.at >= week ? 2 : 3].items.push(a)
  return groups.filter((g) => g.items.length)
}

/** Time for an activity line: relative today, the time of day yesterday, the date further back. */
export function activityTime(at: number, now: number, group: ActivityGroup["label"]) {
  if (group === "Today") return ago(at, now)
  const d = new Date(at)
  if (group === "Yesterday") return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  return d.toLocaleDateString([], { month: "short", day: "numeric" })
}

/** Keeps a broken page from blanking the window: shows a card with a Reload button instead. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: unknown) { console.error("Studio page crashed", error) }
  reload = () => {
    // Second failure in a row: reload the whole window.
    if (this.state.attempt >= 1) { window.location.reload(); return }
    this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))
  }
  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>
    return (
      <div className="p-6">
        <section role="alert" className="flex max-w-[460px] flex-col items-start gap-3 rounded-[var(--lv-radius)] bg-surface p-6 ring-1 ring-line">
          <h2 className="text-[17px] font-semibold">Something went wrong</h2>
          <p className="text-[13px] text-dim">This page hit a problem. Your settings are safe. Reload the page to try again.</p>
          <button onClick={this.reload} className="h-9 rounded-[6px] bg-hot px-5 text-[13px] font-semibold text-on-hot">Reload</button>
        </section>
      </div>
    )
  }
}

/** Error boundary for the shell's side rails: a quiet note instead of a blank window. Retries when `resetKey` changes. */
export class RailBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey }
  static getDerivedStateFromError() { return { failed: true } }
  static getDerivedStateFromProps(p: { resetKey: string }, s: { failed: boolean; key: string }) {
    return p.resetKey !== s.key ? { failed: false, key: p.resetKey } : null
  }
  componentDidCatch(error: unknown) { console.error("Studio side panel crashed", error) }
  render() {
    if (!this.state.failed) return this.props.children
    return <p role="status" className="px-4 py-3 text-[12px] text-dim">This list couldn't be shown. It tries again on the next update.</p>
  }
}
