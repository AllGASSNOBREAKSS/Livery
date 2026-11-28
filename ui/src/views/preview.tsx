import type { CSSProperties, ReactNode } from "react"
import { ArrowUp, ChevronDown, Paperclip, Plus, Search, Sparkles } from "lucide-react"
import { Dither, type DitherPattern } from "@/components/ui/dither"
import PixelTrail from "@/components/fancy/background/pixel-trail"
import { FONTS } from "@/themes"
import { useStore } from "@/store"
import { cn } from "@/lib/utils"

const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#n)" opacity=".55"/></svg>')}")`

export function useLook() {
  const s = useStore()
  const t = s.theme, w = s.tweaks
  const accent = w.accent === "theme" ? t.accent : w.accent
  const radius = w.radius === "theme" ? t.radius : w.radius
  const font = FONTS[w.font === "theme" ? t.font : w.font].css
  const edge =
    s.edge === "specular" ? `inset 0 1px 0 rgba(255,255,255,${t.light ? .9 : .32}), 0 0 0 1px rgba(${t.light ? "0,0,0,.08" : "255,255,255,.12"})`
      : s.edge === "hairline" ? `0 0 0 1px rgba(${t.light ? "0,0,0,.18" : "255,255,255,.22"})`
        : s.edge === "glow" ? `0 0 0 1px ${accent}88, 0 0 24px ${accent}44`
          : "none"
  const surface: CSSProperties = {
    background: `rgba(${t.glass},${s.glass / 100})`,
    backdropFilter: s.blur ? `blur(${s.blur}px) saturate(140%)` : undefined,
    WebkitBackdropFilter: s.blur ? `blur(${s.blur}px) saturate(140%)` : undefined,
    boxShadow: edge,
    borderRadius: radius,
  }
  return { t, w, accent, radius, font, surface }
}

export function Backdrop({ className }: { className?: string }) {
  const s = useStore()
  if (s.wallpaper.startsWith("dither:")) {
    const p = s.wallpaper.slice(7) as DitherPattern
    return <Dither pattern={p} colors={["#050505", "#2b2b2b", "#8c8c8c", "#F5D30A"]} dotSize={2} intensity={0.8} speed={s.motion ? 0.8 : 0} className={cn("-z-10", className)} />
  }
  if (s.wallpaper.startsWith("img:"))
    return <img src={s.wallpaper.slice(4)} alt="" className={cn("absolute inset-0 -z-10 size-full object-cover", className)} />
  return <div className={cn("absolute inset-0 -z-10", className)} style={{ background: s.theme.wall }} />
}

/** A fake AI chat app wearing the current theme and every tweak. */
export function MiniDashboard({ className, children, big = false }: { className?: string; children?: ReactNode; big?: boolean }) {
  const s = useStore()
  const { t, w, accent, radius, font, surface } = useLook()
  const zen = w.zen
  const sidebar = zen ? "hidden" : w.sidebar
  const pad = w.density === "compact" ? 8 : 12
  const fs = big ? w.fontSize : Math.max(10, w.fontSize - 3)
  const chatMax = { narrow: "58%", normal: "72%", wide: "86%", full: "100%" }[w.chatWidth]
  const bubble: CSSProperties =
    w.bubble === "accent" ? { background: accent, color: t.onAccent, borderRadius: radius }
      : w.bubble === "outline" ? { border: `1px solid ${accent}`, borderRadius: radius }
        : w.bubble === "none" ? {}
          : { ...surface }
  const glowText = w.glow ? { textShadow: `0 0 12px ${accent}88` } : undefined

  return (
    <div className={cn("relative isolate overflow-hidden", className)} style={{ color: t.text, fontFamily: font, fontSize: fs, lineHeight: w.lineHeight }}>
      <Backdrop />
      <div className="absolute inset-0 -z-10" style={{ background: `rgba(0,0,0,${s.dim / 220})` }} />
      <div className="flex h-full" style={{ gap: pad, padding: pad }}>
        {sidebar !== "hidden" && (
          <aside className="flex flex-col gap-1.5 transition-all duration-500" style={{ ...surface, width: sidebar === "auto" ? 44 : "21%", padding: sidebar === "auto" ? 8 : pad }}>
            <div className="flex items-center gap-2 rounded-lg px-2 py-1.5" style={{ background: t.light ? "rgba(0,0,0,.06)" : "rgba(255,255,255,.08)" }}><Plus className="size-3 shrink-0" />{sidebar === "show" && "New chat"}</div>
            <div className="flex items-center gap-2 px-2 py-1.5" style={{ color: t.muted }}><Search className="size-3 shrink-0" />{sidebar === "show" && "Search"}</div>
            {sidebar === "show" && ["Tauri tray icon", "Glass CSS audit", "Codex task 41", "Pricing ideas"].map((x) => (
              <div key={x} className="truncate px-2 py-1" style={{ color: t.muted }}>{x}</div>
            ))}
            {sidebar === "show" && !w.hideUpgrade && (
              <div className="mt-auto rounded-lg p-2" style={{ background: accent, color: t.onAccent, borderRadius: Math.max(4, radius - 6) }}>
                <b>Upgrade plan</b><div style={{ opacity: .8 }}>Get more messages</div>
              </div>
            )}
          </aside>
        )}
        <div className="flex min-w-0 flex-1 flex-col" style={{ gap: pad }}>
          {!w.hideModelPicker && !zen && (
            <div className="flex w-fit items-center gap-1 rounded-lg px-2 py-1" style={{ ...surface, borderRadius: Math.max(4, radius - 4) }}>
              <Sparkles className="size-3" style={{ color: accent }} /> Model 5 <ChevronDown className="size-3 opacity-60" />
            </div>
          )}
          <div className="mx-auto flex w-full flex-1 flex-col" style={{ maxWidth: chatMax, gap: pad }}>
            <div className="ml-auto w-fit max-w-[80%] px-3 py-2" style={bubble}>Make the whole dashboard glass, keep code readable.</div>
            <div className="max-w-[92%]" style={glowText}>Done. Sidebar, composer and the task panel now use the theme. Code keeps a solid backing so it stays sharp.</div>
            <div className="max-w-[92%] rounded-md bg-black/75 p-2 font-mono text-white/85" style={{ fontSize: fs - 1, borderRadius: Math.max(2, radius - 8) }}>
              <span style={{ color: accent }}>$</span> npm run build:desktop
            </div>
          </div>
          <div className={cn("mx-auto flex w-full items-center gap-2 px-3", w.composer === "floating" && "mb-2 -translate-y-1")}
            style={{ ...surface, maxWidth: w.composer === "floating" ? "64%" : chatMax, height: big ? 52 : 40, borderRadius: w.composer === "floating" ? 999 : radius, boxShadow: w.glow ? `${surface.boxShadow}, 0 0 30px ${accent}55` : surface.boxShadow }}>
            <Paperclip className="size-3.5 shrink-0 opacity-60" /><span style={{ color: t.muted }}>Ask anything…</span>
            <span className="ml-auto grid size-6 shrink-0 place-items-center rounded-full" style={{ background: accent, color: t.onAccent }}><ArrowUp className="size-3.5" /></span>
          </div>
          {!w.hideDisclaimer && !zen && <div className="text-center" style={{ color: t.muted, fontSize: fs - 2 }}>AI can make mistakes. Check important info.</div>}
        </div>
        {w.taskPanel && !zen && (
          <aside className="flex w-[23%] flex-col gap-2" style={{ ...surface, padding: pad }}>
            <span className="text-[0.75em] tracking-[0.18em]" style={{ color: t.muted }}>TASK OUTPUT</span>
            {[78, 52, 90, 40].map((v, i) => <div key={i} className="h-1.5 rounded-full" style={{ width: `${v}%`, background: "currentColor", opacity: 0.18 }} />)}
            <div className="mt-auto rounded-lg p-2" style={{ background: t.light ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.06)", borderRadius: Math.max(2, radius - 6) }}>3 files changed</div>
          </aside>
        )}
      </div>
      {/* Effects */}
      {w.grain && <div className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ backgroundImage: GRAIN, opacity: .35 }} />}
      {w.scanlines && <div className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 1px,transparent 1px 3px)" }} />}
      {w.vignette && <div className="pointer-events-none absolute inset-0" style={{ background: "radial-gradient(120% 90% at 50% 45%,transparent 55%,rgba(0,0,0,.45))" }} />}
      {w.cursorTrail && <div className="absolute inset-0"><PixelTrail pixelSize={big ? 18 : 12} fadeDuration={450} pixelClassName="bg-[#F5D30A]" /></div>}
      {children}
    </div>
  )
}
