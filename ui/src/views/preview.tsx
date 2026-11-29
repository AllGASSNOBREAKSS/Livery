import { useState, type CSSProperties, type ReactNode } from "react"
import { ArrowUp, Folder, MessageSquare, Plus, Search, Settings } from "lucide-react"
import { mediaUrl } from "@/lib/engine"
import { BUILTIN } from "@/wallart"
import { useStore, type Background } from "@/store"
import { inkFor, surfaceStyle } from "@/lib/look"
import { LOOKS } from "@/lib/looks"
import { Mark } from "@/components/marks"
import { themeById } from "@/themes"
import { cn } from "@/lib/utils"

/** Local stand-in art for built-in backgrounds, used if the engine has no thumbnail. */
function fallbackFor(id: string) {
  const [group, key] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)]
  return group === "builtin" ? BUILTIN.find((b) => b.id === key)?.src || "" : ""
}

/** Thumbnail image for a background, with a quiet placeholder when there is none. */
export function Thumb({ bg, className, style }: { bg: Pick<Background, "id" | "thumb">; className?: string; style?: CSSProperties }) {
  const [failed, setFailed] = useState(false)
  const src = !failed && bg.thumb ? mediaUrl(bg.thumb) : fallbackFor(bg.id)
  if (!src) return <div className={cn("absolute inset-0 bg-gradient-to-br from-white/10 to-white/[0.02]", className)} style={style} />
  return <img src={src} alt="" draggable={false} onError={() => setFailed(true)} className={cn("absolute inset-0 size-full object-cover", className)} style={style} />
}

/**
 * Live preview: a stand-in AI dashboard (projects and conversations on the left, chat on the right)
 * wearing the current theme and wallpaper the way the real takeover does. It reads the store, so a theme
 * click shows here at once. Ported from the approved previews' MiniApp, without the genie panel.
 */
export function LivePreview({ className, themeId, children }: { className?: string; themeId?: string; children?: ReactNode }) {
  const s = useStore()
  const c = s.config
  const t = themeId ? themeById(themeId) : s.theme
  const bg = s.backgrounds.find((b) => b.id === c.wallpaper)
  const showWall = c.backdrop && c.wallpaper !== "theme" && !!bg
  const ink = inkFor(t)
  const muted = { color: ink, opacity: 0.66 }
  const look = LOOKS[s.look]
  const outline = t.card
  return (
    <div role="img" aria-label={`Live preview: ${t.name}${showWall ? ` with ${bg!.label}` : ""}`} data-testid="live-preview"
      className={cn("relative isolate overflow-hidden", className)} style={{ background: t.wall, color: ink, fontFamily: "system-ui, 'Segoe UI', sans-serif" }}>
      {showWall && (
        <div className="absolute inset-0 -z-10 bg-black">
          <Thumb bg={bg} className="scale-105" style={{ opacity: c.opacity / 100, filter: c.blur ? `blur(${c.blur / 2}px)` : undefined }} />
          <div className="absolute inset-0" style={{ background: `rgba(0,0,0,${c.dim / 100})` }} />
        </div>
      )}
      <div aria-hidden className="absolute inset-0 flex">
        <aside className="flex w-[26%] max-w-[210px] min-w-[120px] shrink-0 flex-col gap-0.5 overflow-hidden p-2.5 text-[12.5px]" style={surfaceStyle(t.nav)}>
          <div className="flex items-center gap-2 rounded-md px-2 py-1.5" style={{ background: "rgba(127,127,127,.16)", outline: outline }}><Plus className="size-3.5 shrink-0" /><span className="truncate">New conversation</span></div>
          <div className="flex items-center gap-2 px-2 py-1.5" style={muted}><Search className="size-3.5 shrink-0" /> Search</div>
          <div className="mt-2 px-2 pb-1 text-[11px]" style={muted}>Projects</div>
          {["Livery UI", "Project Lego", "Vencord Rust", "OpenCodex"].map((x) => <div key={x} className="flex items-center gap-2 px-2 py-1.5"><Folder className="size-3.5 shrink-0 opacity-70" /><span className="truncate">{x}</span></div>)}
          <div className="mt-2 px-2 pb-1 text-[11px]" style={muted}>Conversations</div>
          {["Fix the Claude window", "Theme audit", "Tray icon sizes"].map((x) => <div key={x} className="flex items-center gap-2 px-2 py-1.5"><MessageSquare className="size-3.5 shrink-0 opacity-70" /><span className="truncate">{x}</span></div>)}
          <div className="mt-auto flex items-center gap-2 px-2 py-1.5" style={muted}><Settings className="size-3.5 shrink-0" /> Settings</div>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col items-center justify-end gap-3 overflow-hidden p-4 pb-5">
          <div className="mt-[6%] mb-auto px-4 text-center text-[clamp(13px,2.2vw,19px)] font-medium" style={{ textShadow: t.prefer === "dark" ? "none" : "0 1px 3px rgba(0,0,0,.45)" }}>Welcome back. Where should we pick up?</div>
          <div className="w-[min(560px,86%)] p-3" style={{ ...surfaceStyle(t.composer), borderRadius: Math.min(t.composer.radius, 18) }}>
            <div className="truncate text-[12.5px]" style={muted}>Ask anything, @ to mention, / for actions</div>
            <div className="mt-3 flex items-center gap-2 text-[11.5px]">
              <Plus className="size-3.5" style={muted} /><span style={muted}>Agent · Fast</span>
              <span className="ml-auto grid size-6 place-items-center rounded-full" style={{ background: t.accent, color: t.onAccent, boxShadow: t.glow ? `0 0 10px ${t.accent}` : undefined }}><ArrowUp className="size-3.5" /></span>
            </div>
          </div>
        </main>
      </div>
      {t.scanlines && <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: "repeating-linear-gradient(0deg,rgba(0,0,0,.25) 0 1px,transparent 1px 3px)" }} />}
      {c.orb && (
        <span aria-hidden className="absolute right-3 bottom-3 grid size-10 place-items-center rounded-full"
          style={{ background: look.skin.glass, boxShadow: `${look.skin.edge}, 0 6px 18px rgba(0,0,0,.3)`, backdropFilter: "blur(14px) saturate(150%)" }}>
          <Mark id={look.mark} size={22} ink={look.skin.ink} hot={look.skin.accent} />
        </span>
      )}
      {children}
    </div>
  )
}

/** Kept for older callers: the current wallpaper and theme, as the live preview. */
export const CurrentWallpaper = LivePreview
