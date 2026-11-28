import type { ReactNode } from "react"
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
