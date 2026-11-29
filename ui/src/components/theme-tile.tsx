import { useRef } from "react"
import { motion, useMotionValue, useSpring, useTransform } from "motion/react"
import { Check } from "lucide-react"
import type { Theme } from "@/themes"
import { KIND_LABEL, inkFor, surfaceStyle, themeArt } from "@/lib/look"
import { cn } from "@/lib/utils"

/** Mini rendering of a theme: its art, its nav panel, its composer and its accent. */
export function ThemeSwatch({ t, className }: { t: Theme; className?: string }) {
  const ink = inkFor(t)
  return (
    <div className={cn("relative isolate overflow-hidden", className)} style={{ background: themeArt(t) }}>
      <div className="absolute top-0 bottom-0 left-0 flex w-[26%] flex-col gap-[6%] p-[4%]" style={surfaceStyle(t.nav)}>
        {[70, 55, 62].map((w, i) => <span key={i} className="h-[6%] rounded-full" style={{ width: `${w}%`, background: ink, opacity: .35 }} />)}
      </div>
      <div className="absolute top-[18%] left-[34%] text-[11px] leading-none font-semibold" style={{ color: ink }}>Aa</div>
      <div className="absolute right-[8%] bottom-[12%] left-[34%] flex h-[20%] items-center justify-end pr-[3%]"
        style={{ ...surfaceStyle(t.composer), borderRadius: Math.min(t.composer.radius, 14) }}>
        <span className="aspect-square h-[60%] rounded-full" style={{ background: t.accent, boxShadow: t.glow ? `0 0 10px ${t.accent}` : undefined }} />
      </div>
      {t.scanlines && <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.3) 0 1px,transparent 1px 3px)" }} />}
    </div>
  )
}

/** Theme card with a springy 3D tilt that follows the pointer. */
export function ThemeTile({ t, active, onPick, tilt = true }: { t: Theme; active: boolean; onPick: () => void; tilt?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const mx = useMotionValue(0.5), my = useMotionValue(0.5)
  const rx = useSpring(useTransform(my, [0, 1], [6, -6]), { stiffness: 220, damping: 18 })
  const ry = useSpring(useTransform(mx, [0, 1], [-8, 8]), { stiffness: 220, damping: 18 })
  const shine = useTransform([mx, my] as never, ([x, y]: number[]) => `radial-gradient(160px circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,.22), transparent 60%)`)
  return (
    <motion.button
      ref={ref} type="button" onClick={onPick} aria-pressed={active} aria-label={`${t.name} theme`}
      onPointerMove={(e) => { if (!tilt || !ref.current) return; const r = ref.current.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width); my.set((e.clientY - r.top) / r.height) }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5) }}
      whileTap={{ scale: 0.97 }}
      style={{ rotateX: tilt ? rx : 0, rotateY: tilt ? ry : 0, transformPerspective: 800 }}
      className={cn("group relative flex w-full flex-col overflow-hidden rounded-2xl border text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#F5D30A]",
        active ? "border-[#F5D30A]" : "border-white/10 hover:border-white/35")}>
      <ThemeSwatch t={t} className="h-[150px]" />
      <motion.div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100" style={{ background: shine }} />
      <div className="flex flex-col gap-1 bg-black/60 px-4 py-3 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[14px] font-medium text-white">{t.name}</span>
          <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/60">{KIND_LABEL[t.kind]}</span>
        </div>
        <span className="line-clamp-2 text-[12px] leading-snug text-white/55">{t.desc}</span>
      </div>
      {active && <span className="absolute top-2.5 right-2.5 grid size-6 place-items-center rounded-full bg-[#F5D30A] text-black"><Check className="size-3.5" /></span>}
    </motion.button>
  )
}
