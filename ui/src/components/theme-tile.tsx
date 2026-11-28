import { useRef } from "react"
import { motion, useMotionValue, useSpring, useTransform } from "motion/react"
import { Check } from "lucide-react"
import { FONTS, type Theme } from "@/themes"
import { cn } from "@/lib/utils"

/** Mini rendering of a theme: its wallpaper, a glass sidebar, a composer and its accent. */
export function ThemeSwatch({ t, className }: { t: Theme; className?: string }) {
  return (
    <div className={cn("relative isolate overflow-hidden", className)} style={{ background: t.wall }}>
      <div className="absolute top-[12%] bottom-[12%] left-[7%] w-[26%]" style={{ background: `rgba(${t.glass},${Math.max(t.alpha, .12)})`, borderRadius: Math.min(t.radius, 8), boxShadow: "inset 0 1px 0 rgba(255,255,255,.25)" }} />
      <div className="absolute right-[8%] bottom-[14%] left-[40%] h-[18%] flex items-center justify-end pr-[4%]" style={{ background: `rgba(${t.glass},${Math.max(t.alpha, .12)})`, borderRadius: t.radius ? 99 : 0, boxShadow: "inset 0 1px 0 rgba(255,255,255,.25)" }}>
        <span className="aspect-square h-[60%] rounded-full" style={{ background: t.accent }} />
      </div>
      <div className="absolute top-[16%] left-[40%] text-[10px] leading-none" style={{ color: t.text, fontFamily: FONTS[t.font].css }}>Aa</div>
      {t.effects?.includes("scanlines") && <div className="absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.3) 0 1px,transparent 1px 3px)" }} />}
    </div>
  )
}

/** Theme card with a springy 3D tilt that follows the pointer. */
export function ThemeTile({ t, active, onPick, size = "md", tilt = true }: { t: Theme; active: boolean; onPick: () => void; size?: "sm" | "md"; tilt?: boolean }) {
  const ref = useRef<HTMLButtonElement>(null)
  const mx = useMotionValue(0.5), my = useMotionValue(0.5)
  const rx = useSpring(useTransform(my, [0, 1], [8, -8]), { stiffness: 220, damping: 18 })
  const ry = useSpring(useTransform(mx, [0, 1], [-10, 10]), { stiffness: 220, damping: 18 })
  const shine = useTransform([mx, my] as never, ([x, y]: number[]) => `radial-gradient(120px circle at ${x * 100}% ${y * 100}%, rgba(255,255,255,.28), transparent 60%)`)
  return (
    <motion.button
      ref={ref} type="button" onClick={onPick} aria-pressed={active} aria-label={`${t.name} theme`}
      onPointerMove={(e) => { if (!tilt || !ref.current) return; const r = ref.current.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width); my.set((e.clientY - r.top) / r.height) }}
      onPointerLeave={() => { mx.set(0.5); my.set(0.5) }}
      whileTap={{ scale: 0.96 }}
      style={{ rotateX: tilt ? rx : 0, rotateY: tilt ? ry : 0, transformPerspective: 700 }}
      className={cn("group relative flex w-full flex-col overflow-hidden text-left outline-none", size === "sm" ? "rounded-xl" : "rounded-2xl",
        "border transition-colors focus-visible:ring-2 focus-visible:ring-[#F5D30A]", active ? "border-[#F5D30A]" : "border-white/10 hover:border-white/35")}>
      <ThemeSwatch t={t} className={size === "sm" ? "h-[58px]" : "h-[96px]"} />
      <motion.div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity group-hover:opacity-100" style={{ background: shine }} />
      <div className={cn("flex items-center justify-between gap-2 bg-black/55 backdrop-blur", size === "sm" ? "px-2 py-1.5" : "px-3 py-2")}>
        <span className={cn("truncate font-medium text-white", size === "sm" ? "text-[11px]" : "text-[13px]")}>{t.name}</span>
        {size === "md" && <span className="shrink-0 text-[10px] text-white/45">{t.cat}</span>}
      </div>
      {active && <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-[#F5D30A] text-black"><Check className="size-3" /></span>}
    </motion.button>
  )
}
