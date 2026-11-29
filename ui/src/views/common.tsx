import { Component, Fragment, createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { ImageIcon } from "lucide-react"
import { useStore, type Activity, type AppState, type AppStatus } from "@/store"
import { LOOKS } from "@/lib/looks"
import { BrandLogo } from "@/logos"
import { Mark } from "@/components/marks"
import { cn } from "@/lib/utils"

/** Where the current page's header goes. Each look's shell places this slot differently. */
export const HeaderSlot = createContext<HTMLElement | null>(null)

/** Page header: a title, one sentence and the page's primary action. Rendered into the shell's header slot. */
export function PageHeader({ title, children, right }: { title: string; children?: ReactNode; right?: ReactNode }) {
  const slot = useContext(HeaderSlot)
  const s = useStore()
  const look = LOOKS[s.look]
  const size = s.look === "paddock" ? 40 : s.look === "swatch" ? 26 : 20
  const node = (
    <div className={cn("flex w-full items-end justify-between gap-6", s.look === "cockpit" && "items-center")}>
      <div className="flex min-w-0 flex-col">
        <h1 className="lv-title-glow leading-[0.95]" data-testid="page-title" style={{ ...look.display, fontSize: size }}>{title}</h1>
        {children && <p className={cn("mt-1.5 text-[13px] text-dim", s.look === "paddock" ? "max-w-[520px]" : "max-w-[640px]")}>{children}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  )
  return slot ? createPortal(node, slot) : node
}

/** Opaque, matte surface. Corner radius follows the look. */
export function Panel({ title, action, children, className, flush = false }: { title?: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-[var(--lv-radius)] bg-surface ring-1 ring-line", !flush && "p-5", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3">
          {title && <h2 className="text-[13px] font-semibold">{title}</h2>}
          {action}
        </div>
      )}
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
  const s = useStore()
  const look = LOOKS[s.look]
  const inner = a.app === "we" || a.app === "wall"
    ? <ImageIcon className="size-3.5 shrink-0" />
    : a.app === "livery"
      ? <Mark id={look.mark} size={14} ink={boxed ? "#F2F2EF" : look.tok.text} hot={look.tok.accent} />
      : <BrandLogo id={a.app} size={boxed ? 12 : 14} />
  if (!boxed) return <span className="mt-0.5 grid shrink-0 place-items-center text-dim">{inner}</span>
  return <span className="mt-px grid size-[18px] shrink-0 place-items-center rounded-[5px] bg-[#121316] text-white">{inner}</span>
}

export function ActivityEmpty({ className }: { className?: string }) {
  return <p className={cn("text-[12.5px] leading-snug text-dim", className)}>Nothing yet. Theme changes and app news show up here.</p>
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
