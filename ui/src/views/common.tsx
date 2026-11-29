import { Component, Fragment, type ReactNode } from "react"
import VerticalCutReveal from "@/components/fancy/text/vertical-cut-reveal"
import { cn } from "@/lib/utils"

export function PageHeader({ eyebrow, title, children, right }: { eyebrow: string; title: string; children?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-6 px-8 pt-7 pb-5">
      <div className="flex flex-col gap-2">
        <span className="font-mono text-[11px] tracking-[0.2em] text-[#F5D30A] uppercase">{eyebrow}</span>
        <h1 className="text-[34px] leading-none font-semibold tracking-[-0.03em]">
          <VerticalCutReveal key={title} splitBy="characters" staggerDuration={0.018} transition={{ type: "spring", stiffness: 260, damping: 26 }}>
            {title}
          </VerticalCutReveal>
        </h1>
        {children && <p className="max-w-[560px] text-[14px] leading-relaxed text-white/60">{children}</p>}
      </div>
      {right}
    </div>
  )
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("glass-flat flex flex-col gap-4 rounded-2xl p-5", className)}>
      {(title || action) && (
        <div className="flex items-center justify-between">
          {title && <h2 className="text-[13px] font-medium text-white/80">{title}</h2>}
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
      <span className="font-mono text-[10px] tracking-[0.16em] text-white/45 uppercase">{label}</span>
      <span className="text-[26px] leading-none font-semibold tracking-tight tabular-nums">{value}</span>
      {sub && <span className="text-[11px] text-white/45">{sub}</span>}
    </div>
  )
}

export function AppGlyph({ name, dim }: { name: string; dim?: boolean }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl border text-[13px] font-semibold",
      dim ? "border-white/10 text-white/40" : "border-white/15 bg-white/8 text-white")}>
      {name[0]}
    </span>
  )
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
      <div className="p-8">
        <section role="alert" className="glass-flat flex max-w-[460px] flex-col items-start gap-3 rounded-2xl p-6">
          <h2 className="text-[17px] font-semibold">Something went wrong</h2>
          <p className="text-[13px] text-white/60">This page hit a problem. Your settings are safe.</p>
          <button onClick={this.reload} className="h-10 rounded-xl bg-white px-5 text-[13px] font-medium text-black hover:bg-white/90">Reload</button>
        </section>
      </div>
    )
  }
}
